import { describe, expect, test } from 'vitest';
import type { LocPoint } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { moved } from './geo.ts';
import { cross, follow, settle, settlesAt, sideOf, type Circle, type Stay } from './stay.ts';
import { record, type Leg, type Recorder } from './testing/tracks.ts';

const SCHOOL: Circle = { lat: 40.9871, lng: 29.0286, radiusM: 150 };
const AT = new Date('2027-03-01T05:00:00.000Z');
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

interface News {
  kind: 'arrived' | 'left';
  /** When it happened, and when the family hears of it. */
  at: Date;
  toldAt: Date;
}

/**
 * What the server makes of a track: every position as it comes, and a look at the clock when somebody has been inside
 * for long enough and nothing else was heard.
 */
function watch(circle: Circle, fixes: LocPoint[], { connected = true, until = plus(AT, '48h') } = {}): News[] {
  const news: News[] = [];
  let stay: Stay | null = null;
  const change = (next: Stay | null, now: Date) => {
    if (next?.confirmedAt && !stay?.confirmedAt) {
      news.push({ kind: 'arrived', at: next.enteredAt, toldAt: now });
    }
    if (next?.leftAt && stay && !stay.leftAt && next.confirmedAt) {
      news.push({ kind: 'left', at: next.leftAt, toldAt: now });
    }
    stay = next?.leftAt && !next.confirmedAt ? null : next;
  };
  const wait = (limit: Date) => {
    if (!stay || stay.confirmedAt || stay.leftAt) return;
    const now = settlesAt(stay);
    if (now < limit) change(settle(stay, now, connected), now);
  };
  for (const fix of fixes) {
    wait(fix.at);
    change(follow(circle, stay, fix), fix.at);
  }
  wait(until);
  return news;
}

/** The track starts this far from the middle of the school. */
const from = (east: number, north: number): Pick<Recorder, 'start' | 'at'> => ({
  start: moved(SCHOOL, east, north),
  at: AT,
});
const kinds = (news: News[]) => news.map(({ kind }) => kind);
const seconds = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 1000;

const walk = (east: number, north: number): Leg => ({ to: [east, north], speed: 1.35, motion: 'walking' });
const drive = (east: number, north: number, speed = 9): Leg => ({
  to: [east, north],
  speed,
  motion: 'vehicle',
});

describe('a day at school', () => {
  // 1.8 km by car, 60 m on foot to the door, lessons, home on foot.
  const day: Leg[] = [
    drive(1500, 0),
    drive(1780, 40, 5),
    { wait: 20, motion: 'vehicle' },
    walk(1800, 0),
    { wait: 6 * 3600, motion: 'still' },
    walk(300, 0),
    { wait: 3600, motion: 'still' },
  ];

  test.each(SEEDS)('is one arrival and one departure (%i)', (seed) => {
    const news = watch(SCHOOL, record(day, { ...from(-1800, 0), seed }));
    expect(kinds(news)).toEqual(['arrived', 'left']);
  });

  test('is told within two minutes, with the time it really happened', () => {
    for (const seed of SEEDS) {
      const [arrived, left] = watch(SCHOOL, record(day, { ...from(-1800, 0), seed }));
      if (!arrived || !left) throw new Error('Nothing was seen');
      expect(seconds(arrived.at, arrived.toldAt)).toBeLessThanOrEqual(120);
      expect(seconds(left.at, left.toldAt)).toBeLessThanOrEqual(120);
      // 1500 m at 9 m/s and another 160 at 5: that is when the car drives into the circle.
      expect(seconds(AT, arrived.at)).toBeGreaterThan(160);
      expect(seconds(AT, arrived.at)).toBeLessThan(290);
    }
  });

  test.each(SEEDS.slice(0, 40))('also while somebody watches the map (%i)', (seed) => {
    const news = watch(SCHOOL, record(day.slice(0, 5), { ...from(-1800, 0), seed, liveSec: 8 }));
    expect(kinds(news)).toEqual(['arrived']);
  });

  test.each(SEEDS)('also when the phone cannot say how it is moved (%i)', (seed) => {
    const news = watch(SCHOOL, record(day, { ...from(-1800, 0), seed, blind: true }));
    expect(kinds(news)).toEqual(['arrived', 'left']);
  });

  test.each(SEEDS)('also with poor reception between high houses (%i)', (seed) => {
    const news = watch(SCHOOL, record(day, { ...from(-1800, 0), seed, accuracy: 35 }));
    expect(kinds(news)).toEqual(['arrived', 'left']);
  });
});

