import { z } from 'zod';
import { Day, line, words } from '../../core/shapes.ts';
import { BLOOD_TYPES } from '../../db/schema/index.ts';

/** Each thing once, whatever its capitals. The first spelling stays. */
export const eachOnce = (things: string[]): string[] => {
  const plain = things.map((thing) => thing.toLocaleLowerCase('tr'));
  return things.filter((_, i) => plain.indexOf(plain[i] ?? '') === i);
};
const Things = z.array(line(120)).max(30).overwrite(eachOnce);

const Switches = {
  /** Whether the medicines of the plan are on the card. */
  includeMeds: z.boolean(),
  /** Whether it can be read on the locked phone. */
  showOnLockScreen: z.boolean(),
};

export const NewHealthCard = z.object({
  bloodType: z.enum(BLOOD_TYPES).nullable(),
  allergies: Things,
  conditions: Things,
  notes: words(500).nullable(),
  birthDate: Day.nullable(),
  ...Switches,
});
export type NewHealthCard = z.output<typeof NewHealthCard>;

export const HealthCard = z.object({
  bloodType: z.enum(BLOOD_TYPES).nullable(),
  allergies: z.array(z.string()),
  conditions: z.array(z.string()),
  notes: z.string().nullable(),
  birthDate: Day.nullable(),
  ...Switches,
  /** Entered for somebody who has not agreed yet: nobody else sees it. */
  waiting: z.boolean(),
});
export type HealthCard = z.output<typeof HealthCard>;
