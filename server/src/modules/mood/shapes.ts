import { z } from 'zod';
import { Day, Id, Time, TimeOfDay, words } from '../../core/shapes.ts';

const Level = z.number().int().min(1).max(5);

export const Mood = z.object({ memberId: Id, day: Day, level: Level, note: z.string().nullable(), at: Time });
export type Mood = z.output<typeof Mood>;

export const NewMood = z.object({ day: Day, level: Level, note: words(300).nullish() });
export type NewMood = z.output<typeof NewMood>;

export const Period = z.object({ from: Day, to: Day });

/** The daily question, off until somebody wants it. */
export const Reminder = z.object({ enabled: z.boolean(), at: TimeOfDay });
export type Reminder = z.output<typeof Reminder>;
