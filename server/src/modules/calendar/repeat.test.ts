import { describe, expect, test } from 'vitest';
import { addDays, momentOf, weekday } from '../../core/time.ts';
import {
  allDay,
  at,
  firstDay,
  nearest,
  occurrenceOn,
  occurrencesIn,
  regular,
  reschedule,
  spanOf,
  split,
  type Every,
  type Exception,
  type Series,
} from './repeat.ts';

const ISTANBUL = 'Europe/Istanbul';
const BERLIN = 'Europe/Berlin';
const NONE = new Map<string, Exception>();

/** `course('2027-03-02 17:00', '18:00', 'week')`, or a day alone for something all day. */
function course(
  start: string,
  end: string | null,
  every: Every,
  { until = null, timezone = ISTANBUL }: { until?: string | null; timezone?: string } = {},
): Series {
  const [day = '', time] = start.split(' ');
  const moment = (text: string) => {
    const [a = '', b] = text.split(' ');
    return b === undefined ? momentOf(day, a, timezone) : momentOf(a, b, timezone);
  };
  const anchor = time
    ? at(moment(start), end === null ? null : moment(end), timezone)
    : allDay(day, end ?? day, timezone);
  return { anchor, every, since: day, until, timezone };
}

const clock = (moment: Date | null, timezone: string) =>
  moment &&
  new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(
    moment,
  );

/** What somebody in the zone of the series reads in the calendar: `2027-03-02 17:00`, or the day. */
const read = (series: Series, from: string, to: string, exceptions = NONE) =>
  occurrencesIn(series, exceptions, spanOf(from, to, series.timezone)).map(({ when }) =>
    when.allDay ? when.startDay : clock(when.startsAt, series.timezone),
  );

const moved = (series: Series, start: string, end: string | null = null): Exception => ({
  cancelled: false,
  when: course(start, end, 'none', series).anchor,
});
const cancelled: Exception = { cancelled: true, when: null };

describe('days that not every month has', () => {
  test('rent on the 31st is due on the last day of shorter months, and on the 31st again after them', () => {
    const rent = course('2027-01-31', null, 'month');
    expect(read(rent, '2027-01-01', '2027-08-31')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
      '2027-06-30',
      '2027-07-31',
      '2027-08-31',
    ]);
    expect(read(rent, '2028-02-01', '2028-03-31')).toEqual(['2028-02-29', '2028-03-31']);
  });

  test('a birthday on 29 February is on the 28th in other years', () => {
    const birthday = course('2024-02-29', null, 'year');
    expect(read(birthday, '2025-01-01', '2029-12-31')).toEqual([
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
      '2029-02-28',
    ]);
  });

  test('a new year is no hurdle', () => {
    expect(read(course('2026-11-30', null, 'month'), '2026-12-01', '2027-03-01')).toEqual([
      '2026-12-30',
      '2027-01-30',
      '2027-02-28',
    ]);
  });
});

describe('summer time', () => {
  test('a course at five stays at five on the clock', () => {
    const swimming = course('2027-03-24 17:00', '18:30', 'week', { timezone: BERLIN });
    const found = occurrencesIn(swimming, NONE, spanOf('2027-03-24', '2027-03-31', BERLIN));
    expect(found.map(({ when }) => when.startsAt.toISOString())).toEqual([
      '2027-03-24T16:00:00.000Z',
      '2027-03-31T15:00:00.000Z',
    ]);
    expect(clock(found[1]?.when.endsAt ?? null, BERLIN)).toBe('2027-03-31 18:30');
  });

  test('a time that is skipped comes an hour later that night, and is itself again the next', () => {
    const night = course('2027-03-26 02:30', null, 'day', { timezone: BERLIN });
    expect(read(night, '2027-03-27', '2027-03-29')).toEqual([
      '2027-03-27 02:30',
      '2027-03-28 03:30',
      '2027-03-29 02:30',
    ]);
  });

  test('a time that comes twice happens once, the first time', () => {
    const night = course('2027-10-30 02:30', null, 'day', { timezone: BERLIN });
    const [, sunday] = occurrencesIn(night, NONE, spanOf('2027-10-30', '2027-10-31', BERLIN));
    expect(sunday?.when.startsAt.toISOString()).toBe('2027-10-31T00:30:00.000Z');
  });

  test('nothing ends before it starts', () => {
    const night = course('2027-03-26 02:30', '03:00', 'day', { timezone: BERLIN });
    const [when] = occurrencesIn(night, NONE, spanOf('2027-03-28', '2027-03-28', BERLIN)).map((o) => o.when);
    expect(clock(when?.startsAt ?? null, BERLIN)).toBe('2027-03-28 03:30');
    expect(clock(when?.endsAt ?? null, BERLIN)).toBe('2027-03-28 04:00');
  });

  test('a night shift ends at the same time on the clock, one hour shorter', () => {
    const shift = course('2027-03-20 22:00', '2027-03-21 06:00', 'week', { timezone: BERLIN });
    const [when] = occurrencesIn(shift, NONE, spanOf('2027-03-27', '2027-03-27', BERLIN)).map((o) => o.when);
    expect(clock(when?.endsAt ?? null, BERLIN)).toBe('2027-03-28 06:00');
  });
});

