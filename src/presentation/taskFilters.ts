import type { Task } from '../domain/session.js';

export interface TaskFilters {
  query: string;
  root: string;
  archive: string;
  status: string;
  provider: string;
}

export function filterTasks(tasks: Task[], filters: TaskFilters): Task[] {
  const query = filters.query.trim().toLocaleLowerCase();

  return tasks.flatMap((task) => {
    if (filters.root && task.root !== filters.root) return [];
    if (filters.archive === 'active' && task.archived) return [];
    if (filters.archive === 'archived' && !task.archived) return [];

    if (!task.title.toLocaleLowerCase().includes(query)) return [];

    const conversations = task.conversations.filter(
      (conversation) =>
        (!filters.status || conversation.status === filters.status) &&
        (!filters.provider || conversation.provider === filters.provider),
    );

    return conversations.length ? [{ ...task, conversations }] : [];
  });
}
