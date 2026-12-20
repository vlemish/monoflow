import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import {
  ExtensionMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from '../src/shared/protocol.js';
import type { Task, Conversation } from '../src/domain/session.js';
import { NO_REPOSITORY } from '../src/domain/session.constants.js';
import './style.css';
import { taskStatus } from '../src/presentation/taskStatus.js';
import { filterTasks } from '../src/presentation/taskFilters.js';
import { FilterBar, defaultFilters } from './filters.js';
import { TranscriptMessages } from './transcript.js';
import { TranscriptScroll } from './scroll.js';
import { GitSelectors, useGit } from './git.js';
import { Composer } from './composer.js';
import { Icon } from './icon.js';
import { dashboardItems, type DashboardItem } from '../src/presentation/dashboard.js';

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void };

const host = acquireVsCodeApi();
const post = (message: WebviewMessage) => host.postMessage(message);

type Snapshot = Extract<ExtensionMessage, { type: 'snapshot' }>;

const name = (path: string) =>
  path === NO_REPOSITORY ? 'No repository' : path.split(/[\\/]/).at(-1);

function TaskActions({ task }: { task: Task }) {
  if (task.archived)
    return <button onClick={() => post({ type: 'restore', taskId: task.id })}>Restore</button>;

  return (
    <select
      class="task-actions"
      aria-label={'Actions for ' + task.title}
      onChange={(event) => {
        const type = event.currentTarget.value;
        event.currentTarget.value = '';
        if (type === 'rename' || type === 'archive') post({ type, taskId: task.id });
      }}
    >
      <option value="">Actions</option>
      <option value="rename">Rename</option>
      <option value="archive">Archive</option>
    </select>
  );
}

function composerRoot(task: Task) {
  if (task.root === NO_REPOSITORY) return NO_REPOSITORY;
  return task.git?.worktree ?? '';
}

