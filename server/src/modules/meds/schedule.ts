import { addDays, daysBetween, momentOf, weekday } from '../../core/time.ts';
import type { DoseState, MedDays } from '../../db/schema/index.ts';

/**
 * When a medicine is taken. Nothing here knows a database or the time of now.
 *
 * Days and times are those of the clock on the person's wall, wherever that wall is. A dose *is* its day and its time:
 * this pair exists once, so no journey and no change of the clocks can double it.
 */

export interface Plan {
  /** `HH:mm`, in order, each once. */
  times: string[];
  days: MedDays;
  /** The first and the last day, both included. */
  startDate: string;
  endDate: string | null;
}

/** A place in the plan, or what the person's clock shows now. */
export interface Slot {
  day: string;
  time: string;
}
export interface PlannedDose extends Slot {
  dueAt: Date;
}

export function isDoseDay({ days, startDate, endDate }: Plan, day: string): boolean {
  if (day < startDate || (endDate !== null && day > endDate)) return false;
  switch (days.kind) {
    case 'daily':
      return true;
    case 'weekdays':
      return days.list.includes(weekday(day));
    case 'every': {
      const passed = daysBetween(days.from, day);
      return passed >= 0 && passed % days.n === 0;
    }
  }
}

/** All doses between two days, both included, in the order they are due. */
export function dosesBetween(plan: Plan, from: string, to: string, timezone: string): PlannedDose[] {
  const doses: PlannedDose[] = [];
  for (let day = from > plan.startDate ? from : plan.startDate; day <= to; day = addDays(day, 1)) {
    if (!isDoseDay(plan, day)) continue;
    for (const time of plan.times) doses.push({ day, time, dueAt: momentOf(day, time, timezone) });
  }
  doses.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  // In the night when the clocks go forward two times can become the same moment. Two at once would be one too many.
  return doses.filter((dose, i) => dose.dueAt.getTime() !== doses[i + 1]?.dueAt.getTime());
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * Which old time became which new one when somebody changed the times of a medicine: always the nearest, each only
 * once. Without this, moving 09:00 to 13:00 at noon would ask a second time for what was taken in the morning.
 */
export function movedTimes(before: string[], after: string[]): Map<string, string> {
  const gone = before.filter((time) => !after.includes(time));
  const added = after.filter((time) => !before.includes(time));
  const pairs = gone.flatMap((from) =>
    added.map((to) => ({ from, to, apart: Math.abs(minutes(from) - minutes(to)) })),
  );
  pairs.sort((a, b) => a.apart - b.apart);
  const moved = new Map<string, string>();
  const taken = new Set<string>();
  for (const { from, to } of pairs) {
    if (moved.has(from) || taken.has(to)) continue;
    moved.set(from, to);
    taken.add(to);
  }
  return moved;
}

const slotOf = ({ day, time }: Slot) => `${day} ${time}`;

/**
 * What a change of the plan does to the doses that are written already. It touches only the future:
 * - What is answered stays, and nothing is added for a time that has passed.
 * - A dose whose time moved keeps its identity, so that a button on a phone without internet still finds it.
 * - When the new time is over for today, today's dose stays where it was.
 */
export function replan<D extends Slot & { state: DoseState }>(
  before: Plan,
  after: Plan,
  written: D[],
  range: { from: string; to: string; timezone: string; now: Date },
): { moved: { dose: D; to: PlannedDose }[]; dropped: D[]; added: PlannedDose[] } {
  const wanted = new Map(
    dosesBetween(after, range.from, range.to, range.timezone).map((dose) => [slotOf(dose), dose]),
  );
  const times = movedTimes(before.times, after.times);
  const occupied = new Set(written.map(slotOf));
  const covered = new Set<string>();
  const moved: { dose: D; to: PlannedDose }[] = [];
  const dropped: D[] = [];
  for (const dose of written) {
    const own = slotOf(dose);
    const goal = wanted.get(slotOf({ day: dose.day, time: times.get(dose.time) ?? dose.time }));
    covered.add(own);
    // Whoever did not take it is asked again at the new time.
    if (goal && dose.state !== 'missed') covered.add(slotOf(goal));
    if (dose.state !== 'open' || wanted.has(own)) continue;
    if (!goal) dropped.push(dose);
    else if (goal.dueAt > range.now && !occupied.has(slotOf(goal))) moved.push({ dose, to: goal });
  }
  const added = [...wanted.values()].filter((dose) => dose.dueAt > range.now && !covered.has(slotOf(dose)));
  return { moved, dropped, added };
}

/** What came before the doses that are still to come. */
export interface Earlier {
  /** The place in the plan of the dose before them. */
  slot: Slot;
  /** When the medicine was taken last, as far as anybody can know. */
  takenAt: Date | null;
}

/**
 * The doses of one medicine that were still to come when the person's clock changed with a journey. Every dose moves
 * to its time on the new clock. One that this jumps over is not lost, it is due now. If it jumps over several, only
 * the last is due and the others fall away: the day really was shorter, and nobody should take two at once.
 *
 * Nor two within a short time: nine o'clock at home may come two hours after the evening dose on the plane. A dose
 * that would come sooner than half its usual distance after the one before it, or before the next one, falls away.
 */
export function afterJourney<D extends Slot>(
  coming: D[],
  before: Earlier | null,
  timezone: string,
  now: Date,
): { moved: { dose: D; dueAt: Date }[]; dropped: { dose: D; dueAt: Date }[] } {
  const moment = ({ day, time }: Slot) => momentOf(day, time, timezone).getTime();
  const all = coming
    .map((dose) => ({ dose, planned: moment(dose) }))
    .sort((a, b) => a.planned - b.planned)
    .map((one, i, sorted) => {
      const previous = sorted[i - 1]?.planned ?? (before && moment(before.slot));
      return {
        ...one,
        at: Math.max(one.planned, now.getTime()),
        // Half of what usually lies between this one and the one before it.
        half: previous === null ? 0 : (one.planned - previous) / 2,
      };
    });
  const jumped = all.filter(({ planned }) => planned <= now.getTime());
  const ahead = all.slice(jumped.length);
  const next = ahead[0];
  const last = jumped.at(-1);
  const isTooLate = last !== undefined && next !== undefined && next.at - last.at < next.half;
  const kept = last && !isTooLate ? [last, ...ahead] : ahead;
  const takenAt = before?.takenAt?.getTime() ?? null;
  while (takenAt !== null && kept[0] && kept[0].at - takenAt < kept[0].half) kept.shift();
  return {
    moved: kept.map(({ dose, at }) => ({ dose, dueAt: new Date(at) })),
    dropped: all
      .filter((one) => !kept.includes(one))
      .map(({ dose, planned }) => ({ dose, dueAt: new Date(planned) })),
  };
}

const LOOK_AHEAD = 366;
/** Halves and thirds of a tablet do not add up exactly. */
const CRUMB = 1e-6;

/**
 * For how many whole days the box is enough, counted from now to the first dose that would find it empty. Null when it
 * lasts until the end of the plan, or for more than a year.
 */
export function daysCovered(plan: Plan, stock: { left: number; perDose: number }, now: Slot): number | null {
  let left = stock.left + CRUMB;
  for (let ahead = 0; ahead <= LOOK_AHEAD; ahead += 1) {
    const day = addDays(now.day, ahead);
    if (plan.endDate !== null && day > plan.endDate) return null;
    if (!isDoseDay(plan, day)) continue;
    for (const time of plan.times) {
      if (ahead === 0 && time <= now.time) continue;
      left -= stock.perDose;
      if (left < 0) return time < now.time ? ahead - 1 : ahead;
    }
  }
  return null;
}
