import { describe, expect, test } from 'vitest';
import { moveCircle, RADIUS_M, STEP_MS, type Circle } from '../../core/circle.ts';
import { metresBetween } from '../../core/geo.ts';
import type { Point } from '../../core/shapes.ts';
import { beside } from '../history/recording.ts';

// Somebody who sees only the area must not be able to work out more, however long they watch and whatever they compare.

const home = { lat: 40.9836, lng: 29.0268 };
const people = Array.from({ length: 200 }, (_, i) => `person ${i}`);

/** What others see while somebody is at these spots, one after the other. */
function watch(secret: string, spots: Point[]) {
  let circle: Circle | null = null;
  return spots.map((spot, i) => {
    circle = moveCircle(secret, circle, { ...spot, at: new Date((i + 1) * STEP_MS) });
    return { spot, circle };
  });
}
const middle = ({ lat, lng }: Point) => `${lat} ${lng}`;
/** Repeatable chance. */
const chance = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
};

describe('somebody who is seen only as a circle', () => {
  test('is always inside it', () => {
    for (const [i, secret] of people.entries()) {
      const next = chance(i + 1);
      let here = home;
      const way = Array.from({ length: 60 }, () => {
        here = beside(here, (next() - 0.5) * 1200, (next() - 0.5) * 1200);
        return here;
      });
      for (const { spot, circle } of watch(secret, way)) {
        expect(metresBetween(spot, circle)).toBeLessThanOrEqual(RADIUS_M);
      }
    }
  });

  test('is not more likely in the middle than anywhere else', () => {
    const away = people.map((secret) => {
      const [seen] = watch(secret, [home]);
      return metresBetween(home, seen!.circle);
    });
    // Spread evenly over a square of 1500 m, one in thirty people is within 150 m of its middle, and half are further
    // away than about 580 m.
    expect(away.filter((metres) => metres < 150).length).toBeLessThan(people.length / 12);
    expect(away.filter((metres) => metres > 580).length).toBeGreaterThan(people.length / 3);
  });

  test('gives nothing more away by moving about, however often others look', () => {
    for (const secret of people) {
      const next = chance(5);
      const around = Array.from({ length: 200 }, () =>
        beside(home, (next() - 0.5) * 300, (next() - 0.5) * 300),
      );
      const middles = new Set(watch(secret, around).map(({ circle }) => middle(circle)));
      // At most the four squares that can meet near home, and never one that follows the steps.
      expect(middles.size).toBeLessThanOrEqual(4);
    }
  });

  test('does not flicker at an edge, and a change does not say where exactly they are', () => {
    const late: number[] = [];
    for (const secret of people.slice(0, 60)) {
      // East in steps of 10 m, until the circle moves, and on until it moves again.
      const way = watch(
        secret,
        Array.from({ length: 420 }, (_, i) => beside(home, i * 10, 0)),
      );
      const changes = way.filter(({ circle }, i) => i > 0 && middle(circle) !== middle(way[i - 1]!.circle));
      expect(changes.length).toBeGreaterThanOrEqual(1);
      expect(changes.length).toBeLessThanOrEqual(4);
      for (const { spot, circle } of changes) {
        // How far they are past the edge between the two squares, which is half a square west of the new middle.
        const east =
          metresBetween({ lat: circle.lat, lng: spot.lng }, circle) * Math.sign(spot.lng - circle.lng);
        late.push(east + 750);
      }
    }
    expect(Math.min(...late)).toBeGreaterThanOrEqual(95);
    expect(Math.max(...late)).toBeLessThanOrEqual(315);
    // Different at every edge: nobody can subtract it.
    expect(new Set(late.map((metres) => Math.round(metres / 20))).size).toBeGreaterThanOrEqual(8);
  });

  test('moves at most once in five minutes, whatever they do', () => {
    const at = (ms: number) => new Date(1_800_000_000_000 + ms);
    const first = moveCircle('secret', null, { ...home, at: at(0) });
    const far = beside(home, 9000, 0);
    const soon = moveCircle('secret', first, { ...far, at: at(STEP_MS - 1) });
    expect(middle(soon)).toBe(middle(first));
    const later = moveCircle('secret', soon, { ...far, at: at(STEP_MS) });
    expect(middle(later)).not.toBe(middle(first));
  });
});
