import { z } from 'zod';
import { Day, Id, line, Time, TimeOfDay, words } from '../../core/shapes.ts';

/** Every time once, in the order of the day. */
const Times = z
  .array(TimeOfDay)
  .min(1)
  .max(12)
  .overwrite((times) => [...new Set(times)].sort());
const Weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .overwrite((days) => [...new Set(days)].sort((a, b) => a - b));

const Days = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('daily') }),
  z.object({ kind: z.literal('weekdays'), list: Weekdays }),
  z.object({ kind: z.literal('every'), n: z.number().int().min(1).max(366), from: Day }),
]);

const Amount = z.number().min(0).max(100_000);
/** `left` and `perDose` count whatever is in the box: tablets, drops, puffs. */
const StockCount = z.object({
  left: Amount,
  perDose: z.number().min(0.01).max(1000),
  warnDays: z.number().int().min(1).max(60).default(5),
});
const Stock = z.object({ left: z.number(), perDose: z.number(), warnDays: z.number(), box: z.number() });

export const Med = z.object({
  id: Id,
  memberId: Id,
  name: z.string(),
  dose: z.string(),
  times: z.array(TimeOfDay),
  days: Days,
  startDate: Day,
  endDate: Day.nullable(),
  note: z.string().nullable(),
  stock: Stock.nullable(),
  active: z.boolean(),
  /** Entered for somebody who has not agreed yet: nobody else sees it, and nothing reminds of it. */
  waiting: z.boolean(),
});
export type Med = z.output<typeof Med>;

const Plan = {
  name: line(80),
  dose: line(60),
  times: Times,
  days: Days,
  /** Today for a new one. */
  startDate: Day.optional(),
  endDate: Day.nullish(),
  note: words(300).nullish(),
  stock: StockCount.nullish(),
};
export const NewMed = z.object({ id: Id.optional(), memberId: Id, ...Plan });
export type NewMed = z.output<typeof NewMed>;

export const MedChange = z.object({ ...Plan, active: z.boolean() }).partial();
export type MedChange = z.output<typeof MedChange>;

/** With `id` the same refill counts once, however often it arrives. */
export const Refill = z.object({ id: Id.optional(), add: Amount.gt(0) });
export type Refill = z.output<typeof Refill>;

export const MedQuery = z.object({ memberId: Id.optional() });

export const Dose = z.object({
  id: Id,
  medId: Id,
  memberId: Id,
  name: z.string(),
  dose: z.string(),
  note: z.string().nullable(),
  /** On the person's own clock; `dueAt` is the moment. */
  day: Day,
  time: TimeOfDay,
  dueAt: Time,
  state: z.enum(['upcoming', 'due', 'taken', 'late', 'skipped', 'missed']),
  at: Time.nullable(),
  by: Id.nullable(),
});
export type Dose = z.output<typeof Dose>;

/** What became of an answer. `at` and `by` are those of the answer that counts. */
export const AnsweredDose = Dose.extend({
  counted: z.boolean(),
  /** Only when it has not, and `message` says it in the reader's language. */
  reason: z.enum(['alreadyTaken', 'alreadySkipped']).optional(),
  message: z.string().optional(),
});
export type AnsweredDose = z.output<typeof AnsweredDose>;

/**
 * Both days included, on the clock of the person whose doses they are. Without them the last seven days and the next
 * seven, so that the answer a phone has kept still has the right day in it when there is no internet.
 */
export const DoseQuery = MedQuery.extend({ from: Day.optional(), to: Day.optional() });
export type DoseQuery = z.output<typeof DoseQuery>;

/** `due` takes an answer back. */
export const Answer = z.object({ state: z.enum(['taken', 'skipped', 'due']), at: Time });
export type Answer = z.output<typeof Answer>;
