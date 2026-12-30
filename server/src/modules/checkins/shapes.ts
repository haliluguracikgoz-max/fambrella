import { z } from 'zod';
import { Id, Time, words } from '../../core/shapes.ts';
import { CHECKIN_ENDS, CHECKIN_KINDS, CHECKIN_STATES } from '../../db/schema/index.ts';

const Note = words(300).nullish();

/** One question to one person, as one of the people who may see it sees it. */
export const Checkin = z.object({
  id: Id,
  kind: z.enum(CHECKIN_KINDS),
  /** In the order they asked. Empty when the server asked by itself. */
  fromIds: z.array(Id),
  toId: Id,
  /** The latest words of somebody in `fromIds`, and whose they are. */
  note: z.string().nullable(),
  noteFromId: Id.nullable(),
  askedAt: Time,
  /** Of an inactivity question: the last sign of the person before it. */
  quietSince: Time.nullable(),
  /** When it first appeared on one of their devices. */
  shownAt: Time.nullable(),
  /** False while their main device cannot be reached. */
  reachable: z.boolean(),
  /** 1 asks, 2 asks louder, 3 tells the close contacts, 4 tells the family. */
  step: z.number().int().min(1).max(4),
  /** Whether step 2 rings or rang like an alarm. Otherwise it is an ordinary notification once more. */
  loud: z.boolean(),
  /** When each of the four was taken, or will be if there is no answer. */
  steps: z.array(Time).length(4),
  nextStepAt: Time.nullable(),
  /** Whom step 3 tells first. Empty when the caller may not know: a trip is a matter of those who follow it. */
  firstIds: z.array(Id),
  /** Who heard that nobody answered or that help is needed, in this order. */
  told: z.array(z.object({ memberId: Id, at: Time, reachedAt: Time.nullable() })),
  state: z.enum(CHECKIN_STATES),
  /**
   * `activity`: they used their phone. `arrival`: they got to where they were going. `sos`: the SOS took over.
   * `withdrawn` and `settled` are `cancelled`: whoever asked took it back, or somebody else has talked to the person.
   */
  endedBy: z.enum(CHECKIN_ENDS).nullable(),
  endedAt: Time.nullable(),
  /** The same moment, but only when the person answered. */
  answeredAt: Time.nullable(),
  answerNote: z.string().nullable(),
  /** Who closed it when it is `cancelled`. */
  closedBy: Id.nullable(),
});
export type Checkin = z.output<typeof Checkin>;

export const NewCheckin = z.object({
  /** Of the request: it may ask several people. */
  id: Id.optional(),
  memberIds: z.array(Id).min(1).max(50),
  note: Note,
});
export type NewCheckin = z.output<typeof NewCheckin>;

/** `at`: when it was said, if it had to wait for the internet. */
export const Answer = z.object({ answer: z.enum(['ok', 'help']), note: Note, at: Time.optional() });
export type Answer = z.output<typeof Answer>;

/** "İyiyim" to the whole family. `at`: when it was said, if it had to wait for the internet. */
export const Ok = z.object({ id: Id.optional(), note: Note, at: Time.optional() });

export const Which = z.object({ state: z.enum(['open', 'recent']).default('open') });
