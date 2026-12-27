import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  // ممنوع أي console في كود الواجهة: كل كائن بيتطبع (مشتريات، فواتير، عملاء،
  // إيميلات، تليفونات) بيتسرب لأي حد يفتح الـDevTools أو أي لقطة شاشة.
  // المسموح هو src/lib/log.ts بس، وبيطبع اسم العملية ورسالة الخطأ من غير بيانات.
  // سكربتات البناء والخادم بره النطاق ده (بيسجّلوا على السيرفر مش في المتصفح).
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  {
    files: ['src/lib/log.ts'],
    rules: { 'no-console': 'off' },
  }
);
