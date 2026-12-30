import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { metresBetween } from '../../core/geo.ts';
import type { Text } from '../../core/i18n.ts';
import type { Point } from '../../core/shapes.ts';
import { places } from '../../db/schema/index.ts';

/** Where a point lies, seen by one family. */
export interface Where {
  /** The name of the place it lies in. */
  place: string | null;
  /** The distance to the nearest home when it lies in no place. */
  fromHomeM: number | null;
}

export async function whereIs(ctx: Ctx, familyId: string, point: Point | null): Promise<Where> {
  if (!point) return { place: null, fromHomeM: null };
  const all = await ctx.db.select().from(places).where(eq(places.familyId, familyId));
  const near = all
    .map(({ name, kind, radiusM, lat, lng }) => ({
      name,
      kind,
      radiusM,
      metres: metresBetween({ lat, lng }, point),
    }))
    .sort((a, b) => a.metres - b.metres);
  const place = near.find(({ metres, radiusM }) => metres <= radiusM);
  if (place) return { place: place.name, fromHomeM: null };
  return { place: null, fromHomeM: near.find(({ kind }) => kind === 'home')?.metres ?? null };
}

/** "Okul", "Evden 1,2 km". Null when there is nothing to say. */
export function whereText({ place, fromHomeM }: Where): Text | null {
  if (place !== null) return { key: 'sos.atPlace', params: { place } };
  if (fromHomeM === null) return null;
  const tens = Math.round(fromHomeM / 10) * 10;
  const km = fromHomeM / 1000;
  const distance: Text =
    tens < 1000
      ? { key: 'sos.metres', params: { n: tens } }
      : { key: 'sos.kilometres', params: { n: km < 10 ? Math.round(km * 10) / 10 : Math.round(km) } };
  return { key: 'sos.fromHome', params: { distance } };
}
