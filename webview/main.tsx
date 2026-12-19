import { render } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import {
  ExtensionMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from '../src/shared/protocol.js';
import type { Task, Conversation, Entry } from '../src/domain/session.js';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import './style.css';
import { Composer } from './composer.js';
declare function acquireVsCodeApi(): { postMessage(m: WebviewMessage): void };
const host = acquireVsCodeApi();
const post = (m: WebviewMessage) => host.postMessage(m);
type Snapshot = Extract<ExtensionMessage, { type: 'snapshot' }>;
const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight: (code, lang) =>
    lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : '',
});
md.disable('image');
const name = (path: string) => path.split(/[\\/]/).at(-1);
function Transcript({ entry, task }: { entry: Entry; task: Task }) {
  const copy = () => navigator.clipboard.writeText(entry.text);
  const open = (path: string, line?: number) => post({ type: 'file', path, root: task.root, line });
  return (
    <article class={entry.kind}>
      {entry.kind === 'tool' ? (
        <details>
          <summary>{entry.title}</summary>
          <pre>{entry.text}</pre>
          <button onClick={copy}>Copy output</button>
        </details>
      ) : entry.kind === 'assistant' ? (
        <>
          <div class="row">
            <strong>Assistant</strong>
            <button class="link" onClick={copy}>
              Copy
            </button>
          </div>
          <div
            onClick={(e) => {
              const a = (e.target as Element).closest('a');
              if (!a) return;
              e.preventDefault();
              const href = a.getAttribute('href') ?? '';
              if (/^https?:/i.test(href)) post({ type: 'link', url: href });
              else open(decodeURI(href));
            }}
            dangerouslySetInnerHTML={{ __html: md.render(entry.text) }}
          />
        </>
      ) : (
        <>
          {entry.kind === 'user' && <strong>You</strong>}
          <div class="plain">{entry.text}</div>
        </>
      )}
      {entry.attachments?.map((a) => (
        <button class="link" onClick={() => open(a.path, a.line)}>
          {a.path}
          {a.line ? ' · ' + a.line : ''}
        </button>
      ))}
      {entry.files?.map((path) => (
        <button class="link" onClick={() => open(path)}>
          {path} ↗
        </button>
      ))}
    </article>
  );
}
function Chat({ task, c }: { task: Task; c: Conversation }) {
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [c]);
  const target = { taskId: task.id, id: c.id };
  const changed = [...new Set(c.entries.flatMap((e) => e.files ?? []))];
  return (
    <>
      <div
        class="transcript"
        ref={log}
        onScroll={(e) => {
          const d = e.currentTarget;
          follow.current = d.scrollHeight - d.scrollTop - d.clientHeight < 48;
        }}
      >
        {c.entries.map((entry, i) => (
          <Transcript key={i} entry={entry} task={task} />
        ))}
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
        {c.status === 'interrupted' && (
          <p class="alert">The last turn was interrupted. Send a message to resume.</p>
        )}
        {c.status === 'running' && <p role="status">Working…</p>}
      </div>
      {c.approvals.map((a) => (
        <section key={a.id} class="alert">
          <strong>{a.title}</strong>
          <pre>{a.detail}</pre>
          <div class="actions">
            {[false, true].map((allow) => (
              <button
                class={allow ? 'primary' : ''}
                onClick={() => post({ type: 'answer', ...target, approvalId: a.id, allow })}
              >
                {allow ? 'Allow once' : 'Deny'}
              </button>
            ))}
          </div>
        </section>
      ))}
      <Composer post={post} root={task.root} task={task} conversation={c} />
    </>
  );
}
function TaskView({ task, id }: { task: Task; id?: string }) {
  const c = task.conversations.find((c) => c.id === id) ?? task.conversations[0];
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [c.id]);
  return (
    <main class="chat">
      <header>
        <div>
          <h1>{task.title}</h1>
          <small>
            {name(task.root)}{' '}
            {task.references.map((ref) =>
              /^https?:\/\//i.test(ref) ? (
                <button class="link" onClick={() => post({ type: 'link', url: ref })}>
                  {ref} ↗
                </button>
              ) : (
                ' · ' + ref
              ),
            )}
          </small>
        </div>
        <button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Conversation'}</button>
      </header>
      <div class="row">
        <select
          aria-label="Conversation"
          value={c.id}
          onChange={(e) => {
            setAdding(false);
            post({ type: 'open', taskId: task.id, id: e.currentTarget.value });
          }}
        >
          {task.conversations.map((v) => (
            <option value={v.id}>
              {v.title} · {v.provider} · {v.status}
            </option>
          ))}
        </select>
        <span class={'badge ' + c.status}>{c.status}</span>
      </div>
      {adding ? (
        <>
          <h2>New conversation</h2>
          <Composer post={post} root={task.root} task={task} />
        </>
      ) : (
        <Chat key={c.id} task={task} c={c} />
      )}
    </main>
  );
}
function Dashboard({ data }: { data: Snapshot }) {
  const [creating, setCreating] = useState(false);
  const [root, setRoot] = useState(data.root ?? data.roots[0] ?? '');
  const [title, setTitle] = useState('');
  const [refs, setRefs] = useState('');
  const list = data.tasks.filter((t) => !data.root || t.root === data.root);
  if (creating)
    return (
      <main>
        <header>
          <h1>New task</h1>
          <button onClick={() => setCreating(false)}>Cancel</button>
        </header>
        <label>
          Repository
          <select value={root} onChange={(e) => setRoot(e.currentTarget.value)}>
            {data.roots.map((r) => (
              <option value={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Task name
          <input
            value={title}
            placeholder="Use the first line of the prompt"
            onInput={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <label>
          References
          <input
            value={refs}
            placeholder="Optional · ticket, URL or custom ID, separated by commas"
            onInput={(e) => setRefs(e.currentTarget.value)}
          />
        </label>
        <Composer
          key={root}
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
          + New task
        </button>
      </header>
      {!data.roots.length && <p>Open a folder in VS Code to start a session.</p>}
      {['Needs attention', 'Running tasks', 'Recent tasks'].map((heading, i) => {
        const rows = list.flatMap((t) =>
          t.conversations
            .filter((c) =>
              i === 0
                ? ['waiting', 'failed', 'interrupted'].includes(c.status)
                : i === 1
                  ? c.status === 'running'
                  : c.status === 'idle',
            )
            .map((c) => ({ t, c })),
        );
        return (
          <section class="card">
            <h2>
              {heading} <small>{rows.length}</small>
            </h2>
            {!rows.length && (
              <small>
                {
                  [
                    'No pending decisions or errors.',
                    'No active sessions.',
                    'Completed conversations appear here.',
                  ][i]
                }
              </small>
            )}
            {rows.map(({ t, c }) => (
              <button class="task" onClick={() => post({ type: 'open', taskId: t.id, id: c.id })}>
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {c.title} · {c.provider} · {name(t.root)}
                  </small>
                </span>
                <span class={'badge ' + c.status}>{c.status}</span>
              </button>
            ))}
          </section>
        );
      })}
    </main>
  );
}
function App() {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  useEffect(() => {
    function receive(event: MessageEvent) {
      const parsed = ExtensionMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.type === 'acknowledge') post({ type: 'connected', version: 1 });
      if (m.type === 'snapshot') setData(m);
      if (m.type === 'error') setError(m.text);
    }
    window.addEventListener('message', receive);
    post({ type: 'ready', version: 1 });
    return () => window.removeEventListener('message', receive);
  }, []);
  if (!data) return <p>Loading workspace…</p>;
  const task = data.tasks.find((t) => t.id === data.taskId);
  return (
    <>
      {error && (
        <div class="alert" role="alert">
          {error} <button onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {task ? (
        <TaskView task={task} id={data.id} />
      ) : data.taskId ? (
        <p>Reopen this task’s workspace folder.</p>
      ) : (
        <Dashboard key={data.root} data={data} />
      )}
    </>
  );
}
render(<App />, document.getElementById('app')!);
