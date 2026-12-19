import { build, context } from 'esbuild';
const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');
const jobs = [
  {
    entryPoints: ['src/extension.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['vscode'],
    outfile: 'dist/extension.js',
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