describe('passing by', () => {
  test.each(SEEDS)('in a bus that stops at the gate is no arrival (%i)', (seed) => {
    const bus: Leg[] = [
      drive(900, 0, 8),
      { wait: 40, motion: 'vehicle' },
      drive(1050, 0, 6),
      { wait: 55, motion: 'vehicle' },
      drive(2500, 0, 8),
    ];
    expect(watch(SCHOOL, record(bus, { ...from(-950, 60), seed }))).toEqual([]);
    expect(watch(SCHOOL, record(bus, { ...from(-950, 60), seed, liveSec: 8 }))).toEqual([]);
  });

  test.each(SEEDS)('crawling through a traffic jam is no arrival either (%i)', (seed) => {
    const jam: Leg[] = [drive(700, 0, 8), drive(1300, 0, 1.6), drive(2600, 0, 9)];
    expect(watch(SCHOOL, record(jam, { ...from(-1000, -40), seed }))).toEqual([]);
  });

  test.each(SEEDS)('nor is running or cycling through (%i)', (seed) => {
    const jogging: Leg[] = [{ to: [2000, 0], speed: 2.7, motion: 'running' }];
    const cycling: Leg[] = [{ to: [2000, 0], speed: 4.5, motion: 'cycling' }];
    expect(watch(SCHOOL, record(jogging, { ...from(-1000, 20), seed }))).toEqual([]);
    expect(watch(SCHOOL, record(cycling, { ...from(-1000, 20), seed }))).toEqual([]);
  });

  test.each(SEEDS)('on foot along the next street does not touch the place (%i)', (seed) => {
    expect(watch(SCHOOL, record([walk(1400, 0)], { ...from(-700, 215), seed }))).toEqual([]);
  });
});

describe('noise', () => {
  // The pin was set carelessly: the flat is 125 m from it, just inside the circle of 150.
  test.each(SEEDS)('at the edge does not make somebody come and go (%i)', (seed) => {
    const evening: Leg[] = [
      walk(700, 0),
      { wait: 3600, motion: 'still' },
      walk(690, 6),
      walk(700, 0),
      { wait: 9 * 3600, motion: 'still' },
    ];
    const news = watch(SCHOOL, record(evening, { ...from(-825, 0), seed, accuracy: 18 }));
    expect(kinds(news)).toEqual(['arrived']);
  });

  test.each(SEEDS.slice(0, 30))('at the edge, watched for an hour, neither (%i)', (seed) => {
    const hour: Leg[] = [walk(700, 0), { wait: 3600, motion: 'still' }];
    const news = watch(SCHOOL, record(hour, { ...from(-825, 0), seed, accuracy: 18, liveSec: 8 }));
    expect(kinds(news)).toEqual(['arrived']);
  });

  const night = (fixes: Partial<LocPoint>[]): LocPoint[] =>
    [
      { ...moved(SCHOOL, 10, 5) },
      { ...moved(SCHOOL, 12, 5), at: plus(AT, '15m') },
      ...fixes.map((fix, i) => ({ at: plus(AT, `${30 + 15 * i}m`), ...fix })),
    ].map((fix) => ({
      at: AT,
      ...SCHOOL,
      accuracy: 14,
      speed: null,
      heading: null,
      altitude: null,
      motion: 'still',
      source: 'still',
      mock: false,
      ...fix,
    }));

  test('a phone at rest that takes its position from a mast has not left', () => {
    const mast = { ...moved(SCHOOL, 1400, 900), accuracy: 900 };
    expect(kinds(watch(SCHOOL, night([mast, mast, mast, moved(SCHOOL, 9, 3)])))).toEqual(['arrived']);
  });

  test('nor has one whose position jumps for half an hour and claims to be exact', () => {
    const jump = { ...moved(SCHOOL, 420, -300), accuracy: 60 };
    expect(kinds(watch(SCHOOL, night([jump, jump, moved(SCHOOL, 9, 3)])))).toEqual(['arrived']);
  });

  test('but one that stays elsewhere has, even if it never said that it moved', () => {
    const elsewhere = moved(SCHOOL, 3000, 0);
    expect(kinds(watch(SCHOOL, night([elsewhere, elsewhere, elsewhere])))).toEqual(['arrived', 'left']);
  });

  test('a made-up position is no arrival', () => {
    const fixes = night([]).map((fix) => ({ ...fix, mock: true }));
    expect(watch(SCHOOL, fixes)).toEqual([]);
  });

  test('a rough position counts only when it is clearly inside or many times its error away', () => {
    const [fix] = night([]);
    if (!fix) throw new Error('No position');
    const at = (east: number, accuracy: number) => sideOf(SCHOOL, { ...fix, ...moved(SCHOOL, east, 0), accuracy });
    expect(at(0, 90)).toBe('inside');
    expect(at(0, 400)).toBeNull();
    expect(at(1500, 400)).toBeNull();
    expect(at(2500, 400)).toBe('outside');
    expect(sideOf({ ...SCHOOL, radiusM: 1000 }, { ...fix, accuracy: 400 })).toBe('inside');
    expect(at(170, 10)).toBe('edge');
    expect(at(200, 10)).toBe('outside');
    expect(at(260, 10)).toBe('far');
  });
});

