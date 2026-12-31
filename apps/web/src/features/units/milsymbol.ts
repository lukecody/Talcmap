// The milsymbol the editor starts with: the drawing engine and the number-code icon sets of
// APP-6D, MIL-STD-2525D and 2525E, which is everything Talcmap itself writes. The letter-code
// sets (APP-6B, 2525B and C) are a quarter of the library and only old boards need them, so
// they load on demand: see milsymbol-letters.ts. vite.config.ts points `milsymbol` here.

import { ms } from 'milsymbol-esm/engine';
import { app6d, std2525d, std2525e } from 'milsymbol-esm/number-sets';

ms.addIcons(app6d);
ms.addIcons(std2525d);
ms.addIcons(std2525e);

export { ms as default };
