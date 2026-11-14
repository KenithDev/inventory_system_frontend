/**
 * Configuración de ESLint (formato "flat", requerido desde ESLint 9).
 *
 * No existía ningún eslint.config.* en el repo, así que `pnpm lint` fallaba
 * siempre con "couldn't find a configuration file" — no es una regla que se
 * violara, es que el comando nunca llegó a ejecutar ninguna regla. Se agrega
 * la configuración estándar del template Vite + React + TypeScript.
 */
import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'dev-dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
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
)
