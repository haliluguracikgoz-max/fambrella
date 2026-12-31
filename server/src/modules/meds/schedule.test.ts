import { describe, expect, test } from 'vitest';
import type { DoseState, MedDays } from '../../db/schema/index.ts';
import {
  afterJourney,
  daysCovered,
  dosesBetween,
  isDoseDay,
  movedTimes,
  replan,
  type Plan,
} from './schedule.ts';

const plan = (more: Partial<Plan> = {}): Plan => ({
  times: ['09:00'],
  days: { kind: 'daily' },
  startDate: '2027-01-01',
  endDate: null,
  ...more,
});
/** `03-01 09:00 = 06:00Z`: what the wall clock says and the moment it means. */
const written = (doses: { day: string; time: string; dueAt: Date }[]) =>
  doses.map(({ day, time, dueAt }) => {
    const moment = dueAt.toISOString();
    const otherDay = moment.startsWith(day) ? '' : `${moment.slice(5, 10)} `;
    return `${day.slice(5)} ${time} = ${otherDay}${moment.slice(11, 16)}Z`;
  });

describe('the days of a plan', () => {
  const daysOf = (days: MedDays, more: Partial<Plan> = {}) => {
    const medicine = plan({ days, startDate: '2027-03-01', ...more });
    return Array.from({ length: 14 }, (_, i) => `2027-03-${String(i + 1).padStart(2, '0')}`)
      .filter((day) => isDoseDay(medicine, day))
      .map((day) => Number(day.slice(8)));
  };

  test('every day, chosen weekdays, or every few days', () => {
    // 1 March 2027 is a Monday.
    expect(daysOf({ kind: 'daily' })).toHaveLength(14);
    expect(daysOf({ kind: 'weekdays', list: [1, 7] })).toEqual([1, 7, 8, 14]);
    expect(daysOf({ kind: 'every', n: 3, from: '2027-03-01' })).toEqual([1, 4, 7, 10, 13]);
    expect(daysOf({ kind: 'every', n: 2, from: '2027-03-02' })).toEqual([2, 4, 6, 8, 10, 12, 14]);
  });

  test('from the first day to the last, both included', () => {
    expect(daysOf({ kind: 'daily' }, { startDate: '2027-03-03', endDate: '2027-03-05' })).toEqual([3, 4, 5]);
    expect(daysOf({ kind: 'daily' }, { startDate: '2027-03-03', endDate: '2027-03-03' })).toEqual([3]);
  });

  test('every other day goes on over the end of a month and over summer time', () => {
    const medicine = plan({ days: { kind: 'every', n: 2, from: '2027-03-26' } });
    const doses = dosesBetween(medicine, '2027-03-26', '2027-04-03', 'Europe/Berlin');
    expect(doses.map((dose) => dose.day.slice(5))).toEqual(['03-26', '03-28', '03-30', '04-01', '04-03']);
  });
});

describe('the moment of a dose', () => {
  test('is the time on the clock of the person', () => {
    const medicine = plan({ times: ['09:00', '21:00'] });
    expect(written(dosesBetween(medicine, '2027-03-01', '2027-03-01', 'Europe/Istanbul'))).toEqual([
      '03-01 09:00 = 06:00Z',
      '03-01 21:00 = 18:00Z',
    ]);
    expect(written(dosesBetween(medicine, '2027-03-01', '2027-03-01', 'Pacific/Auckland'))).toEqual([
      '03-01 09:00 = 02-28 20:00Z',
      '03-01 21:00 = 08:00Z',
    ]);
  });

  test('stays at nine o’clock when summer time begins and ends', () => {
    const around = (from: string, to: string) => written(dosesBetween(plan(), from, to, 'Europe/Berlin'));
    expect(around('2027-03-27', '2027-03-29')).toEqual([
      '03-27 09:00 = 08:00Z',
      '03-28 09:00 = 07:00Z',
      '03-29 09:00 = 07:00Z',
    ]);
    expect(around('2027-10-30', '2027-11-01')).toEqual([
      '10-30 09:00 = 07:00Z',
      '10-31 09:00 = 08:00Z',
      '11-01 09:00 = 08:00Z',
    ]);
  });

  test('is not lost in the hour that does not exist, and not doubled in the one that comes twice', () => {
    const atNight = plan({ times: ['02:30'] });
    // At 02:00 it is suddenly 03:00: half an hour after that.
    expect(written(dosesBetween(atNight, '2027-03-28', '2027-03-28', 'Europe/Berlin'))).toEqual([
      '03-28 02:30 = 01:30Z',
    ]);
    // 02:30 comes twice: the first time counts.
    expect(written(dosesBetween(atNight, '2027-10-31', '2027-10-31', 'Europe/Berlin'))).toEqual([
      '10-31 02:30 = 00:30Z',
    ]);
  });

  test('two times that become the same moment are one dose', () => {
    const hourly = plan({ times: ['01:30', '02:30', '03:30'] });
    expect(written(dosesBetween(hourly, '2027-03-28', '2027-03-28', 'Europe/Berlin'))).toEqual([
      '03-28 01:30 = 00:30Z',
      '03-28 03:30 = 01:30Z',
    ]);
  });
});

