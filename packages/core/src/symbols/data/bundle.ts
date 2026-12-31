// Everything `loadSymbolTable` brings in with one dynamic import, so a bundler makes one chunk.

export { SYMBOL_TABLE_JSON } from './table-data.js';
export { LETTER_TABLE_JSON } from './letter-data.js';
export { GLOSSARY, MODIFIER_GLOSSARY } from '../glossary.js';
