import { plus, type Duration } from '../../core/time.ts';
import type { DoseRow, DoseState } from '../../db/schema/index.ts';

/** Taken later than this counts as late, and without an answer it is missed. */
export const ON_TIME: Duration = '30m';
/** A second tap on the widget must not swallow the dose of the evening. */
const EARLY: Duration = '3h';
/** As long as a phone keeps a button that was pressed without internet, and a day more. */
const OPEN_FOR: Duration = '8d';

export const isTaken = (state: DoseState) => state === 'taken' || state === 'late';

/** A journey has taken it out of the day, see `afterJourney`. Whoever skips a dose does it at a time. */
export const hasFallenAway = ({ state, at }: Pick<Answered, 'state' | 'at'>) =>
  state === 'skipped' && at === null;

interface Answered {
  dueAt: Date;
  state: DoseState;
  /** When it was answered, null while it is not. */
  at: Date | null;
}

/** What an answer makes of a dose. `same`: nothing, we know better already. */
export function afterAnswer(
  dose: Answered,
  answer: { state: 'taken' | 'skipped' | 'due'; at: Date },
  now: Date,
): Omit<Answered, 'dueAt'> | 'same' | 'tooEarly' | 'tooOld' {
  const opensAt = plus(dose.dueAt, `-${EARLY}`);
  if (now < opensAt) return 'tooEarly';
  if (now > plus(dose.dueAt, OPEN_FOR)) return 'tooOld';
  // A time that cannot be true comes from a phone with a wrong clock. Then all we know is that it is now.
  const at = answer.at > now || answer.at < opensAt ? now : answer.at;
  const before = dose.at;
  switch (answer.state) {
    case 'taken':
      // Said twice, by two phones: the first time is the true one. Against another answer the last word counts.
      if (before && (isTaken(dose.state) ? at >= before : at < before)) return 'same';
      return { state: at <= plus(dose.dueAt, ON_TIME) ? 'taken' : 'late', at };
    case 'skipped':
      if (before && (dose.state === 'skipped' || at < before)) return 'same';
      return { state: 'skipped', at };
    case 'due':
      if (!before || at < before) return 'same';
      return { state: 'open', at: null };
  }
}

/** With the answer that some must not hear of yet, see `held`. */
export function heard(dose: DoseRow, now: Date): DoseRow {
  const { held } = dose;
  if (!held) return dose;
  const next = afterAnswer(dose, { state: held.state, at: new Date(held.at) }, now);
  return typeof next === 'string' ? dose : { ...dose, ...next, byId: next.at ? dose.memberId : null };
}
