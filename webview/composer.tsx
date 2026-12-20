import { useState, useEffect } from 'preact/hooks';
import { effortLabel, getEffortOptions } from '../src/presentation/effort.js';
import {
  automaticReview,
  permissionSelection,
  reviewDescription,
  selectPermission,
} from '../src/presentation/permissions.js';
import { Icon } from './icon.js';
import {
  ExtensionMessageSchema,
  type RepositoryPreferences,
  type WebviewMessage,
} from '../src/shared/protocol.js';
import type {
  Conversation,
  Task,
  Provider,
  Draft,
  Settings,
  ModelOption,
  GitContext,
} from '../src/domain/session.js';
import { NO_REPOSITORY } from '../src/domain/session.constants.js';

interface Props {
  providerAvailability?: Record<Provider, boolean>;
  preferences?: RepositoryPreferences;
  allowSaveDefaults?: boolean;
  task?: Task;
  conversation?: Conversation;
  root: string;
  repository?: string;
  git?: GitContext;
  blocked?: boolean;
  post: (message: WebviewMessage) => void;
  title?: string;
  references?: string[];
  onCreate?: () => void;
}

function getSubmitLabel(conversation?: Conversation): string {
  if (!conversation) return 'Start session';
  if (conversation.status === 'interrupted') return 'Resume & send';
  return 'Send';
}