describe('losing touch', () => {
  const intoSchool = record([walk(900, 0)], { ...from(-900, 0) });
  const inTheBus = record([drive(930, 0, 8)], { ...from(-900, 0) });

  test('whoever walked in and vanishes behind thick walls has arrived', () => {
    expect(kinds(watch(SCHOOL, intoSchool, { connected: false }))).toEqual(['arrived']);
  });

  test('whoever drove in and vanishes has perhaps only entered a tunnel', () => {
    expect(watch(SCHOOL, inTheBus, { connected: false })).toEqual([]);
  });

  test('a phone that ran flat at school and wakes up at home', () => {
    const morning = record([walk(800, 0), { wait: 3600, motion: 'still' }], from(-800, 0));
    const [home] = record([{ wait: 60, motion: 'still' }], {
      start: moved(SCHOOL, 4000, 0),
      at: plus(AT, '5h'),
    });
    if (!home) throw new Error('No position');
    const news = watch(SCHOOL, [...morning, home]);
    expect(kinds(news)).toEqual(['arrived', 'left']);
  });
});

describe('messages from the phone about a circle', () => {
  const at = (minutes: number) => plus(AT, `${minutes}m`);
  const point = (east: number, minutes: number, motion: LocPoint['motion'] = 'walking'): LocPoint => ({
    at: at(minutes),
    ...moved(SCHOOL, east, 0),
    accuracy: 15,
    speed: null,
    heading: null,
    altitude: null,
    motion,
    source: 'geofence',
    mock: false,
  });
  const enter = (minutes: number, where: LocPoint | null = null) =>
    ({ kind: 'enter', at: at(minutes), point: where }) as const;
  const exit = (minutes: number, where: LocPoint | null = null) =>
    ({ kind: 'exit', at: at(minutes), point: where }) as const;

  test('one that comes ten minutes late still tells the right time', () => {
    const stay = cross(SCHOOL, null, enter(12));
    expect(stay).toMatchObject({ enteredAt: at(12), confirmedAt: null });
    expect(settle(stay!, at(22), true)).toMatchObject({ enteredAt: at(12), confirmedAt: at(22) });
  });

  test('without any position it needs a phone that answers', () => {
    const stay = cross(SCHOOL, null, enter(12));
    expect(settle(stay!, at(22), false).confirmedAt).toBeNull();
  });

  test('twice is once', () => {
    const first = cross(SCHOOL, null, enter(12, point(140, 12)));
    expect(cross(SCHOOL, first, enter(12, point(140, 12)))).toBe(first);
    const there = settle(first!, at(13), true);
    expect(cross(SCHOOL, there, enter(14))).toBe(there);
  });

  test('in the wrong order, the older one changes nothing any more', () => {
    const gone = cross(SCHOOL, null, exit(40));
    expect(cross(SCHOOL, gone, enter(12))).toBe(gone);
    expect(cross(SCHOOL, gone, enter(55))).toMatchObject({ enteredAt: at(55), leftAt: null });

    const back = settle(cross(SCHOOL, null, enter(55))!, at(57), true);
    expect(cross(SCHOOL, back, exit(40))).toBe(back);
  });

  test('driving through is no arrival', () => {
    const stay = cross(SCHOOL, null, enter(12, point(140, 12, 'vehicle')));
    const passed = cross(SCHOOL, stay, exit(13, point(-160, 13, 'vehicle')));
    expect(passed).toMatchObject({ confirmedAt: null, leftAt: at(13) });
  });

  test('an exit alone is not enough, because the phone at home knows better', () => {
    const there = settle(cross(SCHOOL, null, enter(0, point(100, 0)))!, at(2), true);
    expect(cross(SCHOOL, there, exit(180, point(12, 180, 'still')))).toBe(there);
    expect(cross(SCHOOL, there, exit(180))).toMatchObject({ leftAt: null, outsideAt: at(180) });
    expect(cross(SCHOOL, there, exit(180, point(230, 180)))).toMatchObject({ leftAt: at(180) });
  });

  test('an exit and one position outside are enough, in either order', () => {
    const there = settle(cross(SCHOOL, null, enter(0, point(100, 0)))!, at(2), true);
    const outside = point(195, 181);
    expect(follow(SCHOOL, cross(SCHOOL, there, exit(180)), outside)).toMatchObject({ leftAt: at(180) });
    expect(cross(SCHOOL, follow(SCHOOL, there, outside), exit(180))).toMatchObject({ leftAt: at(180) });
  });
});
