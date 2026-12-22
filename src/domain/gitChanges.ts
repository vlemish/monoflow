export interface ChangeFile {
  path: string;
  previousPath?: string;
  status: 'added' | 'modified' | 'renamed' | 'deleted';
  layer?: 'staged' | 'unstaged' | 'untracked';
  before: string;
  after: string;
  attribution?: 'Pre-existing' | 'During task' | 'Mixed' | 'Uncertain' | 'Unknown';
}

export interface TaskChanges {
  branch: string;
  base: string;
  worktree?: string;
  uncommitted: ChangeFile[];
  commits: { id: string; subject: string }[];
  all: ChangeFile[];
  upstreamMissing: boolean;
  warning?: string;
}
