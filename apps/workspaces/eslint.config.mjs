import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

const config = [
  ...nextCoreWebVitals,
  {
    ignores: ['.next/**', 'out/**', 'build/**', 'next-env.d.ts'],
  },
  {
    // Apps currently run on React 18 without React Compiler (babel-plugin-react-compiler).
    // Keep core rules-of-hooks, exhaustive-deps, Next.js, and jsx-a11y rules enforced while
    // disabling the React Compiler-only rules added in eslint-plugin-react-hooks v7.
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/static-components': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/use-memo': 'off',
    },
  },
];

export default config;
