import { z } from 'zod';
import { Day, Id, Time, TimeOfDay } from '../../core/shapes.ts';
import { daysBetween } from '../../core/time.ts';

/** 1 is very low, 5 is very good. */
const Level = z.number().int().min(1).max(5);

export const Mood = z.object({ memberId: Id, day: Day, level: Level, note: z.string().nullable(), at: Time });
export type Mood = z.output<typeof Mood>;

export const NewMood = z.object({
  day: Day,
  level: Level,
  /** An empty one is none. */
  note: z.string().trim().max(300).nullish(),
  /** When the face was chosen, if the phone could not send it at once. */
  at: Time.optional(),
});
export type NewMood = z.output<typeof NewMood>;

export const DayParam = z.object({ day: Day });

const MOST_DAYS = 92;
export const Period = z
  .object({ from: Day, to: Day })
  .refine(({ from, to }) => daysBetween(from, to) < MOST_DAYS, 'too many days');
export type Period = z.output<typeof Period>;

/** The daily question, off until somebody wants it. */
export const Reminder = z.object({ enabled: z.boolean(), at: TimeOfDay });
export type Reminder = z.output<typeof Reminder>;
