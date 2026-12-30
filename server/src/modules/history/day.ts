import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { addDays, localDay, plus, startOfDay } from '../../core/time.ts';
import { places as placeTable } from '../../db/schema/index.ts';
import type { HistoryDay } from './shapes.ts';
import { readTrack } from './track.ts';

/** So much of the days around it is read too, to understand the first and the last hour. It is not shown. */
const AROUND = '3h';

/** Where a person was on a day of the reader's time zone, as far as the reader could see it at the time. */
export async function dayOf(ctx: Ctx, me: Member, person: Member, day: string): Promise<HistoryDay> {
  const zone = me.timezone;
  const today = localDay(ctx.clock.now(), zone);
  const { limits } = await ctx.plan.of(me.familyId);
  const keptFrom = addDays(today, 1 - limits.historyDays);
  const first = await ctx.positions.earliest(me, person, startOfDay(keptFrom, zone));
  const availableFrom = first ? localDay(first, zone) : today;
  if (day < availableFrom || day > today) {
    return { day, points: [], stays: [], moves: [], availableFrom, limitedByPlan: day < keptFrom };
  }

  const from = startOfDay(day, zone);
  const to = startOfDay(addDays(day, 1), zone);
  const fixes = await ctx.positions.trail(me, person, plus(from, `-${AROUND}`), plus(to, AROUND));
  const places = await ctx.db.select().from(placeTable).where(eq(placeTable.familyId, me.familyId));
  const { line, stays, moves } = readTrack(fixes, { from, to, spots: places });
  const placeOf = (id: string | null) => {
    const place = places.find((one) => one.id === id);
    return place ? { id: place.id, name: place.name, kind: place.kind } : null;
  };
  return {
    day,
    points: line.map(({ at, lat, lng, accuracy }) => [
      seconds(at),
      aMetre(lat),
      aMetre(lng),
      Math.round(accuracy),
    ]),
    stays: stays.map(({ from: since, to: until, lat, lng, placeId }) => ({
      from: aSecond(since),
      to: aSecond(until),
      lat: aMetre(lat),
      lng: aMetre(lng),
      place: placeOf(placeId),
    })),
    moves: moves.map((move) => ({ ...move, from: aSecond(move.from), to: aSecond(move.to) })),
    availableFrom,
    limitedByPlan: false,
  };
}

/** Every time in the same way, so that a stay in the list and its point on the line have the same one. */
const seconds = (at: Date) => Math.round(at.getTime() / 1000);
const aSecond = (at: Date) => new Date(seconds(at) * 1000);
/** Degrees to about a metre. More would only be noise and longer answers. */
const aMetre = (degrees: number) => Math.round(degrees * 1e5) / 1e5;