describe('what a range of days contains', () => {
  test('the last day is included, for the range and for the series', () => {
    const course5 = course('2027-03-02 17:00', '18:00', 'week', { until: '2027-03-23' });
    expect(read(course5, '2027-03-09', '2027-04-30')).toEqual([
      '2027-03-09 17:00',
      '2027-03-16 17:00',
      '2027-03-23 17:00',
    ]);
    expect(read(course5, '2027-03-01', '2027-03-09')).toEqual(['2027-03-02 17:00', '2027-03-09 17:00']);
  });

  test('what began before and still lasts', () => {
    const holiday = course('2027-07-10', '2027-07-20', 'none');
    expect(read(holiday, '2027-07-20', '2027-07-31')).toEqual(['2027-07-10']);
    expect(read(holiday, '2027-07-21', '2027-07-31')).toEqual([]);
    const party = course('2027-07-10 20:00', '2027-07-11 02:00', 'week');
    expect(read(party, '2027-07-18', '2027-07-18')).toEqual(['2027-07-17 20:00']);
  });

  test('what ends at midnight is not in the next day', () => {
    const cinema = course('2027-07-10 21:00', '2027-07-11 00:00', 'none');
    expect(read(cinema, '2027-07-11', '2027-07-11')).toEqual([]);
  });

  test('a birthday from 1938 is found without counting through the years', () => {
    expect(read(course('1938-05-06', null, 'year'), '2027-05-01', '2027-05-31')).toEqual(['2027-05-06']);
  });

  test('a call from Istanbul late in the evening is on the same afternoon in New York', () => {
    const call = course('2027-03-10 00:30', '01:00', 'week');
    const seen = occurrencesIn(call, NONE, spanOf('2027-03-09', '2027-03-09', 'America/New_York'));
    expect(seen.map(({ when }) => when.startsAt.toISOString())).toEqual(['2027-03-09T21:30:00.000Z']);
  });

  test('the ends of the world are up to two days apart', () => {
    const talk = course('2027-02-27 23:00', null, 'day', { timezone: 'Etc/GMT+12' });
    const seen = occurrencesIn(talk, NONE, spanOf('2027-03-01', '2027-03-01', 'Pacific/Kiritimati'));
    expect(seen.map(({ day }) => day)).toEqual(['2027-02-27']);
  });

  test('an all-day event is on its day everywhere', () => {
    const feast = course('2027-04-23', null, 'year');
    for (const zone of ['America/Los_Angeles', 'Pacific/Auckland']) {
      expect(occurrencesIn(feast, NONE, spanOf('2027-04-23', '2027-04-23', zone))).toHaveLength(1);
      expect(occurrencesIn(feast, NONE, spanOf('2027-04-24', '2027-04-24', zone))).toHaveLength(0);
    }
  });
});

