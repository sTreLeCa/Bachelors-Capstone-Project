// @ts-check
const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const prettierPlugin = require('eslint-plugin-prettier');
const prettierConfig = require('eslint-config-prettier');

const [base, eslintRecommended, tsRecommended] = tsPlugin.configs['flat/recommended'];

const TS_FILES = ['**/*.ts', '**/*.tsx'];

module.exports = [
  { ignores: ['node_modules/**', '.next/**', '**/.next/**', 'dist/**', 'coverage/**'] },
  { ...base, files: TS_FILES },
  eslintRecommended, // already scoped to TS files internally
  { ...tsRecommended, files: TS_FILES },
  {
    files: TS_FILES,
    plugins: { prettier: prettierPlugin },
    languageOptions: { parser: tsParser },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'prettier/prettier': 'error',
    },
  },
  prettierConfig,
];
