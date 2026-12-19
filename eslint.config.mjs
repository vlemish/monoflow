import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(js.configs.recommended, ...ts.configs.recommended, {
  files: ['test/extension/*.cjs', 'scripts/build.mjs'],
  languageOptions: {
    globals: {
      require: 'readonly',
      __dirname: 'readonly',
      exports: 'readonly',
      console: 'readonly',
      process: 'readonly',
      performance: 'readonly',
      setTimeout: 'readonly',
      clearTimeout: 'readonly',
    },
  },
  rules: { '@typescript-eslint/no-require-imports': 'off' },
});