describe('one occurrence that is different', () => {
  const swimming = course('2027-03-02 17:00', '18:00', 'week');

  test('a cancelled one is not there, a moved one is where it was moved to', () => {
    const exceptions = new Map([
      ['2027-03-09', cancelled],
      ['2027-03-16', moved(swimming, '2027-03-18 16:00', '17:00')],
    ]);
    expect(read(swimming, '2027-03-01', '2027-03-31', exceptions)).toEqual([
      '2027-03-02 17:00',
      '2027-03-18 16:00',
      '2027-03-23 17:00',
      '2027-03-30 17:00',
    ]);
    expect(occurrenceOn(swimming, exceptions, '2027-03-09')).toBeNull();
    expect(occurrenceOn(swimming, exceptions, '2027-03-16')?.when.startDay).toBe('2027-03-18');
    expect(regular(swimming, '2027-03-16')?.startDay).toBe('2027-03-16');
  });

  test('one that was moved far away is found there and nowhere else', () => {
    const exceptions = new Map([['2027-03-16', moved(swimming, '2027-06-01 10:00')]]);
    expect(read(swimming, '2027-03-16', '2027-03-16', exceptions)).toEqual([]);
    expect(read(swimming, '2027-06-01', '2027-06-01', exceptions)).toEqual([
      '2027-06-01 10:00',
      '2027-06-01 17:00',
    ]);
  });

  test('a day without the course has no occurrence', () => {
    expect(regular(swimming, '2027-03-03')).toBeNull();
    expect(regular(swimming, '2027-02-23')).toBeNull();
    expect(regular({ ...swimming, until: '2027-03-15' }, '2027-03-16')).toBeNull();
  });
});

describe('the nearest one', () => {
  const now = momentOf('2027-03-10', '12:00', ISTANBUL);
  const near = (series: Series, exceptions = NONE) => nearest(series, exceptions, now)?.when;

  test('is the one going on, otherwise the next', () => {
    expect(near(course('2027-03-03 11:30', '13:00', 'week'))?.startDay).toBe('2027-03-10');
    expect(near(course('2027-03-03 11:00', '12:00', 'week'))?.startDay).toBe('2027-03-17');
    expect(near(course('2027-03-08', '2027-03-12', 'none'))?.startDay).toBe('2027-03-08');
    expect(near(course('2027-05-01 10:00', null, 'month'))?.startDay).toBe('2027-05-01');
  });

  test('skips what was cancelled and knows what was moved', () => {
    const swimming = course('2027-03-03 17:00', '18:00', 'week');
    const exceptions = new Map([['2027-03-10', cancelled]]);
    expect(near(swimming, exceptions)?.startDay).toBe('2027-03-17');
    exceptions.set('2027-03-03', moved(swimming, '2027-03-11 09:00'));
    expect(near(swimming, exceptions)?.startDay).toBe('2027-03-11');
  });

  test('is the last one when everything is over, and none when nothing is left', () => {
    const past = course('2027-02-01 10:00', '11:00', 'week', { until: '2027-02-28' });
    expect(near(past)?.startDay).toBe('2027-02-22');
    expect(near(past, new Map([['2027-02-22', cancelled]]))?.startDay).toBe('2027-02-15');
    const once = course('2027-02-01 10:00', null, 'none');
    expect(near(once)?.startDay).toBe('2027-02-01');
    expect(near(once, new Map([['2027-02-01', cancelled]]))).toBeUndefined();
  });
});

describe('changing the whole series', () => {
  const to = (series: Series, start: string, end: string | null = null) =>
    course(start, end, 'none', series).anchor;

  test('a course moves from Tuesday to Wednesday, with everything that was different', () => {
    const swimming = course('2027-03-02 17:00', '18:00', 'week', { until: '2027-03-31' });
    const { series, rename } = reschedule(swimming, '2027-03-16', to(swimming, '2027-03-17 18:00', '19:00'), {
      ...swimming,
    });
    expect(read(series, '2027-01-01', '2027-12-31')).toEqual([
      '2027-03-03 18:00',
      '2027-03-10 18:00',
      '2027-03-17 18:00',
      '2027-03-24 18:00',
      '2027-03-31 18:00',
    ]);
    expect(rename('2027-03-09')).toBe('2027-03-10');
    expect(rename('2027-03-10')).toBeNull();
  });

  test('a series on the 31st that gets a new time in February still aims at the 31st', () => {
    const rent = course('2027-01-31 10:00', null, 'month');
    const { series, rename } = reschedule(rent, '2027-02-28', to(rent, '2027-02-28 11:00'), rent);
    expect(read(series, '2027-01-01', '2027-04-30')).toEqual([
      '2027-01-31 11:00',
      '2027-02-28 11:00',
      '2027-03-31 11:00',
      '2027-04-30 11:00',
    ]);
    expect(rename('2027-04-30')).toBe('2027-04-30');
  });

  test('a series on the 31st that is moved to the first of the next month', () => {
    const rent = course('2027-01-31', null, 'month');
    const { series, rename } = reschedule(
      rent,
      '2027-03-31',
      allDay('2027-04-01', '2027-04-01', ISTANBUL),
      rent,
    );
    expect(read(series, '2027-01-01', '2027-04-30')).toEqual(['2027-02-01', '2027-03-01', '2027-04-01']);
    expect(rename('2027-02-28')).toBe('2027-03-01');
  });

  test('a new rhythm goes through the day that was looked at', () => {
    const swimming = course('2027-01-05 17:00', '18:00', 'week');
    const { series, rename } = reschedule(swimming, '2027-03-16', to(swimming, '2027-03-16 17:00', '18:00'), {
      ...swimming,
      every: 'month',
    });
    expect(read(series, '2027-01-01', '2027-04-30')).toEqual([
      '2027-01-16 17:00',
      '2027-02-16 17:00',
      '2027-03-16 17:00',
      '2027-04-16 17:00',
    ]);
    expect(rename('2027-02-16')).toBe('2027-02-16');
    expect(rename('2027-02-23')).toBeNull();
  });

  test('a series that stops repeating stays on that day, a single event that starts to begins there', () => {
    const swimming = course('2027-01-05 17:00', '18:00', 'week', { until: '2027-06-30' });
    const once = reschedule(swimming, '2027-03-16', to(swimming, '2027-03-16 17:00', '18:00'), {
      ...swimming,
      every: 'none',
    });
    expect(read(once.series, '2027-01-01', '2027-12-31')).toEqual(['2027-03-16 17:00']);
    const dentist = course('2027-03-02 09:00', null, 'none');
    const weekly = reschedule(dentist, '2027-03-02', to(dentist, '2027-03-11 09:00'), {
      ...dentist,
      every: 'week',
    });
    expect(read(weekly.series, '2027-01-01', '2027-03-20')).toEqual(['2027-03-11 09:00', '2027-03-18 09:00']);
  });
});

