import { describe, expect, test } from 'vitest';
import type { LocPoint } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { cross, follow, lookBack, settle, settlesAt, sideOf, type Circle, type Stay } from './stay.ts';
import { lasts, moved, record, type Leg, type Recorder } from './testing/tracks.ts';

const SCHOOL: Circle = { lat: 40.9871, lng: 29.0286, radiusM: 150 };
const AT = new Date('2027-03-01T05:00:00.000Z');
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

interface News {
  kind: 'arrived' | 'left';
  /** When it happened, and when the family hears of it. */
  at: Date;
  toldAt: Date;
}
interface Setting {
  /** Whether the phone can be reached when nothing was heard for a while. */
  connected?: boolean;
  /** The phone was offline: everything arrives together, and nobody looked at the clock meanwhile. */
  together?: boolean;
}

/** What the server makes of a track: every position as it comes, and a look at the clock when somebody may be there. */
function watch(
  circle: Circle,
  fixes: LocPoint[],
  { connected = true, together = false }: Setting = {},
): News[] {
  const news: News[] = [];
  let stay: Stay | null = null;
  const change = (next: Stay | null, now: Date) => {
    const isNew = next?.enteredAt !== stay?.enteredAt;
    if (next?.confirmedAt && next.awayAt && (isNew || !stay?.confirmedAt)) {
      news.push({ kind: 'arrived', at: next.enteredAt, toldAt: now });
    }
    if (next?.confirmedAt && next.leftAt && (isNew || !stay?.leftAt)) {
      news.push({ kind: 'left', at: next.leftAt, toldAt: now });
    }
    stay = next;
  };
  const wait = (limit: Date) => {
    if (together || !stay || stay.confirmedAt || stay.leftAt) return;
    const now = settlesAt(circle, stay);
    if (now < limit) change(settle(circle, stay, now, connected), now);
  };
  for (const [i, fix] of fixes.entries()) {
    wait(fix.at);
    change(follow(circle, stay, fix, fixes.slice(0, i)), fix.at);
  }
  wait(plus(AT, '48h'));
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
const lie = (wait: number): Leg => ({ wait, motion: 'still' });

describe('a day at school', () => {
  // 1.8 km by car, the last steps on foot, lessons, and home on foot.
  const run: Leg[] = [drive(1500, 0), drive(1780, 40, 5), { wait: 20, motion: 'vehicle' }, walk(1800, 0)];
  const day: Leg[] = [...run, lie(6 * 3600), walk(300, 0), lie(3600)];

  test.each(SEEDS)('is one arrival and one departure (%i)', (seed) => {
    const news = watch(SCHOOL, record(day, { ...from(-1800, 0), seed }));
    expect(kinds(news)).toEqual(['arrived', 'left']);
  });

  test('is told within two minutes, with the time it really happened', () => {
    const door = plus(AT, `${lasts(run)}s`);
    // The car drives into the circle after 1500 m at 9 m/s and 150 of 283 m at 5.
    const gate = plus(AT, `${1500 / 9 + 150 / 5}s`);
    for (const seed of SEEDS) {
      const [arrived, left] = watch(SCHOOL, record(day, { ...from(-1800, 0), seed }));
      if (!arrived || !left) throw new Error('Nothing was seen');
      expect(seconds(door, arrived.toldAt)).toBeLessThanOrEqual(120);
      expect(Math.abs(seconds(gate, arrived.at))).toBeLessThanOrEqual(60);
      expect(seconds(left.at, left.toldAt)).toBeLessThanOrEqual(90);
    }
  });

  test.each(SEEDS.slice(0, 40))('also while somebody watches the map (%i)', (seed) => {
    const news = watch(SCHOOL, record([...run, lie(3600)], { ...from(-1800, 0), seed, liveSec: 8 }));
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

  test.each(SEEDS)('also when the phone was offline and tells everything in the evening (%i)', (seed) => {
    const track = record(day, { ...from(-1800, 0), seed });
    expect(kinds(watch(SCHOOL, track, { together: true }))).toEqual(['arrived', 'left']);
  });

  test.each(SEEDS)('also when the phone notices late that it rests or moves (%i)', (seed) => {
    const [arrived, left, ...more] = watch(SCHOOL, record(day, { ...from(-1800, 0), seed, noticeSec: 150 }));
    if (!arrived || !left) throw new Error('Nothing was seen');
    expect(more).toEqual([]);
    expect(seconds(plus(AT, `${lasts(run)}s`), arrived.toldAt)).toBeLessThanOrEqual(135);
  });

  test.each(SEEDS)('also for a child that runs about in the yard for half an hour (%i)', (seed) => {
    const play: Leg[] = Array.from({ length: 30 }, (_, i) => ({
      to: [900 + (i % 2 ? 70 : -70), (i % 3) * 50 - 50],
      speed: 2.5,
      motion: 'walking',
    }));
    const [arrived, ...more] = watch(SCHOOL, record([walk(850, 0), ...play], { ...from(-900, 0), seed }));
    if (!arrived) throw new Error('Nothing was seen');
    expect(more).toEqual([]);
    expect(seconds(arrived.at, arrived.toldAt)).toBeLessThanOrEqual(400 + 45);
  });

  test.each(SEEDS)(
    'also when the car stops at the door and the phone never notices the steps (%i)',
    (seed) => {
      const track = record([drive(1800, 0), lie(3600)], { ...from(-1800, 0), seed });
      expect(kinds(watch(SCHOOL, track))).toEqual(['arrived']);
    },
  );
});

describe('by car, with a phone that says after 75 s that it stands', () => {
  const START = from(-1800, 30);
  /** To the gate of the school at 9 m/s, and the same way on afterwards. */
  const toTheGate = drive(1780, 0);
  const stopped = plus(AT, `${lasts([toTheGate])}s`);
  const inCar = (legs: Leg[], seed: number) => record(legs, { ...START, seed, measuresSec: 15 });
  const wait = (seconds: number): Leg => ({ wait: seconds, motion: 'vehicle' });

  test.each(SEEDS)('whoever parks and stays has arrived, and the family hears it soon (%i)', (seed) => {
    const [arrived, ...more] = watch(SCHOOL, inCar([toTheGate, wait(3600)], seed));
    if (!arrived) throw new Error('Nothing was seen');
    expect(more).toEqual([]);
    expect(seconds(stopped, arrived.toldAt)).toBeLessThanOrEqual(140);
  });

  test.each(SEEDS)('whoever stops at the light, or lets a child out, has not (%i)', (seed) => {
    for (const stop of [20, 45, 60, 75, 90, 110]) {
      const track = inCar([toTheGate, wait(stop), drive(3600, 0)], seed);
      expect(watch(SCHOOL, track), `${stop} s`).toEqual([]);
      expect(watch(SCHOOL, track, { together: true }), `${stop} s, told later`).toEqual([]);
    }
  });

  test.each(SEEDS)('whoever stays for some minutes has come and gone (%i)', (seed) => {
    const track = inCar([toTheGate, wait(240), drive(3600, 0)], seed);
    expect(kinds(watch(SCHOOL, track))).toEqual(['arrived', 'left']);
    expect(kinds(watch(SCHOOL, track, { together: true }))).toEqual(['arrived', 'left']);
  });

  test.each(SEEDS)('a phone that falls silent has arrived only if it stood before (%i)', (seed) => {
    const track = inCar([toTheGate, wait(3600)], seed);
    const said = track.findIndex(({ motion }) => motion === 'still');
    expect(seconds(stopped, track[said]!.at)).toBeGreaterThanOrEqual(75 - 5);
    for (const connected of [true, false]) {
      expect(kinds(watch(SCHOOL, track.slice(0, said + 1), { connected }))).toEqual(['arrived']);
      expect(watch(SCHOOL, track.slice(0, said), { connected })).toEqual([]);
    }
  });
});

describe('passing by', () => {
  test.each(SEEDS)('in a bus that stops twice at the gate is no arrival (%i)', (seed) => {
    const bus: Leg[] = [
      drive(900, 0, 8),
      { wait: 40, motion: 'vehicle' },
      drive(1050, 0, 6),
      { wait: 60, motion: 'vehicle' },
      drive(2500, 0, 8),
    ];
    const start = from(-950, 60);
    expect(watch(SCHOOL, record(bus, { ...start, seed }))).toEqual([]);
    expect(watch(SCHOOL, record(bus, { ...start, seed, liveSec: 8 }))).toEqual([]);
    expect(watch(SCHOOL, record(bus, { ...start, seed, blind: true }))).toEqual([]);
  });

  test.each(SEEDS)('nor when the phone believes at the red light that the ride is over (%i)', (seed) => {
    const ride: Leg[] = [drive(500, 0, 8), lie(40), drive(980, 0, 8), lie(80), drive(2500, 0, 8)];
    const start = from(-950, 60);
    expect(watch(SCHOOL, record(ride, { ...start, seed }))).toEqual([]);
    expect(watch(SCHOOL, record(ride, { ...start, seed, liveSec: 8 }))).toEqual([]);
    expect(watch(SCHOOL, record(ride, { ...start, seed }), { together: true })).toEqual([]);
  });

  test.each(SEEDS)('crawling through a traffic jam is no arrival either (%i)', (seed) => {
    const jam: Leg[] = [drive(700, 0, 8), drive(1300, 0, 1.6), drive(2600, 0, 9)];
    expect(watch(SCHOOL, record(jam, { ...from(-1000, -40), seed }))).toEqual([]);
  });

  test.each(SEEDS)('nor is walking, running or cycling through, also with poor reception (%i)', (seed) => {
    for (const [speed, motion] of [
      [1.2, 'walking'],
      [2.7, 'walking'],
      [4.5, 'vehicle'],
    ] as const) {
      for (const accuracy of [12, 35]) {
        const track = record([{ to: [2000, 0], speed, motion }], { ...from(-1000, 20), seed, accuracy });
        expect(watch(SCHOOL, track)).toEqual([]);
      }
    }
  });

  test.each(SEEDS)('on foot along the next street does not touch the place (%i)', (seed) => {
    expect(watch(SCHOOL, record([walk(1400, 0)], { ...from(-700, 215), seed }))).toEqual([]);
  });
});

describe('noise', () => {
  // The pin was set carelessly: the flat is 125 m from it, just inside the circle of 150.
  test.each(SEEDS)('at the edge does not make somebody come and go (%i)', (seed) => {
    const evening: Leg[] = [walk(700, 0), lie(3600), walk(690, 6), walk(700, 0), lie(9 * 3600)];
    const news = watch(SCHOOL, record(evening, { ...from(-825, 0), seed, accuracy: 18 }));
    expect(kinds(news)).toEqual(['arrived']);
  });

  test.each(SEEDS.slice(0, 30))('at the edge, watched for an hour, neither (%i)', (seed) => {
    const track = record([walk(700, 0), lie(3600)], { ...from(-825, 0), seed, accuracy: 18, liveSec: 8 });
    expect(kinds(watch(SCHOOL, track))).toEqual(['arrived']);
  });

  const night = (fixes: Partial<LocPoint>[]): LocPoint[] =>
    [
      { ...moved(SCHOOL, 900, 5), at: plus(AT, '-10m') },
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
    const at = (east: number, accuracy: number) =>
      sideOf(SCHOOL, { ...fix, ...moved(SCHOOL, east, 0), accuracy });
    expect(at(0, 90)).toBe('inside');
    expect(at(0, 400)).toBeNull();
    expect(at(1500, 400)).toBeNull();
    expect(at(2500, 400)).toBe('outside');
    expect(sideOf({ ...SCHOOL, radiusM: 1000 }, { ...fix, ...SCHOOL, accuracy: 400 })).toBe('inside');
    expect(at(170, 10)).toBe('edge');
    expect(at(200, 10)).toBe('outside');
    expect(at(260, 10)).toBe('far');
  });
});

describe('losing touch', () => {
  const walkedIn = record([walk(900, 0)], from(-900, 0));
  const droveIn = record([drive(930, 0, 8)], from(-900, 0));

  test('whoever walked in and vanishes behind thick walls has arrived', () => {
    expect(kinds(watch(SCHOOL, walkedIn, { connected: false }))).toEqual(['arrived']);
  });

  test('whoever drove in and vanishes has perhaps only entered a tunnel, connected or not', () => {
    expect(watch(SCHOOL, droveIn, { connected: false })).toEqual([]);
    expect(watch(SCHOOL, droveIn, { connected: true })).toEqual([]);
  });

  test('a phone that ran flat at school and wakes up at home', () => {
    const morning = record([walk(800, 0), lie(3600)], from(-800, 0));
    const evening = record([lie(60)], { start: moved(SCHOOL, 4000, 0), at: plus(AT, '5h') });
    expect(kinds(watch(SCHOOL, [...morning, ...evening]))).toEqual(['arrived', 'left']);
  });
});

describe('somebody who was already there', () => {
  const atHome = record([lie(3600)], from(20, 10));

  test('has not arrived, but leaves', () => {
    const day = record([lie(3600), walk(900, 0), lie(3600)], from(20, 10));
    expect(watch(SCHOOL, atHome)).toEqual([]);
    expect(kinds(watch(SCHOOL, day))).toEqual(['left']);
  });

  test('is found when the place is made', () => {
    expect(lookBack(SCHOOL, atHome)).toMatchObject({ enteredAt: AT, awayAt: null, leftAt: null });
    const gone = record([lie(3600), walk(900, 0), lie(3600)], from(20, 10));
    expect(lookBack(SCHOOL, gone)).toBeNull();
    const came = record([walk(900, 0), lie(3600)], from(-900, 0));
    expect(lookBack(SCHOOL, came)).toMatchObject({ awayAt: null, confirmedAt: expect.any(Date) });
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
  const elsewhere = [point(2000, 0)];
  const entered = (minutes: number, where: LocPoint | null = null): Stay => {
    const stay = cross(SCHOOL, null, enter(minutes, where), elsewhere);
    if (!stay) throw new Error('Nobody came');
    return stay;
  };
  const there = settle(SCHOOL, entered(1, point(100, 1)), at(3), true);

  test('one that comes ten minutes late still tells the right time', () => {
    const stay = entered(12);
    expect(stay).toMatchObject({ enteredAt: at(12), confirmedAt: null, awayAt: at(0) });
    expect(settle(SCHOOL, stay, at(22), true)).toMatchObject({
      enteredAt: at(12),
      confirmedAt: plus(at(12), '100s'),
    });
  });

  test('without any position it needs a phone that answers', () => {
    expect(settle(SCHOOL, entered(12), at(22), false).confirmedAt).toBeNull();
  });

  test('twice is once', () => {
    const first = entered(12, point(140, 12));
    expect(cross(SCHOOL, first, enter(12, point(140, 12)), elsewhere)).toBe(first);
    expect(cross(SCHOOL, there, enter(14), elsewhere)).toBe(there);
  });

  test('in the wrong order, the older one changes nothing any more', () => {
    const gone = cross(SCHOOL, null, exit(40), elsewhere);
    expect(cross(SCHOOL, gone, enter(12), elsewhere)).toBe(gone);
    expect(cross(SCHOOL, gone, enter(55), elsewhere)).toMatchObject({ enteredAt: at(55), leftAt: null });

    const back = settle(SCHOOL, entered(55), at(57), true);
    expect(cross(SCHOOL, back, exit(40), elsewhere)).toBe(back);
  });

  test('what was recorded before the exit and comes after it opens no second stay', () => {
    const gone = cross(SCHOOL, there, exit(180, point(230, 180)), elsewhere)!;
    expect(gone.leftAt).toEqual(at(180));
    for (const minutes of [100, 180]) {
      expect(follow(SCHOOL, gone, point(12, minutes, 'still'), elsewhere)).toBe(gone);
    }
    expect(follow(SCHOOL, gone, point(12, 200, 'still'), elsewhere)).toMatchObject({
      enteredAt: at(200),
      awayAt: at(180),
    });
  });

  test('an exit that came first is no sign that they were elsewhere before they came in', () => {
    const gone = cross(SCHOOL, null, exit(40), []);
    expect(follow(SCHOOL, gone, point(12, 20, 'still'), [])).toMatchObject({
      enteredAt: at(20),
      awayAt: null,
    });
  });

  test('driving through is no arrival', () => {
    const stay = entered(12, point(140, 12, 'vehicle'));
    const doubt = cross(SCHOOL, stay, exit(12.5, point(-160, 12.5, 'vehicle')), elsewhere);
    expect(settle(SCHOOL, doubt!, at(30), true).confirmedAt).toBeNull();
    expect(follow(SCHOOL, doubt, point(-400, 13, 'vehicle'), elsewhere)).toMatchObject({
      confirmedAt: null,
      leftAt: at(13),
    });
  });

  test('an exit alone is not enough, because the phone at home knows better', () => {
    expect(there.confirmedAt).not.toBeNull();
    expect(cross(SCHOOL, there, exit(180, point(12, 180, 'still')), elsewhere)).toBe(there);
    expect(cross(SCHOOL, there, exit(180), elsewhere)).toMatchObject({ leftAt: null, outsideAt: at(180) });
    expect(cross(SCHOOL, there, exit(180, point(230, 180)), elsewhere)).toMatchObject({ leftAt: at(180) });
  });

  test('an exit and one position outside are enough, in either order', () => {
    const outside = point(195, 181);
    const after = follow(SCHOOL, cross(SCHOOL, there, exit(180), elsewhere), outside, elsewhere);
    const before = cross(SCHOOL, follow(SCHOOL, there, outside, elsewhere), exit(180), elsewhere);
    expect(after).toMatchObject({ leftAt: at(180) });
    expect(before).toMatchObject({ leftAt: at(180) });
  });

  test('a false exit does not turn staying into an arrival', () => {
    const doubt = cross(SCHOOL, there, exit(180), elsewhere);
    const after = follow(SCHOOL, doubt, point(20, 190, 'still'), [...elsewhere, point(100, 1)]);
    expect(after).toMatchObject({ enteredAt: there.enteredAt, leftAt: null, outsideAt: null });
  });
});
