import { z } from 'zod';
import { Id, pageOf, Time } from '../../core/shapes.ts';

export const Entry = z.object({
  id: Id,
  at: Time,
  /** Null for what is about the person and no family, for example a new sign-in. */
  familyId: Id.nullable(),
  type: z.string(),
  /** The member it is about. */
  subjectId: Id.nullable(),
  /** In the language the person had when it came, like the body. */
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  read: z.boolean(),
});
export type Entry = z.output<typeof Entry>;

export const EntryPage = pageOf(Entry);

/** `at` of the newest one that was on the screen. */
export const ReadUpTo = z.object({ upTo: Time });

const isOn = z.boolean();
export const Prefs = z.object({
  arrivals: isOn,
  battery: isOn,
  moods: isOn,
  chat: isOn,
  calendar: isOn,
  lists: isOn,
  meds: isOn,
  family: isOn,
});

/** Only what changes: this phone may not know yet what the person has switched on another one. */
export const PrefsChange = Prefs.partial();
export type PrefsChange = z.output<typeof PrefsChange>;
