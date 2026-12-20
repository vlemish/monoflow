import { useMemo } from 'preact/hooks';
import { NO_REPOSITORY } from '../src/domain/session.constants.js';
import { groupTranscriptEntries } from '../src/shared/transcript.js';
import type { Conversation, Entry, Task } from '../src/domain/session.js';
import type { WebviewMessage } from '../src/shared/protocol.js';
import { renderMarkdown } from '../src/presentation/markdown.js';
import { Icon } from './icon.js';
import './transcript.css';

type Post = (message: WebviewMessage) => void;

interface TranscriptProps {
  conversation: Conversation;
  task: Task;
  post: Post;
}

export function TranscriptMessages({ task, conversation, post }: TranscriptProps) {
  const entries = groupTranscriptEntries(conversation.entries);
  const hasRepository = task.root !== NO_REPOSITORY && !!task.git?.worktree;
  function openFile(path: string, line?: number) {
    if (hasRepository) post({ type: 'file', path, line, root: task.git?.worktree ?? '' });
  }

  return (
    <div class="transcript-messages">
      {entries.map((entry, index) => (
        <article key={`${entry.turn}:${index}`} class={`message message-${entry.kind}`}>
          <Message entry={entry} post={post} openFile={openFile} />
          {entry.attachments?.map((file) => (
            <button
              disabled={!hasRepository}
              class="message-file"
              onClick={() => openFile(file.path, file.line)}
            >
              <Icon name="file" /> {file.path}
              {file.line ? `:${file.line}` : ''}
            </button>
          ))}
          {hasRepository &&
            entry.files?.map((path) => (
              <button class="message-file" onClick={() => openFile(path)}>
                <Icon name="file" /> {path}
              </button>
            ))}
        </article>
      ))}
    </div>
  );
}

interface MessageProps {
  entry: Entry;
  post: Post;
  openFile: (path: string) => void;
}

function Message({ entry, post, openFile }: MessageProps) {
  switch (entry.kind) {
    case 'assistant':
      return <AssistantMessage entry={entry} post={post} openFile={openFile} />;
    case 'tool':
      return <Activity entry={entry} />;
    case 'error':
      return (
        <div class="message-text">
          <Icon name="alert" /> {entry.text}
        </div>
      );
    default:
      return <div class="message-text">{entry.text}</div>;
  }
}

async function copyCode(button: HTMLButtonElement, code: string) {
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }

  window.setTimeout(() => (button.textContent = 'Copy'), 1500);
}

function AssistantMessage({ entry, post, openFile }: MessageProps) {
  const markup = useMemo(() => ({ __html: renderMarkdown(entry.text) }), [entry.text]);

  function handleMarkdownClick(event: MouseEvent) {
    const copyButton = (event.target as Element).closest<HTMLButtonElement>('[data-copy-code]');
    if (copyButton) {
      const code = copyButton.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
      void copyCode(copyButton, code);
      return;
    }

    const anchor = (event.target as Element).closest('a');
    if (!anchor) return;

    event.preventDefault();
    const href = anchor.getAttribute('href') ?? '';
    if (/^https?:\/\//i.test(href)) {
      post({ type: 'link', url: href });
      return;
    }

    openFile(decodeURI(href));
  }

  return (
    <>
      <div class="markdown" onClick={handleMarkdownClick} dangerouslySetInnerHTML={markup} />
      <button
        class="copy-message"
        aria-label="Copy message"
        title="Copy message"
        onClick={() => navigator.clipboard.writeText(entry.text)}
      >
        <Icon name="copy" />
      </button>
    </>
  );
}

function activitySummary(title = 'Tool activity') {
  return title
    .replace(/^Finished /, 'Ran ')
    .replace(/^Started /, 'Running ')
    .replace(/^(Running |Ran )?(?:\/[^ ]+\/)?(?:bash|zsh|sh) -lc (['"])(.+)\2$/s, '$1$3');
}

function activityOutput(text: string) {
  try {
    const item = JSON.parse(text);
    if (typeof item?.aggregatedOutput === 'string' && item.aggregatedOutput.trim()) {
      return item.aggregatedOutput;
    }
  } catch {
    // Some tools already emit plain text.
  }

  return text;
}

function Activity({ entry }: { entry: Entry }) {
  const title = activitySummary(entry.title);
  const output = useMemo(() => activityOutput(entry.text), [entry.text]);

  return (
    <details class="message-activity">
      <summary title={entry.title}>
        <Icon name="terminal" />
        <span class="activity-label">{title}</span>
      </summary>
      <pre>{output}</pre>
      <button class="link" onClick={() => navigator.clipboard.writeText(output)}>
        <Icon name="copy" /> Copy output
      </button>
    </details>
  );
}
