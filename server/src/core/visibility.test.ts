import { expect, test } from 'vitest';
import type { ShareMode } from '../db/schema/index.ts';
import { createKit, type Json, type TestMember } from '../testing/kit.ts';
import { silentSos } from '../testing/later.ts';
import { RADIUS_M, STEP_MS } from './circle.ts';
import type { ShareChange, View } from './sight.ts';

// The rules of who sees whom, once more in a few lines that are easy to check, and compared with what the server
// answers after everything that can happen on random days.

const kit = await createKit();
const { ctx, clock } = kit;

const RUNS = 8;
const STEPS = 60;
const MODES: ShareMode[] = ['off', 'approximate', 'precise'];
const MINUTE = 60_000;

/** Repeatable chance: the seed is in the name of a run that fails. */
const chanceOf = (seed: number) => {
  let state = seed * 7919 + 1;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
  return {
    next,
    below: (max: number) => Math.floor(next() * max),
    one: <T>(of: T[]) => of[Math.floor(next() * of.length)]!,
  };
};

/** How one person shares with another, with everything that was ever chosen. */
class Direction {
  private readonly changes: {
    from: number;
    mode: ShareMode;
    temp: { mode: ShareMode; until: number } | null;
  }[];
  constructor(from: number) {
    this.changes = [{ from, mode: 'precise', temp: null }];
  }
  change(from: number, { mode, temp }: ShareChange) {
    const old = this.changes.at(-1)!;
    this.changes.push({
      from,
      mode: mode ?? old.mode,
      temp: temp ? { mode: temp.mode, until: temp.until.getTime() } : null,
    });
  }
  at(moment: number): ShareMode {
    const last = this.changes.findLast(({ from }) => from <= moment);
    if (!last) return 'off';
    return last.temp && moment < last.temp.until ? last.temp.mode : last.mode;
  }
}

interface Viewer {
  who: TestMember;
  /** From the person to them, and back. */
  shown: Direction;
  back: Direction;
}
interface Silence {
  from: number;
  until: number;
  helpers: Viewer[];
}
interface Spot {
  /** Stands in the altitude, so that every point can be recognized. */
  number: number;
  at: number;
  arrivedAt: number;
}

