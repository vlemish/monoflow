import { useState, useEffect } from 'preact/hooks';
import { ExtensionMessageSchema, type WebviewMessage } from '../src/shared/protocol.js';
import type { Conversation, Task, Provider, Draft, Settings } from '../src/domain/session.js';
interface Props {
  task?: Task;
  conversation?: Conversation;
  root: string;
  post: (m: WebviewMessage) => void;
  title?: string;
  references?: string[];
  onCreate?: () => void;
}
export function Composer({
  task,
  conversation: c,
  root,
  post,
  title = '',
  references = [],
  onCreate,
}: Props) {
  const [draft, setDraft] = useState<Draft>(c?.draft ?? { text: '', attachments: [] });
  const [provider, setProvider] = useState<Provider>(c?.provider ?? 'codex');
  const [settings, setSettings] = useState<Settings>(
    c?.settings ?? { model: '', permission: 'default' },
  );
  const [query, setQuery] = useState<string>();
  const [models, setModels] = useState<string[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const active = c?.status === 'waiting' || c?.status === 'running';
  function update(next: Draft, options = settings) {
    setDraft(next);
    setSettings(options);
    if (task && c)
      post({ type: 'save', taskId: task.id, id: c.id, draft: next, settings: options });
  }
  useEffect(() => {
    if (c?.status === 'failed' && !draft.text) setDraft(c.draft);
  }, [c?.status]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (!['attached', 'files', 'models'].includes(event.data?.type)) return;
      const parsed = ExtensionMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.type === 'models' && m.provider === provider) setModels(m.models);
      if (m.type === 'attached' && m.root === root)
        update({ ...draft, attachments: [...draft.attachments, m.attachment] });
      if (m.type === 'files' && m.root === root && m.query === query) setPaths(m.paths);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  });
  function search(value?: string) {
    setQuery(value);
    setPaths([]);
    if (value !== undefined) post({ type: 'files', root, query: value });
  }
  function send() {
    if (active || !draft.text.trim()) return;
    const payload = { draft, settings, provider };
    if (!task) {
      post({ type: 'create', title, references, root, ...payload });
      onCreate?.();
    } else if (!c) post({ type: 'add', taskId: task.id, ...payload });
    else {
      post({ type: 'send', taskId: task.id, id: c.id, draft, settings });
      setDraft({ text: '', attachments: [] });
    }
    search();
  }
  return (
    <div class="form">
      {!c && (
        <label>
          Agent
          <select
            value={provider}
            onChange={(e) => {
              setModels([]);
              setProvider(e.currentTarget.value as Provider);
              setSettings({ model: '', permission: 'default' });
            }}
          >
            <option value="claude">Claude Code</option>
            <option value="codex">Codex</option>
          </select>
        </label>
      )}
      <div class="row">
        <label>
          Model
          <input
            disabled={active}
            list="available-models"
            onFocus={() => {
              if (!models.length) post({ type: 'models', root, provider });
            }}
            value={settings.model}
            placeholder="Default"
            onInput={(e) => update(draft, { ...settings, model: e.currentTarget.value })}
          />
          <datalist id="available-models">
            {models.map((model) => (
              <option value={model} />
            ))}
          </datalist>
        </label>
        <label>
          Permissions
          <select
            disabled={active}
            value={settings.permission}
            onChange={(e) =>
              update(draft, {
                ...settings,
                permission: e.currentTarget.value as Settings['permission'],
              })
            }
          >
            <option value="default">Default</option>
            <option value="read-only">Read only</option>
            <option value="workspace-write">
              {provider === 'claude' ? 'Accept edits' : 'Workspace write'}
            </option>
          </select>
        </label>
      </div>
      <div class="composer">
        {query !== undefined && (
          <div class="picker">
            <div class="row">
              <strong>Workspace files</strong>
              <button onClick={() => search()}>Close</button>
            </div>
            {paths.map((path) => (
              <button
                onClick={() => {
                  update({
                    text: draft.text.replace(/@[^\s@]*$/, ''),
                    attachments: [...draft.attachments, { path }],
                  });
                  search();
                }}
              >
                {path}
              </button>
            ))}
          </div>
        )}
        {draft.attachments.map((a, i) => (
          <button
            onClick={() =>
              update({ ...draft, attachments: draft.attachments.filter((_, j) => j !== i) })
            }
          >
            {a.path}
            {a.line ? ' · ' + a.line : ''} ×
          </button>
        ))}
        <textarea
          rows={c ? 2 : 4}
          aria-label="Prompt"
          placeholder={c ? 'Send a message…' : 'Describe what you want to do…'}
          value={draft.text}
          onInput={(e) => {
            const text = e.currentTarget.value;
            update({ ...draft, text });
            search(text.match(/(?:^|\s)@([^\s@]*)$/)?.[1]);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') search();
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && query === undefined) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div class="actions">
          <button onClick={() => post({ type: 'attach', selection: false, root })}>+ File</button>
          <button onClick={() => post({ type: 'attach', selection: true, root })}>
            + Selection
          </button>
          <button aria-label="Find file" onClick={() => search('')}>
            @
          </button>
          {active && task && c ? (
            <button onClick={() => post({ type: 'stop', taskId: task.id, id: c.id })}>Stop</button>
          ) : (
            <button class="primary" disabled={!draft.text.trim()} onClick={send}>
              {!c ? 'Start session' : c.status === 'interrupted' ? 'Resume & send' : 'Send'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
