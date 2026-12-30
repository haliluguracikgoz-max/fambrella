import { z } from 'zod';
import { Day, Id, line } from '../../core/shapes.ts';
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
  /** An emptied field is no note. */
  notes: z.string().trim().max(500).nullable(),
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
  /** There is no yes yet, and this is what the caller entered. Nobody else sees it. */
  waiting: z.boolean(),
  /** On one's own card: who entered something that waits for a yes, and what kind of thing. Its content shows after it. */
  asked: z.object({ by: Id, what: z.enum(['medicine', 'card']) }).nullable(),
  /** What the plan says today, whether or not it is on the card. */
  medicines: z.array(z.object({ name: z.string(), dose: z.string() })),
  /**
   * Whom the card tells people to call, the chosen ones first. Without an id it is a close contact, who fills a place
   * nobody was chosen for. Null for whoever may not see the emergency contacts.
   */
  contacts: z
    .array(
      z.object({ id: Id.nullable(), name: z.string(), phone: z.string(), relation: z.string().nullable() }),
    )
    .nullable(),
});
export type HealthCard = z.output<typeof HealthCard>;