describe('changed times', () => {
  const moved = (before: string[], after: string[]) => Object.fromEntries(movedTimes(before, after));

  test('find their nearest partner', () => {
    expect(moved(['09:00'], ['13:00'])).toEqual({ '09:00': '13:00' });
    expect(moved(['09:00', '21:00'], ['10:00', '22:00'])).toEqual({ '09:00': '10:00', '21:00': '22:00' });
    expect(moved(['08:00', '14:00', '20:00'], ['09:00', '21:00'])).toEqual({
      '08:00': '09:00',
      '20:00': '21:00',
    });
  });

  test('what stays is not moved, what comes in addition is new', () => {
    expect(moved(['09:00'], ['09:00', '21:00'])).toEqual({});
    expect(moved(['09:00', '21:00'], ['21:00'])).toEqual({});
    expect(moved(['09:00'], ['08:00', '20:00'])).toEqual({ '09:00': '08:00' });
  });
});

describe('a changed plan', () => {
  /** On 1 March at noon in Istanbul, with the doses of three days written. */
  const change = (before: Partial<Plan>, after: Partial<Plan>, states: Record<string, DoseState> = {}) => {
    const range = { from: '2027-02-28', to: '2027-03-02', timezone: 'Europe/Istanbul' };
    const now = new Date('2027-03-01T09:00:00.000Z');
    const doses = dosesBetween(plan(before), range.from, range.to, range.timezone).map((dose) => {
      const usual: DoseState = dose.dueAt < now ? 'taken' : 'open';
      return { ...dose, state: states[`${dose.day.slice(5)} ${dose.time}`] ?? usual };
    });
    const { moved, dropped, added } = replan(plan(before), plan(after), doses, { ...range, now });
    const name = ({ day, time }: { day: string; time: string }) => `${day.slice(5)} ${time}`;
    return {
      moved: moved.map(({ dose, to }) => `${name(dose)} to ${to.time}`),
      dropped: dropped.map(name),
      added: added.map(name),
    };
  };

  test('a new time moves what is still to come', () => {
    expect(change({ times: ['21:00'] }, { times: ['22:00'] })).toEqual({
      moved: ['03-01 21:00 to 22:00', '03-02 21:00 to 22:00'],
      dropped: [],
      added: [],
    });
  });

  test('what was taken this morning is not asked again in the afternoon', () => {
    expect(change({}, { times: ['13:00'] })).toEqual({
      moved: ['03-02 09:00 to 13:00'],
      dropped: [],
      added: [],
    });
    expect(change({}, { times: ['13:00'] }, { '03-01 09:00': 'skipped' }).added).toEqual([]);
  });

  test('what was missed this morning is asked again at the new time', () => {
    expect(change({}, { times: ['13:00'] }, { '03-01 09:00': 'missed' }).added).toEqual(['03-01 13:00']);
  });

  test('what is due and not answered moves with the plan', () => {
    const { moved } = change({ times: ['11:50'] }, { times: ['12:30'] }, { '03-01 11:50': 'open' });
    expect(moved[0]).toBe('03-01 11:50 to 12:30');
  });

  test('when the new time is over for today, today stays as it was', () => {
    expect(change({ times: ['13:00'] }, { times: ['09:00'] })).toEqual({
      moved: ['03-02 13:00 to 09:00'],
      dropped: [],
      added: [],
    });
  });

  test('one more time a day starts with the next one', () => {
    expect(change({}, { times: ['09:00', '21:00'] }).added).toEqual(['03-01 21:00', '03-02 21:00']);
    expect(change({ times: ['21:00'] }, { times: ['09:00', '21:00'] }).added).toEqual(['03-02 09:00']);
  });

  test('one time less drops only what is open', () => {
    expect(change({ times: ['09:00', '21:00'] }, { times: ['09:00'] }).dropped).toEqual([
      '03-01 21:00',
      '03-02 21:00',
    ]);
  });

  test('other days', () => {
    const everyOther: Partial<Plan> = { days: { kind: 'every', n: 2, from: '2027-03-01' } };
    expect(change({ times: ['21:00'] }, { times: ['21:00'], ...everyOther })).toEqual({
      moved: [],
      dropped: ['03-02 21:00'],
      added: [],
    });
    expect(change({ ...everyOther }, {}).added).toEqual(['03-02 09:00']);
    expect(change({}, { endDate: '2027-03-01' }).dropped).toEqual(['03-02 09:00']);
  });

  test('an answered dose leaves its place when the times change twice', () => {
    // At 11:00 from 13:00 to 09:00, and at noon back again: today is still at 13:00, once.
    const range = { from: '2027-02-28', to: '2027-03-02', timezone: 'Europe/Istanbul' };
    const now = new Date('2027-03-01T09:00:00.000Z');
    const written = [
      { day: '2027-03-01', time: '13:00', state: 'open' as const },
      { day: '2027-03-02', time: '09:00', state: 'open' as const },
    ];
    const { moved, dropped, added } = replan(plan(), plan({ times: ['13:00'] }), written, { ...range, now });
    expect(moved.map(({ dose, to }) => [dose.day, to.time])).toEqual([['2027-03-02', '13:00']]);
    expect([dropped, added]).toEqual([[], []]);
  });
});

