import { describe, expect, it } from 'vitest';
import { metresBetween } from '../../core/geo.ts';
import type { Point } from '../../core/shapes.ts';
import { beside, recording, type Recording } from './recording.ts';
import { readTrack, type Spot, type Track } from './track.ts';

// A made-up family in Istanbul.
const home: Spot = { id: 'home', lat: 40.9836, lng: 29.0268, radiusM: 150 };
const school: Spot = { id: 'school', lat: 41.0025, lng: 29.0447, radiusM: 200 };
const office: Spot = { id: 'office', lat: 41.0777, lng: 29.0128, radiusM: 200 };
const spots = [home, school, office];

/** Every story is told by twenty phones, each with its own errors. */
const phones = Array.from({ length: 20 }, (_, i) => i + 1);
const START = '2027-03-02T07:00:00+03:00';
const on = (phone: number, at: Point = home, start = START) => recording(start, at, phone);

const bus = { kmh: 28, stops: { every: 450, seconds: 25 } };
const car = { kmh: 40 };
const walk = { kmh: 4.8, says: 'walking' } as const;
/** From home to school: to the stop, along the main road, across the yard. */
const stop = beside(home, 260, 120);
const mainRoad = beside(school, -650, -250);

const read = (phone: Recording, known = spots) => {
  const [first, last] = [phone.fixes[0], phone.fixes.at(-1)];
  if (!first || !last) throw new Error('This phone recorded nothing');
  return readTrack(phone.fixes, { from: first.at, to: new Date(last.at.getTime() + 1), spots: known });
};

/** The day in one line: `home, vehicle, school`, with a gap as `...`. */
function told({ stays, moves }: Track): string {
  const parts = [
    ...stays.map((stay) => ({ ...stay, name: stay.placeId ?? 'somewhere' })),
    ...moves.map((move) => ({ ...move, name: move.motion })),
  ].sort((a, b) => a.from.getTime() - b.from.getTime() || a.to.getTime() - b.to.getTime());
  return parts
    .map(({ name, from }, i) => ((parts[i - 1]?.to ?? from) < from ? `... ${name}` : name))
    .join(', ');
}
const minutes = (part: { from: Date; to: Date } | undefined) =>
  part ? (part.to.getTime() - part.from.getTime()) / 60_000 : 0;
const between = (a: Date | undefined, b: Date | undefined) =>
  a && b ? Math.abs(a.getTime() - b.getTime()) / 60_000 : Infinity;

describe('at rest', () => {
  it.each(phones)('a night with a sleeping phone is one stay (phone %i)', (phone) => {
    const track = read(on(phone).rest(9 * 60));
    expect(told(track)).toBe('home');
    expect(minutes(track.stays[0])).toBeGreaterThan(8.5 * 60);
  });

  it.each(phones)('hours of trembling while somebody watches are no walks (phone %i)', (phone) => {
    expect(told(read(on(phone).rest(180, { every: 8, error: 35 })))).toBe('home');
  });

  it.each(phones)('deep inside a building a phone is badly wrong and still at rest (phone %i)', (phone) => {
    const building = beside(home, 5000, 0);
    const track = read(on(phone, building).rest(240, { every: 60, error: 90 }));
    expect(told(track)).toBe('somewhere');
    expect(metresBetween(track.stays[0] ?? home, building)).toBeLessThan(60);
  });

  it.each(phones)('walking about the flat is no walk, whatever the phone says (phone %i)', (phone) => {
    const cleaning = on(phone).rest(30).rest(40, { every: 45, error: 25, says: 'walking' }).rest(60);
    expect(told(read(cleaning))).toBe('home');
  });

  it.each(phones)('neither is going down to the baker 150 m away (phone %i)', (phone) => {
    const baker = beside(home, 140, 60);
    const morning = on(phone).rest(60).go(baker, walk).rest(4, { every: 45 }).go(home, walk).rest(60);
    expect(told(read(morning, []))).toBe('somewhere');
  });

  it.each(phones)('a phone that jumps two kilometres away and back went nowhere (phone %i)', (phone) => {
    const elsewhere = beside(home, 1500, 1400);
    const once = on(phone).rest(90).wild(elsewhere).rest(90);
    expect(told(read(once))).toBe('home');
    const forAWhile = on(phone).rest(90).wild(elsewhere).silent(15).wild(elsewhere).silent(12).rest(90);
    expect(told(read(forAWhile))).toBe('home');
    const watched = on(phone).rest(20, { every: 8 });
    for (let i = 0; i < 6; i += 1) watched.wild(beside(elsewhere, i * 5, 0)).silent(0.1);
    expect(told(read(watched.rest(20, { every: 8 })))).toBe('home');
  });

  it.each(phones)('neither did one that hears only a phone mast for a while (phone %i)', (phone) => {
    const mast = beside(home, 900, -700);
    const evening = on(phone).rest(60).wild(mast, 1400).silent(5).wild(mast, 1400).silent(5).rest(60);
    expect(told(read(evening))).toBe('home');
  });

  it.each(phones)('hours in a shopping centre are one stay (phone %i)', (phone) => {
    const middle = beside(home, 4000, 0);
    const mall = on(phone, middle);
    for (const [east, north] of [
      [90, 20],
      [-80, 40],
      [-20, -70],
      [70, -30],
      [-90, -20],
      [30, 60],
    ] as const) {
      mall
        .go(beside(middle, east, north), { ...walk, kmh: 3, error: 35 })
        .rest(14, { every: 200, error: 35 });
    }
    expect(told(read(mall))).toBe('somewhere');
  });
});

