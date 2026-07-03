import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // `reference/` holds the original vanilla HTML/JS spec; the copied vendor
  // scripts under src/admin are third-party globals (window.Store, etc.) and
  // are linted upstream, not here.
  globalIgnores([
    'dist',
    'reference',
    'src/admin/store.js',
    'src/admin/icons.js',
    'src/admin/topnav-bar.js',
  ]),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
])
