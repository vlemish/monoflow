import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getEncoding } from 'js-tiktoken';
import YAML from 'yaml';
import MarkdownIt from 'markdown-it';

const root = process.cwd();
const docs = path.join(root, 'docs');
const errors = [];
const warnings = [];
const markdown = new MarkdownIt();
const tokenizer = getEncoding('cl100k_base');
const sourceDates = new Map();
const limits = { index: 500, concept: 500, component: 800, flow: 800, feature: 1000, integration: 1000, architecture: 1500, decision: 600 };
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.obsidian' || entry.name === '.trash') continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(file);
  }
}
function repoPath(file) { return path.relative(root, file).split(path.sep).join('/'); }
function isSnakeCase(value) { return /^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(value); }
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function extractLinks(text) {
  const tokens = markdown.parse(text, {});
  const links = [];
  const visit = (items) => {
    for (const token of items) {
      if (token.type === 'inline' && token.children) {
        for (const child of token.children) if (child.type === 'link_open') links.push(child.attrGet('href'));
      }
      if (token.children) visit(token.children);
    }
  };
  visit(tokens);
  return links;
}
function isExternal(href) { return /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href); }
function resolveLink(sourceFile, href) {
  try {
    const pathname = decodeURIComponent(href.split('#')[0].split('?')[0]);
    return pathname ? path.resolve(path.dirname(sourceFile), pathname) : sourceFile;
  } catch {
    return null;
  }
}
function dateFromGit(file) {
  const relative = repoPath(file);
  if (!sourceDates.has(relative)) {
    try {
      const value = execFileSync('git', ['log', '-1', '--format=%cs', '--', relative], { cwd: root, encoding: 'utf8' }).trim();
      sourceDates.set(relative, validDate(value) ? value : null);
    } catch { sourceDates.set(relative, null); }
  }
  return sourceDates.get(relative);
}

if (!fs.existsSync(docs)) {
  console.error('ERROR docs/ directory not found');
  process.exit(1);
}
walk(docs);
const notes = files.map((file) => ({ file, rel: repoPath(file), text: fs.readFileSync(file, 'utf8'), links: [] }));
const noteSet = new Set(notes.map((note) => path.resolve(note.file)));
const names = new Map();

for (const note of notes) {
  note.links = extractLinks(note.text);
  const base = path.basename(note.file, '.md');
  names.set(base, [...(names.get(base) ?? []), note]);
  const relative = path.relative(docs, note.file).split(path.sep).join('/');
  for (const part of relative.split('/')) {
    const stem = part.endsWith('.md') ? part.slice(0, -3) : part;
    if (!isSnakeCase(stem)) errors.push(`${note.rel}: filename/folder '${stem}' must be snake_case`);
  }

  const match = note.text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) { errors.push(`${note.rel}: missing or malformed YAML frontmatter`); continue; }
  let meta;
  try { meta = YAML.parse(match[1]); }
  catch (error) { errors.push(`${note.rel}: invalid YAML: ${error.message}`); continue; }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) { errors.push(`${note.rel}: YAML frontmatter must be a mapping`); continue; }

  if (typeof meta.type !== 'string' || !Object.hasOwn(limits, meta.type)) errors.push(`${note.rel}: unsupported type '${meta.type}'`);
  for (const key of ['created', 'updated', 'verified']) {
    if (!validDate(meta[key])) errors.push(`${note.rel}: '${key}' must be a valid YYYY-MM-DD date`);
  }
  if (validDate(meta.created) && validDate(meta.updated) && meta.updated < meta.created) errors.push(`${note.rel}: updated date precedes created date`);
  if (validDate(meta.created) && validDate(meta.verified) && meta.verified < meta.created) errors.push(`${note.rel}: verified date precedes created date`);

  if (!Array.isArray(meta.sources) || !meta.sources.every((source) => typeof source === 'string')) {
    errors.push(`${note.rel}: sources must be a list of repository-relative paths (use [] when empty)`);
  } else for (const source of meta.sources) {
    if (!source || path.isAbsolute(source) || source.split(/[\\/]/).includes('..')) {
      errors.push(`${note.rel}: source '${source}' must be repository-relative`);
      continue;
    }
    const absolute = path.resolve(root, source);
    if (!absolute.startsWith(`${root}${path.sep}`) || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      errors.push(`${note.rel}: source '${source}' does not exist or is not a file`);
      continue;
    }
    const modified = dateFromGit(absolute);
    if (modified && validDate(meta.verified) && modified > meta.verified) warnings.push(`${note.rel}: source '${source}' changed ${modified}, after verified date ${meta.verified}`);
  }

  const tokenCount = tokenizer.encode(note.text, [], []).length;
  if (limits[meta.type] && tokenCount > limits[meta.type]) errors.push(`${note.rel}: ${tokenCount} tokens exceeds ${meta.type} limit ${limits[meta.type]}`);
}
for (const [name, group] of names) if (group.length > 1) errors.push(`duplicate note name '${name}': ${group.map((note) => note.rel).join(', ')}`);

for (const note of notes) {
  for (const href of note.links) {
    if (isExternal(href)) continue;
    const target = resolveLink(note.file, href);
    if (!target || !target.startsWith(`${root}${path.sep}`) || !fs.existsSync(target)) {
      errors.push(`${note.rel}: broken or out-of-repository relative link '${href}'`);
    } else if (fs.statSync(target).isDirectory()) {
      errors.push(`${note.rel}: relative link '${href}' targets a directory`);
    } else if (target.endsWith('.md') && target.startsWith(`${docs}${path.sep}`) && !noteSet.has(target)) {
      errors.push(`${note.rel}: linked note '${href}' was not indexed`);
    }
  }
}

const indexPath = path.join(docs, 'index.md');
if (!noteSet.has(indexPath)) errors.push('docs/index.md is missing');
else {
  const reachable = new Set();
  const queue = [indexPath];
  while (queue.length) {
    const current = queue.pop();
    if (reachable.has(current)) continue;
    reachable.add(current);
    const note = notes.find((candidate) => candidate.file === current);
    if (!note) continue;
    for (const href of note.links) {
      if (isExternal(href)) continue;
      const target = resolveLink(current, href);
      if (target && noteSet.has(target)) queue.push(target);
    }
  }
  for (const note of notes) if (!reachable.has(note.file)) warnings.push(`${note.rel}: unreachable from docs/index.md`);
}

for (const warning of warnings) console.warn(`WARN ${warning}`);
for (const error of errors) console.error(`ERROR ${error}`);
console.log(`Knowledge validation: ${notes.length} markdown file(s), ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exitCode = errors.length ? 1 : 0;
