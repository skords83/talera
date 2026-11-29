import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/public-build/**', '**/test-results/**', '**/playwright-report/**'] },
  ...tseslint.configs.recommended,
);
