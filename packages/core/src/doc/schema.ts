// zod schemas for the version 2 board. Every object is "loose": fields the schema does not name
// are passed through untouched, which is what keeps boards from newer versions intact.

import { z } from 'zod';
import type { Board, Item } from './types.js';
import { BOARD_VERSION, isKnownKind } from './types.js';

const id = z.string().min(1);
const text = z.string().default('');

/** A `[lon, lat]` pair in degrees. */
export const LonLatSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

const trainingAreaBasemap = z.looseObject({ kind: z.literal('training-area') });
const worldBasemap = z.looseObject({ kind: z.literal('world'), style: z.string().optional() });
const imageBasemap = z.looseObject({
  kind: z.literal('image'),
  src: z.string(),
  corners: z.tuple([LonLatSchema, LonLatSchema, LonLatSchema, LonLatSchema]),
  name: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
});
const unknownBasemap = z.looseObject({ kind: z.string().min(1) });

/** Which map the plan is drawn over. Unknown kinds pass through. */
export const BasemapSchema = z.unknown().transform((raw, ctx) => {
  const kind = isRecord(raw) ? raw['kind'] : undefined;
  const schema =
    kind === 'training-area'
      ? trainingAreaBasemap
      : kind === 'world'
        ? worldBasemap
        : kind === 'image'
          ? imageBasemap
          : unknownBasemap;
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  return forward(result.error, raw, ctx);
});

/** A saved map view. */
export const BoardViewSchema = z.looseObject({
  centre: LonLatSchema,
  zoom: z.number(),
  bearing: z.number().optional(),
});

/** A banner such as "EXERCISE". */
export const MarkingSchema = z.looseObject({ text: z.string(), colour: z.string().optional() });

/** A talc (layer). */
export const TalcSchema = z.looseObject({
  id,
  name: z.string().default('Talc'),
  on: z.boolean().default(true),
  locked: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
});

/** A phase. */
export const PhaseSchema = z.looseObject({
  id,
  name: z.string().default('Phase'),
  note: text,
  offsetMin: z.number().optional(),
});

const span = { from: z.string().optional(), until: z.string().optional() };

/** A unit symbol. */
export const UnitItemSchema = z.looseObject({
  id,
  kind: z.literal('unit'),
  talc: z.string(),
  sidc: z.string().min(1),
  designation: text,
  higher: text,
  note: text,
  mods: z.record(z.string(), z.unknown()).optional(),
  orbat: z.string().optional(),
  pos: z.record(z.string(), LonLatSchema.nullable()),
});

/** Drawing overrides for a graphic. */
export const GraphicStyleSchema = z.looseObject({
  colour: z.string().optional(),
  width: z.number().optional(),
  dash: z.array(z.number()).optional(),
  fill: z.string().optional(),
});

/** A control measure or other tactical graphic. */
export const GraphicItemSchema = z.looseObject({
  id,
  kind: z.literal('graphic'),
  talc: z.string(),
  type: z.string().min(1),
  name: text,
  pts: z.array(LonLatSchema),
  ...span,
  style: GraphicStyleSchema.optional(),
  props: z.record(z.string(), z.unknown()).optional(),
});

/** A freehand chinagraph stroke. */
export const InkItemSchema = z.looseObject({
  id,
  kind: z.literal('ink'),
  talc: z.string(),
  pts: z.array(LonLatSchema),
  pressure: z.array(z.number()).optional(),
  colour: z.string().optional(),
  width: z.number().optional(),
  ...span,
});

/** A text label. */
export const LabelItemSchema = z.looseObject({
  id,
  kind: z.literal('label'),
  talc: z.string(),
  text: z.string(),
  at: LonLatSchema,
  size: z.number().optional(),
  colour: z.string().optional(),
  rot: z.number().optional(),
  ...span,
});

/** An item of a kind this version does not know. Only `id` and `kind` are required. */
export const UnknownItemSchema = z.looseObject({ id, kind: z.string().min(1) });

const KNOWN_ITEM_SCHEMAS = {
  unit: UnitItemSchema,
  graphic: GraphicItemSchema,
  ink: InkItemSchema,
  label: LabelItemSchema,
} as const;

/**
 * Any item. A known `kind` is checked against its own schema; any other kind falls through to
 * {@link UnknownItemSchema} and is kept as it is.
 */
export const ItemSchema = z.unknown().transform((raw, ctx): Item => {
  const kind = isRecord(raw) ? raw['kind'] : undefined;
  const schema =
    typeof kind === 'string' && isKnownKind(kind) ? KNOWN_ITEM_SCHEMAS[kind] : UnknownItemSchema;
  const result = schema.safeParse(raw);
  if (result.success) return result.data as Item;
  return forward(result.error, raw, ctx);
});

/** A whole version 2 board. */
export const BoardSchema = z.looseObject({
  v: z.literal(BOARD_VERSION),
  id,
  title: z.string().default('Untitled board'),
  sub: text,
  created: z.string(),
  modified: z.string(),
  basemap: BasemapSchema,
  view: BoardViewSchema.optional(),
  marking: MarkingSchema.optional(),
  talcs: z.array(TalcSchema).min(1),
  active: z.string().default(''),
  phases: z.array(PhaseSchema).min(1),
  hHour: z.string().optional(),
  items: z.array(ItemSchema),
  orbat: z.unknown().optional(),
  sync: z.unknown().optional(),
  ext: z.record(z.string(), z.unknown()).optional(),
});

// Compile-time check that the schema and the hand-written types agree: what the schema produces
// must be usable as a Board. If this line stops compiling, one of the two has drifted.
type SchemaBoard = z.output<typeof BoardSchema>;
const _schemaMatchesTypes: (b: SchemaBoard) => Board = (b) => b;
void _schemaMatchesTypes;

/** Re-reports the issues of a nested parse on the outer context, keeping their paths and wording. */
function forward(error: z.ZodError, input: unknown, ctx: z.RefinementCtx): never {
  for (const issue of error.issues) {
    ctx.issues.push({ code: 'custom', message: issue.message, path: issue.path, input });
  }
  return z.NEVER;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
