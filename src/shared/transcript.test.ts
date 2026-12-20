import { describe, expect, it } from 'vitest';
import type { Entry } from '../domain/session.js';
import { groupTranscriptEntries } from './transcript.js';

const tool = (title: string, text: string, turn = 'turn-1', files?: string[]): Entry => ({
  kind: 'tool',
  title,
  text,
  turn,
  ...(files ? { files } : {}),
});

describe('groupTranscriptEntries', () => {
  it('merges started and finished entries by item id, preserving start position and files', () => {
    const entries = [
      tool('Started shell', '{"id":"a"}', 'turn-1', ['start.ts']),
      tool('Started shell', '{"id":"b"}'),
      tool('Finished shell', '{"id":"b"}', 'turn-1', ['finish.ts']),
      tool('Finished shell', '{"id":"a"}'),
    ];
    expect(groupTranscriptEntries(entries)).toEqual([
      tool('shell', '{"id":"a"}', 'turn-1', ['start.ts']),
      tool('shell', '{"id":"b"}', 'turn-1', ['finish.ts']),
    ]);
  });

  it('uses FIFO matching when both entries lack ids and keeps unmatched events', () => {
    const entries = [
      tool('Started test', 'start one'),
      tool('Started test', 'start two'),
      tool('Finished test', 'done one'),
    ];
    expect(groupTranscriptEntries(entries)).toEqual([
      tool('test', 'done one'),
      tool('Started test', 'start two'),
    ]);
  });

  it('does not match across turns or merge other events', () => {
    const entries = [
      tool('Started run', 'start', 'one'),
      tool('Finished run', 'finish', 'two'),
      tool('Finished run', 'ordinary'),
    ];
    expect(groupTranscriptEntries(entries)).toEqual(entries);
  });
});
