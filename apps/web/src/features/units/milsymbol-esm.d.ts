// milsymbol's own source modules, reached through the `milsymbol-esm/*` aliases in vite.config.ts:
// the drawing engine and the two families of icon sets, each on its own.

declare module 'milsymbol-esm/engine' {
  import type milsymbol from 'milsymbol';

  /** The drawing engine with no icon sets added. */
  export const ms: typeof milsymbol;
}

declare module 'milsymbol-esm/number-sets' {
  import type milsymbol from 'milsymbol';

  type IconSet = Parameters<typeof milsymbol.addIcons>[0];
  /** Number-code icon sets: APP-6D. */
  export const app6d: IconSet;
  /** Number-code icon sets: MIL-STD-2525D. */
  export const std2525d: IconSet;
  /** Number-code icon sets: MIL-STD-2525E. */
  export const std2525e: IconSet;
}

declare module 'milsymbol-esm/letter-sets' {
  import type milsymbol from 'milsymbol';

  type IconSet = Parameters<typeof milsymbol.addIcons>[0];
  /** Letter-code icon sets: APP-6B. */
  export const app6b: IconSet;
  /** Letter-code icon sets: MIL-STD-2525B. */
  export const std2525b: IconSet;
  /** Letter-code icon sets: MIL-STD-2525C. */
  export const std2525c: IconSet;
}
