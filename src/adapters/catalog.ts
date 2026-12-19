import { DatabaseSync } from 'node:sqlite';
import { task, type Task } from '../domain/session.js';

export function catalog(path: string) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
  const version = db.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 0)
    db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, root TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL);
 PRAGMA user_version=1; COMMIT;`);
  else if (version !== 1) {
    db.close();
    throw Error('Unsupported database version');
  }
  const revisions = new Map<string, number>();
  return {
    list(roots: string[]) {
      if (!roots.length) return [];
      return db
        .prepare('SELECT * FROM tasks WHERE root IN (' + roots.map(() => '?').join(',') + ')')
        .all(...roots)
        .map((row) => {
          const value = task.parse(JSON.parse(String(row.body)));
          revisions.set(value.id, Number(row.revision));
          return value;
        });
    },
    save(value: Task) {
      const revision = revisions.get(value.id) ?? 0;
      const result = db
        .prepare(
          `INSERT INTO tasks VALUES (?,?,?,1)
 ON CONFLICT(id) DO UPDATE SET body=excluded.body, revision=revision+1 WHERE revision=?`,
        )
        .run(value.id, value.root, JSON.stringify(value), revision);
      if (!result.changes) throw Error('Task changed in another window. Reload before continuing.');
      revisions.set(value.id, revision + 1);
    },
    close: () => db.close(),
  };
}
