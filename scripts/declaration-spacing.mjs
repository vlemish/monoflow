function requiresBlankLine(previous, current) {
  if (current.type === 'ImportDeclaration') return false;
  if (previous.type === 'VariableDeclaration' && current.type === 'VariableDeclaration')
    return false;
  if (current.type === 'ExpressionStatement' && previous.type === 'ExpressionStatement')
    return false;

  const consecutiveFields =
    previous.type === 'PropertyDefinition' && current.type === 'PropertyDefinition';
  return !consecutiveFields;
}

export const declarationSpacing = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: { missing: 'Separate declarations with a blank line.' },
  },

  create(context) {
    const source = context.sourceCode;

    function checkDeclarations({ body }) {
      for (let index = 1; index < body.length; index++) {
        const previous = body[index - 1];
        const current = body[index];
        if (!requiresBlankLine(previous, current)) continue;

        const between = source.text.slice(previous.range[1], current.range[0]);
        if (/\n[ \t]*\r?\n/.test(between)) continue;

        const firstComment = source
          .getCommentsBefore(current)
          .find((comment) => comment.loc.start.line > previous.loc.end.line);
        const nextDeclaration = firstComment ?? current;
        const lineStart = source.getIndexFromLoc({
          line: nextDeclaration.loc.start.line,
          column: 0,
        });

        context.report({
          node: current,
          messageId: 'missing',
          fix(fixer) {
            if (current.loc.start.line === previous.loc.end.line) {
              return fixer.insertTextBefore(current, '\n\n');
            }

            return fixer.insertTextBeforeRange([lineStart, lineStart], '\n');
          },
        });
      }
    }

    return { Program: checkDeclarations, ClassBody: checkDeclarations };
  },
};
