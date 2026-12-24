import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/electron/release/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/fe/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ['apps/fe/src/components/ui/**/*.tsx'],
    rules: {
      // shadcn의 공개 variant 함수와 context hook은 원본 API를 유지합니다.
      'react-refresh/only-export-components': [
        'warn',
        {
          allowConstantExport: true,
          allowExportNames: [
            'badgeVariants',
            'buttonGroupVariants',
            'buttonVariants',
            'navigationMenuTriggerStyle',
            'tabsListVariants',
            'toggleVariants',
            'useCarousel',
            'useComboboxAnchor',
            'useSidebar',
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs,ts}', 'apps/be/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/be/**/*.spec.ts', 'apps/be/test/**/*.ts'],
    languageOptions: { globals: globals.jest },
  },
  {
    files: ['apps/electron/**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  prettier,
);