/** Repeatable dice, so that a failure can be looked at again. */
function dice(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((state / 2_147_483_648) * max);
  };
}

describe('compared with a rule that simply looks at every day', () => {
  const EVERY = ['day', 'week', 'month', 'year'] as const;
  const ZONES = [ISTANBUL, BERLIN, 'America/New_York', 'Africa/Cairo', 'Australia/Lord_Howe'];
  const lastOfMonth = (day: string) => addDays(day, 1).slice(8) === '01';

  const happensOn = (start: string, every: Every, day: string): boolean => {
    const sameDate = day.slice(8) === start.slice(8) || (lastOfMonth(day) && day.slice(8) < start.slice(8));
    if (every === 'day') return true;
    if (every === 'week') return weekday(day) === weekday(start);
    if (every === 'month') return sameDate;
    return sameDate && day.slice(5, 7) === start.slice(5, 7);
  };

  test('300 series happen on exactly the same days, also after they were cut in two', () => {
    const roll = dice(20_270_301);
    for (let i = 0; i < 300; i += 1) {
      const start = addDays('2024-01-01', roll(1200));
      const every = EVERY[roll(4)] ?? 'day';
      const timezone = ZONES[roll(ZONES.length)] ?? ISTANBUL;
      const until = roll(3) === 0 ? addDays(start, roll(900)) : null;
      const time = `${String(roll(24)).padStart(2, '0')}:${String(roll(4) * 15).padStart(2, '0')}`;
      const series = course(`${start} ${time}`, null, every, { until, timezone });
      const from = addDays(start, roll(1500) - 100);
      const to = addDays(from, 45);

      const expected = Array.from({ length: 46 }, (_, d) => addDays(from, d)).filter(
        (day) => day >= start && (until === null || day <= until) && happensOn(start, every, day),
      );
      const found = occurrencesIn(series, NONE, spanOf(from, to, timezone));
      expect(found.map(({ day }) => day)).toEqual(expected);

      const cut = expected[roll(expected.length)];
      if (cut === undefined) continue;
      const { before, after } = split(series, cut);
      const span = spanOf(from, to, timezone);
      expect([...occurrencesIn(before, NONE, span), ...occurrencesIn(after, NONE, span)]).toEqual(found);
      expect(firstDay(after, NONE)).toBe(cut);
    }
  });
});

test('nothing is left when every day was cancelled', () => {
  const twice = course('2027-03-02', null, 'week', { until: '2027-03-09' });
  expect(firstDay(twice, new Map([['2027-03-02', cancelled]]))).toBe('2027-03-09');
  const both = new Map([
    ['2027-03-02', cancelled],
    ['2027-03-09', cancelled],
  ]);
  expect(firstDay(twice, both)).toBeNull();
});
