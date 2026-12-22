import type { ChangeFile } from '../domain/gitChanges.js';
import type { GitBaseline } from '../domain/session.js';
import { fingerprintFiles } from './gitBaseline.js';
import { diffFiles, git } from './gitFiles.js';

function paths(files: ChangeFile[]) {
  return new Set(
    files.flatMap((file) => (file.previousPath ? [file.path, file.previousPath] : [file.path])),
  );
}

function touches(file: ChangeFile, names: Set<string>) {
  return names.has(file.path) || (!!file.previousPath && names.has(file.previousPath));
}

export async function attributeChanges(
  root: string,
  files: ChangeFile[],
  head: string,
  baseline?: GitBaseline,
  group: 'local' | 'all' | 'commit' = 'commit',
): Promise<ChangeFile[]> {
  if (!files.length) return [];
  const label = (attribution: ChangeFile['attribution']) =>
    files.map((file) => ({ ...file, attribution }));
  if (!baseline) return label('Unknown');

  try {
    const ancestor = (await git(root, 'merge-base', baseline.head, head)).trim();
    if (group === 'commit' && ancestor === head) return label('Pre-existing');
    if (ancestor !== baseline.head) return label('Unknown');

    const prior = new Set<string>();
    const changed = new Set<string>();
    if (group === 'all') {
      const { before, after } = files[0];
      const original = await diffFiles(root, before, baseline.head);
      for (const path of paths(original)) prior.add(path);
      if (prior.size) {
        const subsequent = await diffFiles(root, baseline.head, after);
        for (const path of paths(subsequent)) changed.add(path);
      }
    }

    const byPath = new Map<string, GitBaseline['files']>();
    for (const saved of baseline.files) {
      const entries = byPath.get(saved.path) ?? [];
      entries.push(saved);
      byPath.set(saved.path, entries);
    }
    const shared = baseline.shared;
    const dirty = new Set(byPath.keys());
    const matches = files.filter((file) => touches(file, dirty));
    const fingerprints = await fingerprintFiles(root, matches);
    const evidence = new Map(matches.map((file, index) => [file, fingerprints[index].fingerprint]));

    function classify(file: ChangeFile): ChangeFile['attribution'] {
      const fingerprint = evidence.get(file);
      if (fingerprint !== undefined) {
        if (!fingerprint) return 'Unknown';
        const candidates = byPath.get(file.path) ?? [];
        if (
          candidates.some(
            (saved) =>
              saved.fingerprint === fingerprint && saved.previousPath === file.previousPath,
          )
        )
          return 'Pre-existing';
        if (candidates.some((saved) => !saved.fingerprint)) return 'Unknown';
      }
      const existed = touches(file, prior);
      if (existed && !touches(file, changed) && fingerprint === undefined) return 'Pre-existing';
      if (shared) return 'Uncertain';
      return existed || fingerprint !== undefined ? 'Mixed' : 'During task';
    }

    return files.map((file) => ({ ...file, attribution: classify(file) }));
  } catch {
    return label('Unknown');
  }
}
