import { createInterface } from 'node:readline/promises';
import { createPipeline } from './pipeline.mjs';

const [provider, ...flags] = process.argv.slice(2);
if ((flags.includes('--solo') && flags.includes('--delegate')) || !['codex', 'claude'].includes(provider) || flags.some(f => !['--revise', '--delegate', '--solo'].includes(f))) {
  console.error('Usage: npm run test:pipeline -- codex|claude [--revise] [--solo|--delegate]');
  process.exitCode = 1;
} else {
  const run = createPipeline(provider, {
    revise: flags.includes('--revise'),
    delegate: !flags.includes('--solo'),
  });
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  terminal.on('SIGINT', () => terminal.close());
  try {
    console.log('In a second terminal, open your subscription-authenticated client in', run.root);
    console.log('Use one conversation. Paste each final reply here. The temporary repository is deleted on exit.');
    while (run.prompt) {
      console.log('Send:', run.prompt);
      run.check(await terminal.question('Reply: '));
    }
    console.log('Review and artifact checks passed. Native provider events were not inspected.');
  } finally {
    terminal.close();
    run.dispose();
  }
}