for (const seed of Array.from({ length: RUNS }, (_, i) => i + 1)) {
  test(
    `random day ${seed}: nobody sees more than the rules say, and nobody less`,
    { timeout: 120_000 },
    async () => {
      const chance = chanceOf(seed);
      const { ayse, mehmet, can } = await kit.family({
        members: { ayse: 'owner', mehmet: 'adult', can: 'adult' },
      });
      const now = () => clock.now().getTime();
      const viewers: Viewer[] = [ayse, mehmet].map((who) => ({
        who,
        shown: new Direction(now()),
        back: new Direction(now()),
      }));
      const silences: Silence[] = [];
      let endSos: (() => Promise<void>) | null = null;
      const spots: Spot[] = [];
      let place = { lat: 41, lng: 29 };
      /** Not empty while the phone has no connection. */
      let queue: Json[] | null = null;
      const log: string[] = [];

      /** What the rules say about a moment. */
      const viewAt = (viewer: Viewer, moment: number): View => {
        const isHelping = silences.some(
          ({ from, until, helpers }) => helpers.includes(viewer) && from <= moment && moment < until,
        );
        const [shown, back] = [viewer.shown.at(moment), viewer.back.at(moment)];
        const isMutual = shown !== 'off' && back !== 'off';
        if (isHelping || (isMutual && shown === 'precise')) return 'precise';
        return isMutual ? 'approximate' : 'none';
      };
      /** Their connection to the phone is gone while a silent SOS goes on that they do not know of. */
      const isCutOff = (viewer: Viewer, moment: number) =>
        silences.some(
          ({ from, until, helpers }) => !helpers.includes(viewer) && from <= moment && moment < until,
        );
      const mayHave = (viewer: Viewer, { at, arrivedAt }: Spot) =>
        viewAt(viewer, at) === 'precise' && !isCutOff(viewer, at) && !isCutOff(viewer, arrivedAt);

      const walk = async () => {
        place = {
          lat: place.lat + (chance.next() - 0.5) * 0.04,
          lng: place.lng + (chance.next() - 0.5) * 0.05,
        };
        const number = 1 + spots.length;
        const point = { ...place, at: clock.now(), altitude: number };
        spots.push({ number, at: now(), arrivedAt: queue ? Number.POSITIVE_INFINITY : now() });
        log.push(`point ${number}${queue ? ' without a connection' : ''}`);
        if (queue) return void queue.push(point);
        await can.phone.at(point, point);
      };
      const connect = async () => {
        if (!queue) {
          queue = [];
          return void log.push('the connection is gone');
        }
        const points = queue.map((point) => ({
          accuracy: 10,
          speed: null,
          heading: null,
          motion: 'walking',
          source: 'moving',
          mock: false,
          ...point,
        }));
        queue = null;
        for (const spot of spots) spot.arrivedAt = Math.min(spot.arrivedAt, now());
        log.push('the connection is back');
        if (points.length > 0) await can.phone.post('/locations', { points, battery: null });
      };
      const choose = async () => {
        const viewer = chance.one(viewers);
        const [me, other, direction] =
          chance.next() < 0.6
            ? ([can, viewer.who, viewer.shown] as const)
            : ([viewer.who, can, viewer.back] as const);
        const change: ShareChange = {};
        if (chance.next() < 0.7) change.mode = chance.one(MODES);
        if (change.mode === undefined || chance.next() < 0.3)
          change.temp = { mode: chance.one(MODES), until: new Date(now() + (5 + chance.below(90)) * MINUTE) };
        direction.change(now(), change);
        log.push(`${me.name} shares with ${other.name}: ${JSON.stringify(change)}`);
        await me.share([other], change);
      };
      const sos = async () => {
        if (endSos) {
          silences.at(-1)!.until = now();
          log.push('the silent SOS is over');
          await endSos();
          return void (endSos = null);
        }
        if (queue) return;
        const helpers = viewers.filter(() => chance.next() < 0.5);
        if (helpers.length === 0) return;
        silences.push({ from: now(), until: Number.POSITIVE_INFINITY, helpers });
        log.push(`silent SOS to ${helpers.map(({ who }) => who.name).join(', ')}`);
        endSos = await silentSos(
          kit,
          can,
          helpers.map(({ who }) => who),
        );
      };

      const check = async (viewer: Viewer) => {
        const { who } = viewer;
        const [me, him] = [await who.me(), await can.me()];
        const trail = await ctx.positions.trail(me, him, new Date(0), new Date(now() + 1));
        const seen = trail.map(({ altitude }) => altitude);
        const allowed = spots.filter((spot) => mayHave(viewer, spot));
        // What came late may be missing: the server remembers only how somebody shares now, and since when.
        const certain = allowed.filter(({ at, arrivedAt }) => at === arrivedAt);
        const numbers = (some: Spot[]) => some.map(({ number }) => number);
        expect(numbers(allowed)).toEqual(expect.arrayContaining(seen));
        expect(seen).toEqual(expect.arrayContaining(numbers(certain)));

        const { items, hidden } = await who.get('/locations');
        const item = items.find(({ memberId }: Json) => memberId === can.id);
        const reason = hidden.find(({ memberId }: Json) => memberId === can.id)?.reason;
        const view = viewAt(viewer, now());
        if (view === 'none') {
          expect([item, reason]).toEqual([undefined, viewer.back.at(now()) === 'off' ? 'me' : 'them']);
        } else if (!item) {
          expect(reason).toBe('no_data');
          if (view === 'precise') expect(seen).toEqual([]);
        } else if (view === 'precise') {
          expect([item.approximate, item.point.altitude]).toEqual([false, seen.at(-1)]);
        } else {
          expect(item).toMatchObject({ approximate: true, radiusM: RADIUS_M, point: { altitude: null } });
          expect(Date.parse(item.point.at) % STEP_MS).toBe(0);
        }
      };

      for (let step = 0; step < STEPS; step += 1) {
        const what = chance.next();
        if (what < 0.45) await walk();
        else if (what < 0.72) await choose();
        else if (what < 0.86) {
          const minutes = 1 + chance.below(40);
          log.push(`${minutes} minutes later`);
          await clock.advance(`${minutes}m`);
        } else if (what < 0.94) await connect();
        else await sos();
        await clock.advance('1s');
        for (const viewer of viewers) {
          try {
            await check(viewer);
          } catch (error) {
            throw new Error(`After this ${viewer.who.name} sees something wrong:\n${log.join('\n')}`, {
              cause: error,
            });
          }
        }
      }
      if (endSos) await sos();
    },
  );
}
