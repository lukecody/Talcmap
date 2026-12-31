export type {
  Affiliation,
  AffiliationInfo,
  Arm,
  ArmInfo,
  Echelon,
  EchelonInfo,
  UnitDescriptor,
} from './descriptor.js';
export {
  AFFILIATIONS,
  ARMS,
  ECHELONS,
  allSimpleUnits,
  descriptorToSidc,
  echName,
  isAffiliation,
  isArm,
  isEchelon,
  letterSidc,
  sidcToDescriptor,
} from './descriptor.js';
export type { SidcInfo, StandardIdentity, SymbolStatus } from './sidc.js';
export { readSidc } from './sidc.js';
export type { ExplainableUnit, ExplainedPart, UnitExplanation } from './explain.js';
export { explainDescriptor, explainUnit, unitTitle } from './explain.js';
export { parseUnitDescription } from './parse.js';
export type { RenderSymbolOptions, RenderableUnit, RenderedSymbol } from './render.js';
export { TEXT_AMPLIFIERS, isValidSidc, renderSymbol, renderUnitSymbol } from './render.js';
export type {
  AmplifierValue,
  FrameDomain,
  IdentityValue,
  PositionValue,
  SidcFields,
  SidcPartId,
  SidcPartLayout,
  SymbolSetValue,
} from './positions.js';
export {
  AMPLIFIERS,
  CONTEXTS,
  HQ_VALUES,
  IDENTITIES,
  SIDC_LAYOUT,
  STATUSES,
  SYMBOL_SETS,
  VERSIONS,
  amplifierValue,
  contextValue,
  frameShape,
  hqValue,
  identityValue,
  isEditionE,
  isLetterSidc,
  isNumberSidc,
  joinSidc,
  splitSidc,
  statusValue,
  symbolSetValue,
  versionValue,
} from './positions.js';
export type { GlossaryEntry, ModifierGlossaryEntry } from './glossary.js';
export type {
  CommonModifier,
  LetterData,
  SymbolEntity,
  SymbolModifier,
  SymbolSetTable,
  SymbolStandard,
  SymbolTable,
} from './table.js';
export {
  ROW_FLAGS,
  createSymbolTable,
  entityFullName,
  inStandard,
  isDrawn,
  loadSymbolTable,
  rowName,
  symbolTable,
} from './table.js';
export type { ConvertedSidc } from './letters.js';
export { letterToNumberSidc, normaliseLetterSidc, numberToLetterSidc } from './letters.js';
export type {
  ExplainOptions,
  SidcExplanation,
  SidcIssue,
  SidcPartExplanation,
} from './explain-sidc.js';
export { explainSidc, sidcIssues, sidcTitle, sizeName, validateSidc } from './explain-sidc.js';
export type { SidcFlags, SidcOption, SidcSpec, SymbolChoice } from './edit.js';
export {
  BLANK_SIDC,
  makeSidc,
  setSidcAffiliation,
  setSidcFlags,
  setSidcPart,
  setSidcSymbol,
  sidcAffiliation,
  sidcFlags,
  sidcOptions,
  toNumberSidc,
} from './edit.js';
export type { SymbolHit, SymbolSearchOptions } from './search.js';
export { commonSymbols, hitSidc, normaliseSearchText, searchSymbols } from './search.js';
export type { ResolveOptions, ResolvedDescription } from './parse.js';
export { resolveUnitDescription } from './parse.js';
