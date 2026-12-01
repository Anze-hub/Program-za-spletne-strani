import { FlatCompat } from '@eslint/eslintrc';
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
export default [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // DB rows and third-party JSON (AI providers, Overpass, search APIs) are validated with zod where it matters
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  { ignores: ['.next/**', 'node_modules/**', 'scripts/**'] },
];