export function Composer({
  providerAvailability,
  preferences,
  allowSaveDefaults,
  task,
  conversation,
  root,
  repository,
  git,
  blocked = false,
  post,
  title = '',
  references = [],
  onCreate,
}: Props) {
  const [draft, setDraft] = useState<Draft>(conversation?.draft ?? { text: '', attachments: [] });
  const [provider, setProvider] = useState<Provider>(
    conversation?.provider ?? preferences?.provider ?? 'codex',
  );
  const [settings, setSettings] = useState<Settings>(
    conversation?.settings ?? preferences?.settings ?? { model: '', permission: 'default' },
  );
  const unavailable = providerAvailability?.[provider] === false;
  const inspectionOnly = !task && git && !git.worktree;
  const waitingForCheck = !task && !providerAvailability;
  const cannotStart = !inspectionOnly && (unavailable || waitingForCheck);
  const matchesDefaults =
    preferences?.provider === provider &&
    preferences.settings.model === settings.model &&
    preferences.settings.effort === settings.effort &&
    preferences.settings.approvalsReviewer === settings.approvalsReviewer &&
    preferences.settings.permission === settings.permission;

  const reviewerHint = root === NO_REPOSITORY ? undefined : reviewDescription(provider, settings);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState<string>();
  const [models, setModels] = useState<ModelOption[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const isActive = conversation?.status === 'waiting' || conversation?.status === 'running';
  const { levels: effortOptions, defaultLabel } = getEffortOptions(models, settings.model);
  const defaultModel = models.find((model) => model.isDefault);
  const inheritedModel = defaultModel?.resolvedModel ?? defaultModel?.id;

  function updateDraft(nextDraft: Draft, nextSettings = settings) {
    setDraft(nextDraft);
    setSettings(nextSettings);
    if (task && conversation) {
      post({
        type: 'save',
        taskId: task.id,
        id: conversation.id,
        draft: nextDraft,
        settings: nextSettings,
      });
    }
  }

  useEffect(() => {
    if (conversation && isActive) setDraft(conversation.draft);
    if (conversation?.status === 'failed' && !draft.text) setDraft(conversation.draft);
  }, [conversation?.status]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        !['restoreDraft', 'attached', 'files', 'models', 'created', 'error'].includes(
          event.data?.type,
        )
      )
        return;
      const parsed = ExtensionMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      if (
        message.type === 'restoreDraft' &&
        message.id === conversation?.id &&
        !draft.text &&
        !draft.attachments.length
      )
        setDraft(message.draft);
      if (message.type === 'created') onCreate?.();
      if (message.type === 'error') setCreating(false);
      if (message.type === 'models' && message.provider === provider && message.root === root)
        setModels(message.models);
      if (message.type === 'attached' && message.root === root)
        updateDraft({ ...draft, attachments: [...draft.attachments, message.attachment] });
      if (message.type === 'files' && message.root === root && message.query === query)
        setPaths(message.paths);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [provider, root, query, draft, task, conversation, settings]);

  useEffect(() => {
    setModels([]);
    if (root && !blocked && !cannotStart) post({ type: 'models', root, provider });
  }, [root, provider, blocked, cannotStart]);

  function searchFiles(queryValue?: string) {
    if (blocked || !root || root === NO_REPOSITORY) queryValue = undefined;
    setQuery(queryValue);
    setPaths([]);
    if (queryValue !== undefined) post({ type: 'files', root, query: queryValue });
  }

  function send() {
    if (creating || isActive || blocked || cannotStart || !draft.text.trim()) return;
    const payload = { draft, settings, provider };
    if (!task) {
      setCreating(true);
      post({ type: 'create', title, references, root: repository ?? root, git, ...payload });
    } else if (!conversation) post({ type: 'add', taskId: task.id, ...payload });
    else {
      post({ type: 'send', taskId: task.id, id: conversation.id, draft, settings });
      setDraft({ text: '', attachments: [] });
    }
    searchFiles();
  }
  return (
    <div class="form">
      {root === NO_REPOSITORY && (
        <small>
          This task uses its own folder. Attach files or selections to share their contents.
        </small>
      )}
      {!conversation && (
        <label>
          Agent
          <select
            value={provider}
            onChange={(event) => {
              const nextProvider = event.currentTarget.value as Provider;
              setProvider(nextProvider);
              setSettings(
                preferences?.provider === nextProvider
                  ? preferences.settings
                  : { model: '', permission: 'default' },
              );
            }}
          >
            <option value="claude">Claude Code</option>
            <option value="codex">Codex</option>
          </select>
        </label>
      )}
      {waitingForCheck && <small role="status">Checking provider availability…</small>}
      {unavailable && !inspectionOnly && (
        <div role="status">
          The selected CLI is unavailable. Choose another agent or check its executable path.{' '}
          <button onClick={() => post({ type: 'refreshProviders' })}>Check again</button>
        </div>
      )}
      <div class="row">
        <label>
          Model
          <input
            disabled={isActive}
            list="available-models"
            value={settings.model}
            placeholder={
              inheritedModel && inheritedModel !== 'default'
                ? `${inheritedModel} (default)`
                : 'Default'
            }
            onInput={(event) => {
              const model = event.currentTarget.value;
              const supported = getEffortOptions(models, model).levels;
              const effort = supported.includes(settings.effort ?? '')
                ? settings.effort
                : undefined;
              updateDraft(draft, { ...settings, model, effort });
            }}
          />
          <datalist id="available-models">
            {models.map((model) => (
              <option value={model.id}>
                {model.id}
                {model.isDefault ? ' (default)' : ''}
              </option>
            ))}
          </datalist>
        </label>
        <label>
          Effort
          <select
            aria-label="Effort"
            title={
              effortOptions.length
                ? 'Reasoning effort'
                : 'No effort levels available for this model'
            }
            disabled={isActive || (!effortOptions.length && !settings.effort)}
            value={settings.effort ?? ''}
            onChange={(event) =>
              updateDraft(draft, { ...settings, effort: event.currentTarget.value || undefined })
            }
          >
            <option value="">{defaultLabel}</option>
            {settings.effort && !effortOptions.includes(settings.effort) && (
              <option value={settings.effort} disabled>
                {effortLabel(settings.effort)}
              </option>
            )}
            {effortOptions.map((effort) => (
              <option value={effort}>{effortLabel(effort)}</option>
            ))}
          </select>
        </label>
        <label>
          Permissions
          <select
            disabled={isActive}
            value={permissionSelection(provider, settings)}
            onChange={(event) =>
              updateDraft(draft, selectPermission(settings, event.currentTarget.value))
            }
          >
            <option value="default">
              {provider === 'codex' && root !== NO_REPOSITORY
                ? 'Default (Codex session)'
                : 'Default'}
            </option>
            <option value="read-only">Read only</option>
            <option value="workspace-write">
              {provider === 'claude' ? 'Accept edits' : 'Workspace write · manual review'}
            </option>
            {provider === 'codex' && root !== NO_REPOSITORY && (
              <option value={automaticReview}>Workspace write · automatic review</option>
            )}
          </select>
        </label>
      </div>
      {allowSaveDefaults && (
        <div>
          <button
            disabled={matchesDefaults}
            title="Use this agent, model, effort and permission mode for new conversations in this repository and its worktrees"
            onClick={() =>
              post({ type: 'savePreferences', root: repository ?? root, provider, settings })
            }
          >
            {matchesDefaults ? 'Repository defaults saved' : 'Save as repository defaults'}
          </button>
        </div>
      )}
      {reviewerHint && <small>{reviewerHint}</small>}
      <div class="composer">
        {query !== undefined && (
          <div class="picker">
            <div class="row">
              <strong>Workspace files</strong>
              <button onClick={() => searchFiles()}>Close</button>
            </div>
            {paths.map((path) => (
              <button
                onClick={() => {
                  updateDraft({
                    text: draft.text.replace(/@[^\s@]*$/, ''),
                    attachments: [...draft.attachments, { path }],
                  });
                  searchFiles();
                }}
              >
                {path}
              </button>
            ))}
          </div>
        )}
        {draft.attachments.map((attachment) => (
          <button
            onClick={() =>
              updateDraft({
                ...draft,
                attachments: draft.attachments.filter((candidate) => candidate !== attachment),
              })
            }
          >
            {attachment.path}
            {attachment.line ? ':' + attachment.line : ''} ×
          </button>
        ))}
        <textarea
          rows={conversation ? 2 : 4}
          aria-label="Prompt"
          placeholder={conversation ? 'Send a message…' : 'Describe what you want to do…'}
          value={draft.text}
          onInput={(event) => {
            const text = event.currentTarget.value;
            updateDraft({ ...draft, text });
            if (root !== NO_REPOSITORY) searchFiles(text.match(/(?:^|\s)@([^\s@]*)$/)?.[1]);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') searchFiles();
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.isComposing &&
              query === undefined
            ) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div class="actions">
          <button
            disabled={!root || blocked}
            title="Attach file"
            aria-label="Attach file"
            onClick={() => post({ type: 'attach', selection: false, root })}
          >
            <Icon name="file" /> File
          </button>
          <button
            disabled={!root || blocked}
            title="Attach selection"
            aria-label="Attach selection"
            onClick={() => post({ type: 'attach', selection: true, root })}
          >
            <Icon name="selection" /> Selection
          </button>
          {root !== NO_REPOSITORY && (
            <button
              disabled={!root || blocked}
              title="Find file"
              aria-label="Find file"
              onClick={() => searchFiles('')}
            >
              <Icon name="mention" />
            </button>
          )}
          {isActive && task && conversation ? (
            <button onClick={() => post({ type: 'stop', taskId: task.id, id: conversation.id })}>
              <Icon name="stop" /> Stop
            </button>
          ) : (
            <button
              class="primary"
              disabled={creating || blocked || cannotStart || !draft.text.trim()}
              onClick={send}
            >
              <Icon name="send" />{' '}
              {inspectionOnly ? 'Create for inspection' : getSubmitLabel(conversation)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