describe('on the way', () => {
  it.each(phones)('a morning by bus: home, the way, school (phone %i)', (phone) => {
    const morning = on(phone).rest(55).go(stop, walk);
    const left = morning.now;
    morning.rest(4, { every: 45, error: 10 }).go([mainRoad], bus).go(school, walk);
    const arrived = morning.now;
    const track = read(morning.rest(180));

    expect(told(track)).toBe('home, walking, vehicle, walking, school');
    const [toTheStop, ride, acrossTheYard] = track.moves;
    const distance = track.moves.reduce((sum, move) => sum + move.distanceM, 0);
    expect(distance).toBeGreaterThan(2350);
    expect(distance).toBeLessThan(3000);
    expect(between(toTheStop?.to, left)).toBeLessThan(6);
    expect(between(ride?.from, toTheStop?.to)).toBe(0);
    expect(between(acrossTheYard?.to, arrived)).toBeLessThan(5);
  });

  it.each(phones)('the same without speed and without any idea how the phone moves (phone %i)', (phone) => {
    const blind = { says: 'unknown', knowsSpeed: false } as const;
    const morning = on(phone)
      .rest(55, { says: 'unknown' })
      .go(stop, { ...walk, ...blind })
      .go(mainRoad, { ...bus, ...blind })
      .go(school, { ...walk, ...blind })
      .rest(180, { says: 'unknown' });
    expect(read(morning)).toMatchObject({ stays: [{ placeId: 'home' }, { placeId: 'school' }] });
    expect(read(morning).moves).toHaveLength(1);
  });

  it.each(phones)('bringing a child to school takes five minutes and counts (phone %i)', (phone) => {
    const morning = on(phone)
      .rest(40)
      .go(school, car)
      .rest(6, { every: 45, error: 12 })
      .go(beside(office, -900, -200), car)
      .go(office, car)
      .rest(200);
    expect(told(read(morning))).toBe('home, vehicle, school, vehicle, office');
  });

  it.each(phones)(
    'fetching bread by car takes ten minutes, there and back on the same road (phone %i)',
    (phone) => {
      const bakery = beside(home, 1500, 800);
      const errand = on(phone)
        .rest(70)
        .go(bakery, car)
        .rest(3, { every: 45, error: 15 })
        .go(home, car)
        .rest(70);
      expect(told(read(errand))).toBe('home, vehicle, home');
    },
  );

  it.each(phones)('a short walk is as long as its time allows (phone %i)', (phone) => {
    const corner: Spot = { id: 'corner', ...beside(home, 420, 0), radiusM: 100 };
    const morning = on(phone).rest(30, { every: 30 }).go(corner, walk).rest(30, { every: 30 });
    const track = read(morning, [home, corner]);
    expect(told(track)).toBe('home, walking, corner');
    // The two circles nearly touch each other, but the way goes from door to door.
    const [move] = track.moves;
    expect(move?.distanceM).toBeGreaterThan(350);
    expect((move?.distanceM ?? 0) / (minutes(move) * 60)).toBeLessThan(3);
  });

  it.each(phones)('driving and walking past the school are no visits (phone %i)', (phone) => {
    const past = [beside(school, -60, -90), beside(school, 700, 900)];
    const byBus = on(phone).rest(40).go(past, bus).go(office, bus).rest(60);
    expect(told(read(byBus))).toBe('home, vehicle, office');
    const onFoot = on(phone)
      .rest(40)
      .go(past, walk)
      .go(beside(school, 2000, 2000), walk)
      .rest(60);
    expect(told(read(onFoot))).toBe('home, walking, somewhere');
  });

  it.each(phones)('half an hour with the dog is a walk that ends where it began (phone %i)', (phone) => {
    const round = [beside(home, 380, 90), beside(home, 420, 520), beside(home, -60, 480), home];
    const track = read(on(phone).rest(70).go(round, walk).rest(70));
    expect(told(track)).toBe('home, walking, home');
    expect(track.moves[0]?.distanceM).toBeGreaterThan(1500);
    expect(track.moves[0]?.distanceM).toBeLessThan(2100);
  });

  it.each(phones)('a whole day keeps its order (phone %i)', (phone) => {
    const friend = beside(school, 500, 300);
    const training = beside(home, -900, 400);
    const day = on(phone)
      .rest(60)
      .go(stop, walk)
      .go(mainRoad, bus)
      .go(school, walk)
      .rest(400, { error: 25 })
      .go(friend, walk)
      .rest(35, { every: 300, error: 30 })
      .go(mainRoad, walk)
      .go(stop, bus)
      .go(home, walk)
      .rest(120)
      .go(training, walk)
      .rest(25, { every: 200, error: 25 })
      .go(home, walk)
      .rest(180);
    expect(told(read(day))).toBe(
      'home, vehicle, walking, school, walking, somewhere, walking, vehicle, home, walking, somewhere, walking, home',
    );
  });

  it.each(phones)('a phone that slept through the way still knows where somebody was (phone %i)', (phone) => {
    const lazy = on(phone).rest(60).silent(31, office).rest(240).silent(35, home).rest(60);
    expect(read(lazy).stays).toMatchObject([{ placeId: 'home' }, { placeId: 'office' }, { placeId: 'home' }]);
  });

  it.each(phones)('a tunnel under the sea is no flight (phone %i)', (phone) => {
    // Marmaray, from Üsküdar to Sirkeci: no satellites, and a wild position when the phone comes up again.
    const [uskudar, sirkeci] = [
      { lat: 41.0256, lng: 29.0151 },
      { lat: 41.0133, lng: 28.9771 },
    ];
    const ride = on(phone, uskudar)
      .rest(30)
      .go(beside(uskudar, 260, 60), walk)
      .silent(9, sirkeci)
      .wild(beside(sirkeci, 9000, -14_000), 60)
      .go(beside(sirkeci, -500, 200), walk)
      .rest(60);
    const track = read(ride);
    // The phone only knows that somebody walked before and after it.
    expect(told(track)).toBe('somewhere, vehicle, walking, somewhere');
    expect(track.moves[0]?.distanceM).toBeLessThan(5000);
  });

  it.each(phones)(
    'on a ferry the phone believes to lie still, and the way is there anyway (phone %i)',
    (phone) => {
      const [kadikoy, besiktas] = [
        { lat: 40.9925, lng: 29.0217 },
        { lat: 41.0404, lng: 29.0056 },
      ];
      const bend = { lat: 41.013, lng: 29.0 };
      const ferry = { kmh: 22, says: 'still', knowsSpeed: false } as const;
      const track = read(on(phone, kadikoy).rest(20).go([bend, besiktas], ferry).rest(45));
      expect(told(track)).toBe('somewhere, vehicle, somewhere');
      expect(track.moves[0]?.distanceM).toBeGreaterThan(5000);
      expect(track.moves[0]?.distanceM).toBeLessThan(6200);
    },
  );

  it.each(phones)('a fast train is believed (phone %i)', (phone) => {
    const train = on(phone, beside(home, 9000, 0))
      .rest(30)
      .go(beside(home, 170_000, 30_000), { kmh: 240 });
    expect(told(read(train.rest(30)))).toBe('somewhere, vehicle, somewhere');
  });

  it.each(phones)('standing in traffic is no stay (phone %i)', (phone) => {
    const bridge = beside(home, 2500, 1500);
    const jam = on(phone)
      .rest(40)
      .go(bridge, car)
      .rest(14, { every: 45, error: 10, says: 'vehicle' })
      .go(beside(home, 9000, 4000), car)
      .rest(60);
    expect(told(read(jam))).toBe('home, vehicle, somewhere');
  });

  it.each(phones)(
    'somebody who is watched all the way does not walk further than they do (phone %i)',
    (phone) => {
      const goal = beside(home, 1500, 900);
      const track = read(
        on(phone)
          .rest(30, { every: 8 })
          .go(goal, { ...walk, every: 6, error: 14 })
          .rest(30),
      );
      expect(told(track)).toBe('home, walking, somewhere');
      expect(track.moves[0]?.distanceM).toBeGreaterThan(1600);
      expect(track.moves[0]?.distanceM).toBeLessThan(2000);
    },
  );
});

