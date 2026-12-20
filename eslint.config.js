import tseslint from 'typescript-eslint';
export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', '.runtime/**', 'artifacts/**', 'coverage/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['apps/**/*.ts', 'packages/**/*.ts', 'infra/containers/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression:matches([callee.name=/^(Number|parseFloat)$/],[callee.property.name="parseFloat"]) > :matches(Identifier[name=/amount|atomic|price|balance|exposure|budget|threshold|spent/i],MemberExpression[property.name=/amount|atomic|price|balance|exposure|budget|threshold|spent/i])',
          message: 'Keep monetary quantities in integer atomic units. Compare with bigint.',
        },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-throw-literal': 'error',
      'no-constant-condition': ['error', { checkLoops: true }],
    },
  },
);
