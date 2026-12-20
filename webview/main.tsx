import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import {
  ExtensionMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from '../src/shared/protocol.js';
import type { Task, Conversation } from '../src/domain/session.js';
import './style.css';
import { TranscriptMessages } from './transcript.js';
import { TranscriptScroll } from './scroll.js';
import { Composer } from './composer.js';
import { Icon } from './icon.js';

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void };

const host = acquireVsCodeApi();
const post = (message: WebviewMessage) => host.postMessage(message);

type Snapshot = Extract<ExtensionMessage, { type: 'snapshot' }>;

const name = (path: string) => path.split(/[\\/]/).at(-1);

function Chat({ task, conversation }: { task: Task; conversation: Conversation }) {
  const target = { taskId: task.id, id: conversation.id };
  const changed = [...new Set(conversation.entries.flatMap((entry) => entry.files ?? []))];
  return (
    <>
      <TranscriptScroll>
        <TranscriptMessages task={task} conversation={conversation} post={post} />
        {changed.length > 0 && (
          <details>
            <summary>Referenced files ({changed.length})</summary>
            {changed.map((path) => (
              <button class="link" onClick={() => post({ type: 'file', path, root: task.root })}>
                {path} ↗
              </button>
            ))}
          </details>
        )}
        {conversation.status === 'interrupted' && (
          <p class="alert">The last turn was interrupted. Send a message to resume.</p>
        )}
        {conversation.status === 'running' && (
          <div class="working" role="status">
            Working…
          </div>
        )}
      </TranscriptScroll>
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
      <Composer post={post} root={task.root} task={task} conversation={conversation} />
    </>
  );
}

function TaskView({ task, data }: { task: Task; data: Snapshot }) {
  const conversationId = data.id;
  const conversation =
    task.conversations.find((item) => item.id === conversationId) ?? task.conversations[0];
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [conversation.id]);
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
        <button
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
      </header>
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
              {item.title} ({item.provider})
            </option>
          ))}
        </select>
        <span class={'badge ' + conversation.status}>{conversation.status}</span>
      </div>
      {adding ? (
        <>
          <h2>New conversation</h2>
          <Composer
            post={post}
            root={task.root}
            task={task}
            preferences={data.preferences?.find((item) => item.root === task.root)}
            allowSaveDefaults={data.roots.includes(task.root)}
          />
        </>
      ) : (
        <Chat key={conversation.id} task={task} conversation={conversation} />
      )}
    </main>
  );
}

type DashboardSectionConfig = {
  title: string;
  emptyMessage: string;
  matches: (conversation: Conversation) => boolean;
};

const DASHBOARD_SECTIONS: DashboardSectionConfig[] = [
  {
    title: 'Needs attention',
    emptyMessage: 'No pending decisions or errors.',
    matches: (conversation) => ['waiting', 'failed', 'interrupted'].includes(conversation.status),
  },
  {
    title: 'Running tasks',
    emptyMessage: 'No active sessions.',
    matches: (conversation) => conversation.status === 'running',
  },
  {
    title: 'Recent tasks',
    emptyMessage: 'Completed conversations appear here.',
    matches: (conversation) => conversation.status === 'idle',
  },
];

function DashboardSection({ section, tasks }: { section: DashboardSectionConfig; tasks: Task[] }) {
  const rows = tasks.flatMap((task) =>
    task.conversations.filter(section.matches).map((conversation) => ({ task, conversation })),
  );

  return (
    <section class="card">
      <h2>
        {section.title} <small>{rows.length}</small>
      </h2>
      {!rows.length && <small>{section.emptyMessage}</small>}
      {rows.map(({ task, conversation }) => (
        <button
          class="task"
          onClick={() => post({ type: 'open', taskId: task.id, id: conversation.id })}
        >
          <span>
            <strong>{task.title}</strong>
            <small>
              {conversation.title} ({conversation.provider}, {name(task.root)})
            </small>
          </span>
          <span class={'badge ' + conversation.status}>{conversation.status}</span>
        </button>
      ))}
    </section>
  );
}

function Dashboard({ data }: { data: Snapshot }) {
  const [creating, setCreating] = useState(false);
  const [selectedRoot, setRoot] = useState(data.root ?? data.roots[0] ?? '');
  const root = data.roots.includes(selectedRoot) ? selectedRoot : (data.roots[0] ?? '');
  const [title, setTitle] = useState('');
  const [refs, setRefs] = useState('');
  const list = data.tasks.filter((task) => !data.root || task.root === data.root);
  if (creating && root)
    return (
      <main>
        <header>
          <h1>New task</h1>
          <button onClick={() => setCreating(false)}>Cancel</button>
        </header>
        <label>
          Repository
          <select value={root} onChange={(event) => setRoot(event.currentTarget.value)}>
            {data.roots.map((workspaceRoot) => (
              <option value={workspaceRoot}>{workspaceRoot}</option>
            ))}
          </select>
        </label>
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
          preferences={data.preferences?.find((item) => item.root === root)}
          allowSaveDefaults
          root={root}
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
          <small>{data.root ?? 'Monitor and reopen direct sessions.'}</small>
        </div>
        <button class="primary" disabled={!data.roots.length} onClick={() => setCreating(true)}>
          <Icon name="plus" /> New task
        </button>
      </header>
      {!data.roots.length && <p>Open a folder in VS Code to start a session.</p>}
      {DASHBOARD_SECTIONS.map((section) => (
        <DashboardSection key={section.title} section={section} tasks={list} />
      ))}
    </main>
  );
}

function renderWorkspaceView(data: Snapshot, task: Task | undefined) {
  if (task) return <TaskView task={task} data={data} />;
  if (data.taskId) return <p>Reopen this task’s workspace folder.</p>;
  return <Dashboard key={data.root} data={data} />;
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