describe('on foot and in a vehicle on the same way', () => {
  const far = beside(home, 9000, 4000);
  /** Walks so long in this direction. */
  const onFoot = (from: Point, minutes: number) => beside(from, minutes * 80, 0);

  it.each(phones)('a walk with a stop at the baker, then the car (phone %i)', (phone) => {
    const baker = beside(home, 380, 130);
    const errand = on(phone).rest(60).go(baker, walk).rest(3, { every: 45, error: 5 });
    const left = errand.now;
    const { moves, line, ...track } = read(errand.go(beside(baker, 1900, 600), car).rest(60));
    expect(told({ ...track, line, moves })).toBe('home, walking, vehicle, somewhere');
    const [walked, drove] = moves;
    expect(walked?.distanceM).toBeGreaterThan(330);
    expect(walked?.distanceM).toBeLessThan(520);
    expect(drove?.distanceM).toBeGreaterThan(1800);
    expect(drove?.distanceM).toBeLessThan(2150);
    // Both have the moment and the position at which he drove off, so the line goes on.
    expect(between(drove?.from, left)).toBeLessThan(1.2);
    expect(walked?.to).toEqual(drove?.from);
    expect(line.map(({ at }) => at)).toContainEqual(drove?.from);
  });

  it.each(phones)('some steps to the bus and from it belong to the ride (phone %i)', (phone) => {
    const stopHere = onFoot(home, 2);
    const ride = on(phone).rest(60).go(stopHere, walk).go(far, bus);
    const track = read(ride.go(onFoot(far, 3), walk).rest(60));
    expect(told(track)).toBe('home, vehicle, somewhere');
  });

  it.each(phones)('longer walks before and after it do not (phone %i)', (phone) => {
    const ride = on(phone).rest(60).go(onFoot(home, 8), walk).go(far, bus);
    const track = read(ride.go(onFoot(far, 6.5), walk).rest(60));
    expect(told(track)).toBe('home, walking, vehicle, walking, somewhere');
  });

  it.each(phones)('changing from the bus to the metro is one ride (phone %i)', (phone) => {
    const change = onFoot(beside(home, 4000, 0), 1);
    const ride = on(phone)
      .rest(60)
      .go(beside(home, 4000, 0), bus)
      .go(change, walk);
    expect(told(read(ride.go(far, { kmh: 45 }).rest(60)))).toBe('home, vehicle, somewhere');
  });

  it.each(phones)('in a jam the phone now and then believes that somebody walks (phone %i)', (phone) => {
    const jam = on(phone)
      .rest(60)
      .go(beside(home, 2500, 1500), car);
    for (let i = 1; i <= 5; i += 1) {
      const at = beside(home, 2500 + i * 60, 1500);
      jam.rest(4, { every: 45, error: 10, says: 'vehicle' }).go(at, { kmh: 5, says: 'walking' });
    }
    expect(told(read(jam.go(far, car).rest(60)))).toBe('home, vehicle, somewhere');
  });

  it.each(phones)('on a walk it now and then believes that somebody rides (phone %i)', (phone) => {
    const track = on(phone).rest(60);
    for (let i = 1; i <= 6; i += 1) {
      const from = onFoot(home, i * 5);
      track.go(from, walk).go(onFoot(from, 1), { ...walk, says: 'vehicle' });
    }
    expect(told(read(track.rest(60)))).toBe('home, walking, somewhere');
  });
});

