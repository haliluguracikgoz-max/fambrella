import { addDays, daysBetween, momentOf, weekday } from '../../core/time.ts';

/**
 * When a medicine is taken. Nothing here knows a database or the time of now.
 *
 * Days and times are those of the clock on the person's wall, wherever that wall is. A dose *is* its day and its time:
 * this pair exists once, so no journey and no change of the clocks can double it.
 */

/** 1 is Monday, 7 is Sunday. `every`: each n-th day, `from` is the first. */
export type Days =
  { kind: 'daily' } | { kind: 'weekdays'; list: number[] } | { kind: 'every'; n: number; from: string };

export interface Plan {
  /** `HH:mm`, in order, each once. */
  times: string[];
  days: Days;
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

/**
 * The doses of one medicine that were still to come when the person's clock changed with a journey. Every dose moves
 * to its time on the new clock. One that this jumps over is not lost, it is due now. If it jumps over several, only
 * the last is due and the others fall away: the day really was shorter, and nobody should take two at once.
 */
export function afterJourney<D extends Slot>(
  coming: D[],
  timezone: string,
  now: Date,
): { moved: { dose: D; dueAt: Date }[]; dropped: D[] } {
  const all = coming
    .map((dose) => ({ dose, dueAt: momentOf(dose.day, dose.time, timezone) }))
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const jumped = all.filter(({ dueAt }) => dueAt <= now);
  const last = jumped.pop();
  return {
    moved: [...(last ? [{ dose: last.dose, dueAt: now }] : []), ...all.filter(({ dueAt }) => dueAt > now)],
    dropped: jumped.map(({ dose }) => dose),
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
