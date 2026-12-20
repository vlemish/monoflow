import { DatabaseSync } from 'node:sqlite';
import { task as taskSchema, type Task } from '../domain/session.js';

function initializeSchema(database: DatabaseSync) {
  const version = database.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 1) return;

  if (version !== 0) {
    database.close();
    throw Error('Unsupported database version');
  }

  database.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS tasks(
      id TEXT PRIMARY KEY,
      root TEXT NOT NULL,
      body TEXT NOT NULL,
      revision INTEGER NOT NULL
    );
    PRAGMA user_version=1;
    COMMIT;
  `);
}

export function catalog(databasePath: string) {
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
  initializeSchema(database);

  const revisions = new Map<string, number>();

  function list(roots: string[]) {
    if (!roots.length) return [];

    const placeholders = roots.map(() => '?').join(',');
    const rows = database
      .prepare('SELECT * FROM tasks WHERE root IN (' + placeholders + ')')
      .all(...roots);

    return rows.map((row) => {
      const task = taskSchema.parse(JSON.parse(String(row.body)));
      revisions.set(task.id, Number(row.revision));
      return task;
    });
  }

  function save(task: Task) {
    const revision = revisions.get(task.id) ?? 0;
    const result = database
      .prepare(
        `
      INSERT INTO tasks VALUES (?,?,?,1)
      ON CONFLICT(id) DO UPDATE SET root=excluded.root, body=excluded.body, revision=revision+1 WHERE revision=?
    `,
      )
      .run(task.id, task.git?.repositoryRoot ?? task.root, JSON.stringify(task), revision);

    if (!result.changes) throw Error('Task changed in another window. Reload before continuing.');
    revisions.set(task.id, revision + 1);
  }

  return { list, save, close: () => database.close() };
}