describe('what nobody knows', () => {
  it('says nothing about an empty day', () => {
    const from = new Date(START);
    expect(readTrack([], { from, to: new Date(from.getTime() + 86_400_000), spots })).toEqual({
      line: [],
      stays: [],
      moves: [],
    });
  });

  it.each(phones)('a phone that was off leaves a gap, at home and on the road (phone %i)', (phone) => {
    const atHome = on(phone).rest(100).silent(150).rest(100);
    expect(told(read(atHome))).toBe('home, ... home');
    const onTheRoad = on(phone)
      .rest(60)
      .go(beside(home, 2600, 900), car)
      .silent(100, office)
      .rest(60);
    expect(told(read(onTheRoad))).toBe('home, vehicle, ... office');
  });

  it.each(phones)('a short silence is bridged, so that nobody can ask what it was (phone %i)', (phone) => {
    // Sharing was off for twenty minutes, a silent SOS left somebody out, or the phone was only in a cellar.
    expect(told(read(on(phone).rest(100).silent(20).rest(100)))).toBe('home');
  });

  it('knows from a single position that somebody was there, and nothing else', () => {
    const track = read(on(1).rest(1));
    expect(told(track)).toBe('home');
    expect(minutes(track.stays[0])).toBe(0);
  });
});

describe('one day out of many', () => {
  const midnight = new Date('2027-03-03T00:00:00+03:00');
  const day = (from: Date, hours = 24) => ({ from, to: new Date(from.getTime() + hours * 3_600_000), spots });

  it('begins at midnight for somebody who was asleep, and ends there', () => {
    const { fixes } = on(3, home, '2027-03-02T20:00:00+03:00').rest(36 * 60);
    const { stays, moves, line } = readTrack(fixes, day(midnight));
    expect(moves).toEqual([]);
    expect(stays).toMatchObject([
      { placeId: 'home', from: midnight, to: new Date('2027-03-04T00:00:00+03:00') },
    ]);
    expect(line).toHaveLength(2);
  });

  it('shares a night train fairly between both days', () => {
    const { fixes } = on(4, home, '2027-03-02T21:00:00+03:00')
      .rest(60)
      .go(beside(home, 300_000, 0), { kmh: 80 })
      .rest(60);
    const before = readTrack(fixes, day(new Date('2027-03-02T00:00:00+03:00')));
    const after = readTrack(fixes, day(midnight));
    expect(before.moves[0]?.to).toEqual(midnight);
    expect(after.moves[0]?.from).toEqual(midnight);
    const distance = (before.moves[0]?.distanceM ?? 0) + (after.moves[0]?.distanceM ?? 0);
    expect(distance).toBeGreaterThan(299_000);
    expect(distance).toBeLessThan(305_000);
  });

  it('says nothing about a day on which the last stay ended with the first second', () => {
    const { fixes, now } = on(5, home, '2027-03-02T20:00:00+03:00').rest(4 * 60);
    fixes.push({ ...home, at: now, accuracy: 10, speed: null, motion: 'still' });
    expect(readTrack(fixes, day(midnight))).toEqual({ line: [], stays: [], moves: [] });
  });
});
