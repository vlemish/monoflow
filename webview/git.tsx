import { useEffect, useState } from 'preact/hooks';
import type { GitContext } from '../src/domain/session.js';
import {
  ExtensionMessageSchema,
  type GitOptions,
  type WebviewMessage,
} from '../src/shared/protocol.js';
import { gitWarning, selectionWarning } from '../src/shared/gitWarning.js';

type Post = (message: WebviewMessage) => void;

function defaults(options: GitOptions, saved?: GitContext): GitContext {
  const branch = saved?.branch ?? options.current ?? '';
  const base = saved?.base ?? options.defaultBase ?? '';
  const matching = options.worktrees.filter((item) => item.branch === branch);
  const selected = matching.find((item) => item.path === options.root) ?? matching[0];

  return {
    repositoryRoot: options.repositoryRoot,
    branch,
    base,
    worktree: saved ? saved.worktree : selected?.path,
  };
}

export function useGit(root: string, post: Post, saved?: GitContext) {
  const [result, setResult] = useState<GitOptions>();
  const [draft, setDraft] = useState<GitContext>();
  const options = result?.root === root ? result : undefined;

  function refresh() {
    if (root) post({ type: 'gitOptions', root });
  }

  useEffect(() => {
    setDraft(undefined);
    setResult(undefined);
    if (!root) return;

    function receive(event: MessageEvent) {
      if (event.data?.type !== 'gitOptions') return;
      const parsed = ExtensionMessageSchema.safeParse(event.data);
      if (
        parsed.success &&
        parsed.data.type === 'gitOptions' &&
        parsed.data.options.root === root
      ) {
        const options = parsed.data.options;
        setResult(options);
        if (!saved && !options.error && options.branches.length)
          setDraft((previous) => previous ?? defaults(options));
      }
    }

    window.addEventListener('message', receive);
    window.addEventListener('focus', refresh);
    refresh();
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('focus', refresh);
    };
  }, [root]);

  const git = options && (draft ?? defaults(options, saved));
  const problem = git && options ? selectionWarning(git, options) : 'Reading Git context…';

  function warning() {
    if (!options) return 'Reading Git context…';
    if (!saved) return 'Choose a Git context to run this task.';
    return gitWarning(saved, options);
  }

  return { git, options, setDraft, refresh, problem, warning: warning() };
}

export function GitSelectors({ state }: { state: ReturnType<typeof useGit> }) {
  const { options, git, setDraft, refresh, problem } = state;
  if (!options || !git) return <small>Reading Git context…</small>;
  const matches = options.worktrees.filter((item) => item.branch === git.branch);

  function selectBranch(branch: string) {
    if (!options || !git) return;
    const worktree = options.worktrees.find((item) => item.branch === branch)?.path;
    setDraft({ ...git, branch, worktree });
  }

  return (
    <section class="git-context">
      <div class="row">
        <label>
          Branch
          <select value={git.branch} onChange={(event) => selectBranch(event.currentTarget.value)}>
            {!options.branches.includes(git.branch) && (
              <option disabled value={git.branch}>
                {git.branch || 'Select branch'}
              </option>
            )}
            {options.branches.map((branch) => (
              <option value={branch}>{branch}</option>
            ))}
          </select>
        </label>
        <label>
          Comparison base
          <select
            value={git.base}
            onChange={(event) => setDraft({ ...git, base: event.currentTarget.value })}
          >
            {!options.bases.includes(git.base) && (
              <option disabled value={git.base}>
                {git.base || 'Select base'}
              </option>
            )}
            {options.bases.map((base) => (
              <option value={base}>{base}</option>
            ))}
          </select>
        </label>
        <label>
          Worktree
          <select
            value={git.worktree ?? ''}
            onChange={(event) =>
              setDraft({ ...git, worktree: event.currentTarget.value || undefined })
            }
          >
            <option value="">Inspection only</option>
            {git.worktree && !matches.some((item) => item.path === git.worktree) && (
              <option disabled value={git.worktree}>
                {git.worktree} (unavailable)
              </option>
            )}
            {matches.map(({ path }) => (
              <option value={path}>{path}</option>
            ))}
          </select>
        </label>
        <button onClick={refresh}>Refresh</button>
      </div>
      {problem && (
        <p class="alert" role="alert">
          {problem}
        </p>
      )}
      {!problem && !git.worktree && (
        <small>
          Inspection only. Your prompt stays in the draft until you select a worktree and send it.
        </small>
      )}
    </section>
  );
}