function Approvals({ task, conversation }: { task: Task; conversation: Conversation }) {
  const target = { taskId: task.id, id: conversation.id };

  return (
    <>
      {' '}
      {conversation.approvals.map((approval) => (
        <section key={approval.id} class="alert">
          <strong>{approval.title}</strong>
          <pre>{approval.detail}</pre>
          <div class="actions">
            {[false, true].map((allow) => (
              <button
                class={allow ? 'primary' : ''}
                onClick={() => post({ type: 'answer', ...target, approvalId: approval.id, allow })}
              >
                {allow ? 'Allow once' : 'Deny'}
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Chat({
  task,
  conversation,
  blocked,
}: {
  task: Task;
  conversation: Conversation;
  blocked: boolean;
}) {
  const changed = [...new Set(conversation.entries.flatMap((entry) => entry.files ?? []))];
  return (
    <>
      <TranscriptScroll>
        <TranscriptMessages task={task} conversation={conversation} post={post} />
        {changed.length > 0 && task.root !== NO_REPOSITORY && (
          <details>
            <summary>Referenced files ({changed.length})</summary>
            {changed.map((path) => (
              <button
                class="link"
                onClick={() => post({ type: 'file', path, root: task.git?.worktree ?? '' })}
              >
                {path} ↗
              </button>
            ))}
          </details>
        )}
        {!task.archived && conversation.status === 'interrupted' && (
          <p class="alert">The last turn was interrupted. Send a message to resume.</p>
        )}
        {conversation.status === 'running' && (
          <div class="working" role="status">
            Working…
          </div>
        )}
      </TranscriptScroll>
      <Approvals task={task} conversation={conversation} />
      {task.archived ? (
        <p>Archived task. Restore to continue this conversation.</p>
      ) : (
        <Composer
          post={post}
          blocked={blocked}
          root={composerRoot(task)}
          task={task}
          conversation={conversation}
        />
      )}
    </>
  );
}

function TaskView({ task, data }: { task: Task; data: Snapshot }) {
  const conversationId = data.id;
  const conversation =
    task.conversations.find((item) => item.id === conversationId) ?? task.conversations[0];
  const hasRepository = task.root !== NO_REPOSITORY;
  const context = useGit(hasRepository ? task.root : '', post, task.git);
  const [editing, setEditing] = useState(false);
  const busy = task.conversations.some(
    (item) => item.status === 'running' || item.status === 'waiting',
  );
  const blocked = hasRepository && (!!context.warning || editing);
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [conversation.id, task.archived]);
  return (
    <main class="chat">
      <header>
        <div>
          <h1>{task.title}</h1>
          <small>
            {name(task.root)}
            {task.references.map((ref) => (
              <>
                {', '}
                {/^https?:\/\//i.test(ref) ? (
                  <button class="link" onClick={() => post({ type: 'link', url: ref })}>
                    {ref} ↗
                  </button>
                ) : (
                  ref
                )}
              </>
            ))}
          </small>
        </div>
        <TaskActions task={task} />
        {!task.archived && (
          <button
            disabled={blocked && !adding}
            title={adding ? 'Cancel new conversation' : 'Add conversation'}
            aria-label={adding ? 'Cancel new conversation' : 'Add conversation'}
            onClick={() => setAdding(!adding)}
          >
            {adding ? (
              'Cancel'
            ) : (
              <>
                <Icon name="plus" /> Conversation
              </>
            )}
          </button>
        )}
      </header>
      {hasRepository && (
        <section class="git-summary">
          <div class="row">
            {task.git && (
              <span title={task.git.worktree}>
                {task.git.branch} → {task.git.base} ·{' '}
                {task.git.worktree ? name(task.git.worktree) : 'Inspection only'}
              </span>
            )}
            {!task.archived && (
              <button
                disabled={busy}
                onClick={() => {
                  context.setDraft(undefined);
                  setEditing(!editing);
                  if (!editing) context.refresh();
                }}
              >
                {editing ? 'Cancel' : 'Change Git context'}
              </button>
            )}
            {!editing && <button onClick={context.refresh}>Refresh</button>}
          </div>
          {editing && (
            <>
              <GitSelectors state={context} />
              <button
                class="primary"
                disabled={!!context.problem || busy}
                onClick={() => {
                  if (!context.git || context.problem) return;
                  post({ type: 'changeGit', taskId: task.id, git: context.git });
                  setEditing(false);
                }}
              >
                Save Git context
              </button>
            </>
          )}
          {!editing && context.warning && (
            <p role="status" class="alert">
              {context.warning}
            </p>
          )}
        </section>
      )}
      <div class="row">
        <select
          aria-label="Conversation"
          value={conversation.id}
          onChange={(event) => {
            setAdding(false);
            post({ type: 'open', taskId: task.id, id: event.currentTarget.value });
          }}
        >
          {task.conversations.map((item) => (
            <option value={item.id}>
              {item.title} ({item.provider}, {item.status})
            </option>
          ))}
        </select>
        <span class={'badge ' + conversation.status}>{conversation.status}</span>
      </div>
      {adding && !task.archived ? (
        <>
          <Approvals task={task} conversation={conversation} />
          <h2>New conversation</h2>
          <Composer
            post={post}
            root={composerRoot(task)}
            repository={task.root}
            blocked={blocked}
            task={task}
            preferences={data.preferences?.find((item) => item.root === task.root)}
            allowSaveDefaults={data.roots.includes(task.root)}
          />
        </>
      ) : (
        <Chat blocked={blocked} key={conversation.id} task={task} conversation={conversation} />
      )}
    </main>
  );
}

function providerStatus(available?: boolean) {
  if (available === undefined) return 'Checking…';
  return available ? 'Available' : 'Unavailable';
}

function DashboardRows({
  rows,
  summaries,
}: {
  rows: DashboardItem[];
  summaries: Map<string, string>;
}) {
  return (
    <>
      {rows.map(({ task, conversation }) => (
        <div class="row task-row" key={conversation.id}>
          <button
            class="task"
            onClick={() => post({ type: 'open', taskId: task.id, id: conversation.id })}
          >
            <span>
              <strong>
                {task.title}
                {task.archived && ' · Archived'}
                {summaries.has(task.id) && <small> {summaries.get(task.id)}</small>}
              </strong>
              <small>
                {conversation.title} ({conversation.provider}, {name(task.root)})
                {conversation.status === 'idle' && conversation.completedAt !== undefined && (
                  <> · Completed {new Date(conversation.completedAt).toLocaleString()}</>
                )}
              </small>
            </span>
            <span class={'badge ' + conversation.status}>{conversation.status}</span>
          </button>
          <TaskActions task={task} />
        </div>
      ))}
    </>
  );
}

function Dashboard({ data }: { data: Snapshot }) {
  const [creating, setCreating] = useState(!!data.createRequest);
  const [selectedRoot, setRoot] = useState(data.root ?? data.roots[0] ?? NO_REPOSITORY);
  const root =
    selectedRoot === NO_REPOSITORY || data.roots.includes(selectedRoot)
      ? selectedRoot
      : NO_REPOSITORY;
  const hasRepository = root !== NO_REPOSITORY;
  const context = useGit(creating && hasRepository ? root : '', post);
  const [title, setTitle] = useState('');
  const [refs, setRefs] = useState('');
  const [filters, setFilters] = useState({ ...defaultFilters, root: data.root ?? '' });
  const roots = [...new Set([...data.roots, ...data.tasks.map((task) => task.root)])];
  const summaries = new Map(
    data.tasks
      .filter((task) => task.conversations.length > 1)
      .map((task) => [task.id, taskStatus(task.conversations).label]),
  );
  const list = filterTasks(data.tasks, filters);
  const items = dashboardItems(list);

  function startCreation() {
    setRoot(filters.root || data.roots[0] || NO_REPOSITORY);
    setCreating(true);
  }

  if (creating)
    return (
      <main>
        <header>
          <h1>New task</h1>
          <button onClick={() => setCreating(false)}>Cancel</button>
        </header>
        <label>
          Repository
          <select value={root} onChange={(event) => setRoot(event.currentTarget.value)}>
            <option value={NO_REPOSITORY}>No repository</option>
            {data.roots.map((workspaceRoot) => (
              <option value={workspaceRoot}>{workspaceRoot}</option>
            ))}
          </select>
        </label>
        {hasRepository && <GitSelectors state={context} />}
        <label>
          Task name
          <input
            value={title}
            placeholder="Use the first line of the prompt"
            onInput={(event) => setTitle(event.currentTarget.value)}
          />
        </label>
        <label>
          References
          <input
            value={refs}
            placeholder="Optional tickets, URLs or custom IDs, separated by commas"
            onInput={(event) => setRefs(event.currentTarget.value)}
          />
        </label>
        <Composer
          key={root}
          providerAvailability={data.providerAvailability}
          preferences={data.preferences?.find((item) => item.root === root)}
          allowSaveDefaults={hasRepository}
          root={hasRepository ? (context.git?.worktree ?? '') : NO_REPOSITORY}
          repository={root}
          git={context.git}
          blocked={hasRepository && !!context.problem}
          post={post}
          title={title}
          references={refs.split(',')}
          onCreate={() => {
            setCreating(false);
            setTitle('');
            setRefs('');
          }}
        />
      </main>
    );
  return (
    <main>
      <header>
        <div>
          <h1>Workspace</h1>
          <small>{filters.root ? name(filters.root) : 'Monitor and reopen direct sessions.'}</small>
        </div>
        <button class="primary" onClick={startCreation}>
          <Icon name="plus" /> New task
        </button>
      </header>
      {!data.roots.length && <p>You can start a session without a repository.</p>}
      <FilterBar filters={filters} roots={roots} onChange={setFilters} />
      {!list.length && data.tasks.length > 0 ? (
        <p role="status">No tasks match these filters.</p>
      ) : (
        [
          {
            title: 'Needs attention',
            empty: 'No pending decisions or errors.',
            rows: items.attention,
          },
          { title: 'Running tasks', empty: 'No active sessions.', rows: items.running },
          {
            title: 'Recently completed',
            empty: 'No completed conversations yet.',
            rows: items.recent,
          },
        ].map(({ title, empty, rows }) => (
          <section class="card" key={title}>
            <h2>
              {title} <small>{rows.length}</small>
            </h2>
            {!rows.length && <small>{empty}</small>}
            <DashboardRows rows={rows} summaries={summaries} />
          </section>
        ))
      )}
      {!!items.older.length && (
        <details class="card">
          <summary>Other idle conversations ({items.older.length})</summary>
          <DashboardRows rows={items.older} summaries={summaries} />
        </details>
      )}
      <section class="card">
        <h2>Provider availability</h2>
        <div class="actions" role="status">
          <span>Codex · {providerStatus(data.providerAvailability?.codex)}</span>
          <span>Claude Code · {providerStatus(data.providerAvailability?.claude)}</span>
          <button
            disabled={!data.providerAvailability}
            onClick={() => post({ type: 'refreshProviders' })}
          >
            Refresh
          </button>
        </div>
        <small>Checks local CLI executables only.</small>
      </section>
    </main>
  );
}

function renderWorkspaceView(data: Snapshot, task: Task | undefined) {
  if (task) return <TaskView task={task} data={data} />;
  if (data.taskId) return <p>Reopen this task’s workspace folder.</p>;
  return <Dashboard key={JSON.stringify([data.root, data.createRequest])} data={data} />;
}

function App() {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  useEffect(() => {
    function receive(event: MessageEvent) {
      const parsed = ExtensionMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === 'acknowledge') {
        post({ type: 'connected', version: 1 });
      } else if (message.type === 'snapshot') {
        setData(message);
      } else if (message.type === 'error') {
        setError(message.text);
      }
    }
    window.addEventListener('message', receive);
    post({ type: 'ready', version: 1 });
    return () => window.removeEventListener('message', receive);
  }, []);
  if (!data) return <p>Loading workspace…</p>;
  const selectedTask = data.tasks.find((task) => task.id === data.taskId);
  return (
    <>
      {error && (
        <div class="alert" role="alert">
          {error} <button onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {renderWorkspaceView(data, selectedTask)}
    </>
  );
}

render(<App />, document.getElementById('app')!);
