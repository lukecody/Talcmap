// Builds the Talc Pack viewer (src/viewer) into one script and one stylesheet, and hands them to
// the app as strings through the virtual module `virtual:talcmap-viewer`. The editor imports that
// module lazily when it exports a Talc Pack, so the viewer never weighs on the first load.
//
// The same plugin serves `vite build`, `vite dev` and vitest: the viewer is built on first use and
// kept until one of its source files changes.

import { fileURLToPath } from 'node:url';
import { build, type Plugin, type Rollup } from 'vite';

/** The id the app imports. */
export const VIEWER_MODULE = 'virtual:talcmap-viewer';
const RESOLVED = '\0' + VIEWER_MODULE;

/** Export conditions: workspace packages resolve to their TypeScript source. */
export const CONDITIONS = ['@talcmap/source', 'module', 'browser', 'development|production'];

/** The built viewer. */
export interface ViewerAssets {
  /** One classic script (an IIFE) with everything the viewer needs. */
  js: string;
  /** One stylesheet, with the font inlined. */
  css: string;
}

/**
 * Rollup warning filter: drops the "annotation cannot be interpreted" notes that come from
 * comments inside dependencies (zod). Everything else, and anything in our own code, still shows.
 */
export function quietThirdParty(
  warning: Rollup.RollupLog,
  warn: (warning: Rollup.RollupLog) => void,
): void {
  if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('node_modules')) return;
  warn(warning);
}

const root = fileURLToPath(new URL('..', import.meta.url));

/** Builds the viewer in memory. Nothing is written to disk. */
export async function buildViewer(): Promise<ViewerAssets> {
  const result = await build({
    configFile: false,
    root,
    logLevel: 'warn',
    publicDir: false,
    resolve: { conditions: CONDITIONS },
    esbuild: { jsx: 'automatic', jsxImportSource: 'preact', legalComments: 'none' },
    build: {
      write: false,
      target: 'es2022',
      minify: 'esbuild',
      cssCodeSplit: false,
      cssMinify: true,
      // Inline the font: a Talc Pack is one file and makes no requests.
      assetsInlineLimit: 100_000_000,
      modulePreload: false,
      reportCompressedSize: false,
      rollupOptions: {
        input: fileURLToPath(new URL('../src/viewer/main.tsx', import.meta.url)),
        onwarn: quietThirdParty,
        output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'viewer.js' },
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rollup.RollupOutput[];
  let js = '';
  let css = '';
  for (const output of outputs) {
    for (const file of output.output) {
      if (file.type === 'chunk') js += file.code;
      else if (file.fileName.endsWith('.css')) css += String(file.source);
    }
  }
  if (!js) throw new Error('The Talc Pack viewer build produced no script.');
  return { js: js.trim(), css: css.trim() };
}

/** Vite plugin providing `virtual:talcmap-viewer`. */
export function talcPackViewer(): Plugin {
  let cache: Promise<ViewerAssets> | null = null;
  return {
    name: 'talcmap-viewer',
    resolveId(source) {
      return source === VIEWER_MODULE ? RESOLVED : undefined;
    },
    async load(id) {
      if (id !== RESOLVED) return undefined;
      cache ??= buildViewer();
      const { js, css } = await cache;
      return `export const js = ${JSON.stringify(js)};\nexport const css = ${JSON.stringify(css)};\n`;
    },
    handleHotUpdate({ file, server }) {
      // Anything under src/ may be part of the viewer; rebuild it the next time it is asked for.
      if (!file.includes('/src/')) return;
      cache = null;
      const mod = server.moduleGraph.getModuleById(RESOLVED);
      if (mod) server.moduleGraph.invalidateModule(mod);
    },
  };
}
