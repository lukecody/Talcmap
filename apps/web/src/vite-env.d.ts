/// <reference types="vite/client" />

/** The product version, from the root package.json at build time. */
declare const __APP_VERSION__: string;
/** The public address of the web app, from "homepage" in the root package.json. */
declare const __APP_WEB_URL__: string;

declare module 'virtual:talcmap-viewer' {
  /** The Talc Pack viewer as one classic script. */
  export const js: string;
  /** The Talc Pack viewer's stylesheet, font included. */
  export const css: string;
}