describe('a journey', () => {
  const slot = (text: string) => ({ day: `2027-${text.slice(0, 5)}`, time: text.slice(6) });
  const moment = (text: string) => new Date(`2027-${text}:00.000Z`);
  /** `last` is the dose before: its place in the plan, and the moment at which it was taken. */
  const journey = (coming: string[], timezone: string, now: string, last?: [string, string]) => {
    const before = last ? { slot: slot(last[0]), takenAt: moment(last[1]) } : null;
    const { moved, dropped } = afterJourney(coming.map(slot), before, timezone, moment(now));
    return {
      moved: written(moved.map(({ dose, dueAt }) => ({ ...dose, dueAt }))),
      dropped: dropped.map(({ dose }) => `${dose.day.slice(5)} ${dose.time}`),
    };
  };

  test('to the west: nine o’clock comes later', () => {
    // From Istanbul to London, at 20:00 in Istanbul.
    expect(journey(['03-01 21:00', '03-02 09:00'], 'Europe/London', '03-01T17:00')).toEqual({
      moved: ['03-01 21:00 = 21:00Z', '03-02 09:00 = 09:00Z'],
      dropped: [],
    });
  });

  test('to the east: what it jumped over is due now', () => {
    // From New York to Istanbul, there it is 10:00.
    expect(journey(['03-02 09:00', '03-02 21:00'], 'Europe/Istanbul', '03-02T07:00')).toEqual({
      moved: ['03-02 09:00 = 07:00Z', '03-02 21:00 = 18:00Z'],
      dropped: [],
    });
  });

  test('far to the east: never two at once', () => {
    // From New York to Tokyo with a dose every six hours, there it is 19:00.
    const coming = ['03-02 06:00', '03-02 12:00', '03-02 18:00', '03-03 00:00'];
    expect(journey(coming, 'Asia/Tokyo', '03-02T10:00')).toEqual({
      moved: ['03-02 18:00 = 10:00Z', '03-03 00:00 = 03-02 15:00Z'],
      dropped: ['03-02 06:00', '03-02 12:00'],
    });
  });

  test('home from Los Angeles: the morning comes two hours after the evening dose on the plane', () => {
    // Taken at 21:00 in Los Angeles, and now it is 10:00 in Istanbul.
    expect(
      journey(['03-02 09:00', '03-02 21:00'], 'Europe/Istanbul', '03-02T07:00', [
        '03-01 21:00',
        '03-02T05:00',
      ]),
    ).toEqual({ moved: ['03-02 21:00 = 18:00Z'], dropped: ['03-02 09:00'] });
    // Not yet nine there, and it would still be too soon.
    expect(
      journey(['03-02 09:00', '03-02 21:00'], 'Europe/Istanbul', '03-02T05:30', [
        '03-01 21:00',
        '03-02T05:00',
      ]),
    ).toEqual({ moved: ['03-02 21:00 = 18:00Z'], dropped: ['03-02 09:00'] });
    // Once a day it is another matter: the last one was fourteen hours ago.
    expect(
      journey(['03-02 09:00', '03-03 09:00'], 'Europe/Istanbul', '03-02T07:00', [
        '03-01 09:00',
        '03-01T17:00',
      ]),
    ).toEqual({ moved: ['03-02 09:00 = 07:00Z', '03-03 09:00 = 06:00Z'], dropped: [] });
  });

  test('half the usual distance is enough, a minute less is not', () => {
    const at = (taken: string) =>
      journey(['03-02 09:00', '03-02 21:00'], 'Europe/Istanbul', '03-02T07:00', ['03-01 21:00', taken])
        .dropped;
    expect(at('03-02T01:00')).toEqual([]);
    expect(at('03-02T01:01')).toEqual(['03-02 09:00']);
  });

  test('what was jumped over is not asked for right before the next one', () => {
    // Nine and eleven at night, and it is 22:30 there.
    expect(journey(['03-02 21:00', '03-02 23:00', '03-03 21:00'], 'Asia/Tokyo', '03-02T13:30')).toEqual({
      moved: ['03-02 23:00 = 14:00Z', '03-03 21:00 = 12:00Z'],
      dropped: ['03-02 21:00'],
    });
  });

  test('over the date line and back leaves every dose where it was', () => {
    const coming = ['03-02 09:00', '03-02 21:00'];
    const there = journey(coming, 'Pacific/Honolulu', '03-01T20:00');
    expect(there).toEqual({ moved: ['03-02 09:00 = 19:00Z', '03-02 21:00 = 03-03 07:00Z'], dropped: [] });
  });
});

