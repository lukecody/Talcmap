// The text amplifiers a unit can carry around its symbol, beyond its name and higher formation:
// what each is called, where it is kept in the unit's `mods`, and how the inspector asks for it.
// The keys are the ones core's renderSymbol passes on to milsymbol (TEXT_AMPLIFIERS).

import type { UnitItem } from '@talcmap/core';

/** One amplifier field of the unit inspector. */
export interface AmplifierField {
  /** Key in the unit's `mods`. */
  key: string;
  /** Label. */
  label: string;
  /** Example shown in the empty field. */
  placeholder: string;
  /** Longest value. */
  maxLength: number;
  /** False for the short set always shown; true for the ones under "More". */
  more: boolean;
  /** Free text, whole degrees, or one of a few values. */
  kind: 'text' | 'degrees' | 'choice';
  /** The values to choose from, for `choice`. */
  options?: readonly { value: string; label: string }[];
  /** Which symbols it suits. Absent means all of them. */
  suits?: 'equipment';
}

/** The amplifier fields, in the order the inspector lists them. */
export const AMPLIFIER_FIELDS: readonly AmplifierField[] = [
  {
    key: 'reinforcedReduced',
    label: 'Reinforced or reduced',
    placeholder: '',
    maxLength: 3,
    more: false,
    kind: 'choice',
    options: [
      { value: '', label: 'Neither' },
      { value: '(+)', label: 'Reinforced (+)' },
      { value: '(-)', label: 'Reduced (−)' },
      { value: '(±)', label: 'Both (±)' },
    ],
  },
  {
    key: 'staffComments',
    label: 'Staff comments',
    placeholder: 'e.g. Recce only',
    maxLength: 20,
    more: false,
    kind: 'text',
  },
  {
    key: 'additionalInformation',
    label: 'Additional information',
    placeholder: 'e.g. Bridging kit',
    maxLength: 20,
    more: false,
    kind: 'text',
  },
  {
    key: 'quantity',
    label: 'Quantity',
    placeholder: 'e.g. 4',
    maxLength: 9,
    more: true,
    kind: 'text',
    suits: 'equipment',
  },
  { key: 'type', label: 'Type', placeholder: 'e.g. CR2', maxLength: 24, more: true, kind: 'text' },
  {
    key: 'dtg',
    label: 'Date-time group',
    placeholder: 'e.g. 301400ZSEP26',
    maxLength: 16,
    more: true,
    kind: 'text',
  },
  {
    key: 'altitudeDepth',
    label: 'Altitude or depth',
    placeholder: 'e.g. 150 m',
    maxLength: 14,
    more: true,
    kind: 'text',
  },
  {
    key: 'location',
    label: 'Location',
    placeholder: 'e.g. 4530 3370',
    maxLength: 19,
    more: true,
    kind: 'text',
  },
  {
    key: 'speed',
    label: 'Speed',
    placeholder: 'e.g. 40 km/h',
    maxLength: 8,
    more: true,
    kind: 'text',
  },
  {
    key: 'direction',
    label: 'Direction of movement',
    placeholder: 'Degrees, e.g. 045',
    maxLength: 3,
    more: true,
    kind: 'degrees',
  },
  {
    key: 'combatEffectiveness',
    label: 'Combat effectiveness',
    placeholder: 'e.g. 80%',
    maxLength: 8,
    more: true,
    kind: 'text',
  },
];

/** An amplifier's value as the field shows it. */
export function amplifierText(unit: Pick<UnitItem, 'mods'>, key: string): string {
  const value = unit.mods?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

/**
 * The unit's `mods` with one amplifier set, or removed when the text is empty. Direction is kept
 * as a number of degrees from 0 to 359; everything else as trimmed text. Returns undefined when
 * nothing is left, so the unit carries no empty record.
 */
export function withAmplifier(
  unit: Pick<UnitItem, 'mods'>,
  field: Pick<AmplifierField, 'key' | 'kind'>,
  text: string,
): Record<string, unknown> | undefined {
  const mods: Record<string, unknown> = { ...unit.mods };
  const clean = text.trim();
  if (field.kind === 'degrees') {
    const degrees = /^\d{1,3}$/.test(clean) ? Number(clean) : NaN;
    if (Number.isFinite(degrees)) mods[field.key] = ((degrees % 360) + 360) % 360;
    else delete mods[field.key];
  } else if (clean) {
    mods[field.key] = text;
  } else {
    delete mods[field.key];
  }
  return Object.keys(mods).length ? mods : undefined;
}
