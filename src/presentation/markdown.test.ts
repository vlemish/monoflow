import { expect, it } from 'vitest';
import { renderMarkdown } from './markdown.js';

it('highlights an unfinished streaming fence and keeps one code block when it closes', () => {
  const partial = '~~~typescript\nconst result = 42;';

  const streaming = renderMarkdown(partial);
  const completed = renderMarkdown(partial + '\n~~~\n\nDone.');

  expect(streaming).toContain('hljs-keyword');
  expect(completed.match(/class="code-block"/g)).toHaveLength(1);
  expect(completed).toContain('aria-label="Copy code"');
  expect(completed).toContain('<p>Done.</p>');
});

it('escapes unknown fence languages and HTML without loading external images', () => {
  const text = '~~~<tag>\n<div>example</div>\n~~~\n\n![image](https://example.com/image.png)';

  const html = renderMarkdown(text);

  expect(html).toContain('&lt;tag&gt;');
  expect(html).toContain('&lt;div&gt;example&lt;/div&gt;');
  expect(html).not.toContain('<img');
});

it('preserves nested lists, inline code, quotes and tables', () => {
  const html = renderMarkdown(
    '- Parent\n  - Child\n\n> Use `code`\n\n| Left | Right |\n| --- | --- |\n| a | b |',
  );

  expect(html.match(/<ul>/g)).toHaveLength(2);
  expect(html).toContain('<blockquote>');
  expect(html).toContain('<code>code</code>');
  expect(html).toContain('<table>');
});
