import { defineConfig } from 'vitest/config';

// Workspace packages (including this one, when imported by name) resolve to their TypeScript
// source through the "@talcmap/source" export condition, so tests never need a build first.
// Setting conditions replaces Vite's defaults, so those are listed again after ours.
const source = '@talcmap/source';

export default defineConfig({
  resolve: { conditions: [source, 'module', 'browser', 'development|production'] },
  ssr: { resolve: { conditions: [source, 'module', 'node', 'development|production'] } },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
