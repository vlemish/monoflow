import { build, context } from 'esbuild';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');
const jobs = [
  {
    entryPoints: ['src/extension.ts', 'src/adapters/catalog.worker.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    define: { 'import.meta.url': 'moduleUrl' },
    banner: { js: 'const moduleUrl = require("node:url").pathToFileURL(__filename).href;' },
    external: ['vscode'],
    outdir: 'dist',
    entryNames: '[name]',
    sourcemap: !production,
    minify: production,
  },
  {
    entryPoints: ['webview/main.tsx'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    outfile: 'dist/webview.js',
    loader: { '.css': 'css' },
    sourcemap: !production,
    minify: production,
  },
];

if (watch) {
  const contexts = await Promise.all(jobs.map((options) => context(options)));
  await Promise.all(contexts.map((item) => item.watch()));
} else await Promise.all(jobs.map((options) => build(options)));
