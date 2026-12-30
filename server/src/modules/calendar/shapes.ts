import { z } from 'zod';
import { Day, Id, line, Time, Timezone, words } from '../../core/shapes.ts';
import { EVENT_KINDS, REPEATS } from '../../db/schema/index.ts';

/** A moment, or a day for something all day. Between 1900 and 2100, so that a slip of the finger is noticed. */
const Start = z
  .union([Time, Day])
  .refine((start) => /^(19|20)/.test(typeof start === 'string' ? start : start.toISOString()));

export const EventView = z.object({
  id: Id,
  title: z.string(),
  kind: z.enum(EVENT_KINDS),
  allDay: z.boolean(),
  startsAt: Start,
  endsAt: Start.nullable(),
  timezone: z.string(),
  place: z.string().nullable(),
  notes: z.string().nullable(),
  memberIds: z.array(Id),
  remindMin: z.array(z.number().int()),
  tellClose: z.boolean(),
  repeat: z.object({ every: z.enum(REPEATS), until: Day.nullable() }),
  createdBy: Id.nullable(),
  /** The start this occurrence originally had, and null for the event as a whole. */
  occurrence: Start.nullable(),
});
export type EventView = z.output<typeof EventView>;

const FOUR_WEEKS = 40_320;

const fields = z.object({
  title: line(120),
  kind: z.enum(EVENT_KINDS),
  allDay: z.boolean(),
  startsAt: Start,
  endsAt: Start.nullable(),
  timezone: Timezone,
  place: line(200).nullable(),
  notes: words(2000).nullable(),
  memberIds: z.array(Id).max(50),
  remindMin: z.array(z.number().int().min(0).max(FOUR_WEEKS)).max(5),
  tellClose: z.boolean(),
  repeat: z.object({ every: z.enum(REPEATS), until: Day.nullish() }),
});

export const NewEvent = fields
  .partial()
  .required({ title: true, startsAt: true })
  .extend({ id: Id.optional() });
export type NewEvent = z.output<typeof NewEvent>;

/** `id` belongs to the request, so that it can be repeated. With `following` the new event gets it. */
export const EventEdit = fields.partial().extend({ id: Id.optional() });
export type EventEdit = z.output<typeof EventEdit>;

export const Period = z.object({ from: Day, to: Day });

/** Which occurrences are meant. `occurrence` is the start the one the person looks at originally had. */
export const Which = z.object({
  scope: z.enum(['one', 'following', 'all']).default('all'),
  occurrence: Start.optional(),
});
export type Which = z.output<typeof Which>;

export const Looking = z.object({ occurrence: z.union([Start, z.literal('next')]).optional() });
