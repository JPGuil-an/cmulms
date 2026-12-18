import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'playwright-report', 'test-results'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // The exam must never record or upload camera frames (SPEC Part B, Phase 5). The test
    // src/features/exam/noRecording.test.ts checks the same rule against the source text.
    files: ['src/features/exam/**/*.{ts,tsx}'],
    ignores: ['src/features/exam/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error',
        { name: 'MediaRecorder', message: 'Recording is not allowed in the exam.' },
        { name: 'ImageCapture', message: 'Capturing camera frames is not allowed in the exam.' },
        { name: 'OffscreenCanvas', message: 'Canvas frame export is not allowed in the exam.' }],
      'no-restricted-properties': ['error',
        { property: 'toBlob', message: 'Canvas export is not allowed in the exam.' },
        { property: 'toDataURL', message: 'Canvas export is not allowed in the exam.' },
        { property: 'captureStream', message: 'Stream capture is not allowed in the exam.' },
        { property: 'getImageData', message: 'Reading camera pixels is not allowed in the exam.' }],
      'no-restricted-syntax': ['error',
        { selector: "NewExpression[callee.name='MediaRecorder']", message: 'Recording is not allowed in the exam.' },
        { selector: "CallExpression[callee.property.name='createElement'][arguments.0.value='canvas']", message: 'No canvas in the exam.' },
        { selector: "JSXOpeningElement[name.name='canvas']", message: 'No canvas in the exam.' }],
    },
  },
);
