import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { talcmapPwa } from './build/pwa-plugin.js';
import { CONDITIONS, quietThirdParty, talcPackViewer } from './build/viewer-plugin.js';

// milsymbol's default entry carries every icon set, letter codes included. The editor starts with
// the number-code sets only (features/units/milsymbol.ts) and fetches the letter-code sets when a
// board needs them, so `milsymbol` is pointed at that slimmer entry and `milsymbol-esm/*` at the
// package's own source modules (which its exports map does not offer by name). They are reached
// one by one, not through the package's index.mjs, because that module names both families and
// would drag the letter sets into the start-up chunk.
const milsymbolSrc = join(
  dirname(createRequire(import.meta.url).resolve('milsymbol/package.json')),
  'src',
);
const MILSYMBOL = [
  {
    find: /^milsymbol$/,
    replacement: fileURLToPath(new URL('./src/features/units/milsymbol.ts', import.meta.url)),
  },
  { find: /^milsymbol-esm\/engine$/, replacement: join(milsymbolSrc, 'milsymbol.js') },
  { find: /^milsymbol-esm\/number-sets$/, replacement: join(milsymbolSrc, 'numbersidc.js') },
  { find: /^milsymbol-esm\/letter-sets$/, replacement: join(milsymbolSrc, 'lettersidc.js') },
];
// The product's version and public address live in the root package.json and nowhere else.
const product = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string; homepage?: string };

// Workspace packages resolve to their TypeScript source through the "@talcmap/source" export
// condition (see docs/ARCHITECTURE.md), so nothing needs building first. Setting conditions
// replaces Vite's defaults, so those are listed again after ours.
export default defineConfig({
  resolve: { conditions: CONDITIONS, alias: MILSYMBOL },
  // Relative addresses throughout: the build works from any folder (GitHub Pages serves it under
  // a sub-path), from a custom domain and from the desktop app's own scheme.
  base: './',
  plugins: [talcPackViewer(), talcmapPwa()],
  define: {
    __APP_VERSION__: JSON.stringify(product.version),
    __APP_WEB_URL__: JSON.stringify(product.homepage ?? ''),
  },
  ssr: {
    resolve: { conditions: ['@talcmap/source', 'module', 'node', 'development|production'] },
  },
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact', legalComments: 'none' },
  build: {
    target: 'es2022',
    // MapLibre alone is about 1 MB minified; it is split into its own chunk below.
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      onwarn: quietThirdParty,
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl') || id.includes('node_modules/@maplibre')) {
            return 'maplibre';
          }
          if (id.includes('node_modules/milsymbol')) {
            // The letter-code sets load on demand; everything else is the start-up engine.
            return /\/src\/(lettersidc|iconparts\/2525b)/.test(id) ? undefined : 'milsymbol';
          }
          return undefined;
        },
      },
    },
  },
  server: { port: 5183, strictPort: false },
  preview: { port: 4317, strictPort: true },
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    environment: 'node',
  },
});
