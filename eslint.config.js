// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/*'],   // Edge Functions běží v Deno, ne v aplikaci
  },
  {
    // skripty a konfigurace běží v Node, ne v aplikaci
    files: ['*.js', 'scripts/**/*.{cjs,mjs,mts}'],
    languageOptions: {
      globals: { __dirname: 'readonly', __filename: 'readonly', require: 'readonly', module: 'writable', process: 'readonly', console: 'readonly' },
    },
  },
]);
