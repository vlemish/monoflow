import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';

const markdownRenderer = new MarkdownIt({ html: false, linkify: true });

markdownRenderer.disable('image');

markdownRenderer.renderer.rules.fence = (tokens, index) => {
  const token = tokens[index];
  const language = token.info.trim().split(/\s+/, 1)[0] || 'text';
  const safeLanguage = markdownRenderer.utils.escapeHtml(language);
  const highlighted = highlightCode(token.content, language);

  return [
    '<div class="code-block"><div class="code-header">',
    `<span>${safeLanguage}</span>`,
    '<button class="copy-code" type="button" aria-label="Copy code" data-copy-code>Copy</button>',
    `</div><pre><code>${highlighted}</code></pre></div>`,
  ].join('');
};

function highlightCode(code: string, language: string) {
  if (!hljs.getLanguage(language)) return markdownRenderer.utils.escapeHtml(code);

  return hljs.highlight(code, { language }).value;
}

export function renderMarkdown(text: string): string {
  return markdownRenderer.render(text);
}
