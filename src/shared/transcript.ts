import type { Entry } from '../domain/session.js';

type ActivityMatch = { entryIndex: number; itemId?: string };

export function groupTranscriptEntries(entries: Entry[]): Entry[] {
  const groupedEntries: Entry[] = [];
  const startedActivities = new Map<string, ActivityMatch[]>();

  for (const entry of entries) {
    const activity = parseActivity(entry);
    if (!activity) {
      groupedEntries.push(entry);
      continue;
    }

    const key = `${entry.turn}:${activity.command}`;
    const pendingMatches = startedActivities.get(key) ?? [];
    if (activity.phase === 'started') {
      pendingMatches.push({ entryIndex: groupedEntries.length, itemId: activity.itemId });
      startedActivities.set(key, pendingMatches);
      groupedEntries.push(entry);
      continue;
    }

    const matchIndex = findStartedActivity(pendingMatches, activity.itemId);
    if (matchIndex < 0) {
      groupedEntries.push(entry);
      continue;
    }

    const [started] = pendingMatches.splice(matchIndex, 1);
    if (pendingMatches.length === 0) startedActivities.delete(key);

    const original = groupedEntries[started.entryIndex];
    const files = [...new Set([...(original.files ?? []), ...(entry.files ?? [])])];
    groupedEntries[started.entryIndex] = {
      ...entry,
      title: activity.command,
      ...(files.length > 0 ? { files } : {}),
    };
  }

  return groupedEntries;
}

function findStartedActivity(matches: ActivityMatch[], itemId?: string): number {
  if (itemId) return matches.findIndex((match) => match.itemId === itemId);
  return matches.findIndex((match) => !match.itemId);
}

function parseActivity(
  entry: Entry,
): { phase: 'started' | 'finished'; command: string; itemId?: string } | undefined {
  if (entry.kind !== 'tool') return undefined;
  const match = /^(Started|Finished) (.+)$/s.exec(entry.title ?? '');
  if (!match) return undefined;

  return {
    phase: match[1] === 'Started' ? 'started' : 'finished',
    command: match[2],
    itemId: readItemId(entry.text),
  };
}

function readItemId(text: string): string | undefined {
  try {
    const item: unknown = JSON.parse(text);
    if (item && typeof item === 'object' && 'id' in item && typeof item.id === 'string') {
      return item.id;
    }
  } catch {
    // Legacy tool entries can contain plain text.
  }

  return undefined;
}