describe('how long the box is enough', () => {
  const NOON = { day: '2027-03-01', time: '12:00' };
  const covered = (left: number, more: Partial<Plan> = {}, now = NOON, perDose = 1) =>
    daysCovered(plan(more), { left, perDose }, now);

  test('five tablets, one a day: five days, before and after today’s dose', () => {
    expect(covered(5, {}, { day: '2027-03-01', time: '08:55' })).toBe(5);
    expect(covered(5, {}, { day: '2027-03-01', time: '09:05' })).toBe(5);
    expect(covered(4, {}, { day: '2027-03-01', time: '09:05' })).toBe(4);
  });

  test('several times a day and several tablets at a time', () => {
    const twice = { times: ['09:00', '21:00'] };
    expect(covered(10, twice, { day: '2027-03-01', time: '21:05' })).toBe(5);
    expect(covered(9, twice)).toBe(4);
    expect(covered(30, {}, NOON, 2)).toBe(15);
  });

  test('halves and thirds of a tablet add up', () => {
    expect(covered(5, {}, NOON, 0.5)).toBe(10);
    expect(covered(1, {}, NOON, 1 / 3)).toBe(3);
    expect(covered(0.7, {}, NOON, 0.1)).toBe(7);
  });

  test('empty: nothing is left for the next dose', () => {
    expect(covered(0)).toBe(0);
    expect(covered(0.5)).toBe(0);
    expect(covered(0, { times: ['21:00'] })).toBe(0);
  });

  test('chosen days count as the days they are', () => {
    // On Monday after the dose: the next Monday finds the box empty.
    const mondays: Partial<Plan> = { days: { kind: 'weekdays', list: [1] } };
    expect(covered(0, mondays)).toBe(6);
    expect(covered(1, mondays)).toBe(13);
    expect(covered(0, mondays, { day: '2027-03-07', time: '10:00' })).toBe(0);
    expect(covered(2, { days: { kind: 'every', n: 3, from: '2027-03-01' } })).toBe(8);
  });

  test('to the end of the plan is enough', () => {
    expect(covered(6, { endDate: '2027-03-07' })).toBeNull();
    expect(covered(5, { endDate: '2027-03-07' })).toBe(5);
    expect(covered(0, { endDate: '2027-02-20' })).toBeNull();
  });

  test('more than a year is not counted', () => {
    expect(covered(1000)).toBeNull();
  });
});
