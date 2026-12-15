import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// Globals that only exist in a browser (or are nondeterministic). The
// simulation in src/sim must never touch these: a race must be reproducible
// from (track, build, inputs, seed) alone, and it must run headless in tests.
const BROWSER_OR_NONDETERMINISTIC_GLOBALS = [
  'window',
  'document',
  'navigator',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'performance',
  'Date',
  'HTMLElement',
  'HTMLCanvasElement',
  'CanvasRenderingContext2D',
  'Image',
  'Audio',
  'AudioContext',
  'Worker',
  'console',
];

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', '.claude/**', 'public/**', 'legacy/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.es2022 },
    },
  },
  {
    // Scripts run in Node, not the browser: they may use process and console.
    files: ['scripts/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node, ...globals.es2022 },
    },
  },
  {
    // ---------------------------------------------------------------------
    // The simulation boundary.
    //
    // src/sim is PURE. It may import only from within src/sim. Anything that
    // reaches out to render/, ui/, main.ts, the DOM, timers, Date or
    // Math.random is a lint error, not a review comment.
    //
    // src/arena/meta — the pass, the profile, the catalogue of looks — is
    // inside the same boundary: it reads the simulation's record of a season
    // and nothing else, so that all of it runs under Node in a test.
    // ---------------------------------------------------------------------
    files: ['src/sim/**/*.ts', 'src/arena/sim/**/*.ts', 'src/arena/meta/**/*.ts'],
    languageOptions: {
      // Only ES globals are declared here; browser globals are undefined, so
      // `no-undef` also fires if anything slips past the restricted list.
      globals: { ...globals.es2022 },
    },
    rules: {
      'no-undef': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/render', '**/render/**', '**/render3d', '**/render3d/**', '**/ui', '**/ui/**', '**/app', '**/app/**', '**/main'],
              message:
                'src/sim is pure: it must not import from render/, ui/ or main.ts.',
            },
            {
              group: ['vite', 'vite/*'],
              message: 'src/sim must not depend on the build tool.',
            },
            {
              // Nothing the pass holds — a look, a tier, a title, a contract — may reach a race. meta reads the
              // sim; the sim never reads meta. (meta's own files import each other as ./name, which this leaves alone.)
              group: ['**/meta', '**/meta/**'],
              message: 'The pass is never power: the simulation must not import src/arena/meta.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...BROWSER_OR_NONDETERMINISTIC_GLOBALS.map((name) => ({
          name,
          message: `'${name}' is browser-only or nondeterministic; src/sim is pure. Use rng.ts for randomness and pass time in as ticks.`,
        })),
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded RNG in src/sim/rng.ts instead of Math.random.',
        },
        {
          object: 'globalThis',
          message: 'src/sim must not reach for host globals.',
        },
      ],
    },
  },
);
