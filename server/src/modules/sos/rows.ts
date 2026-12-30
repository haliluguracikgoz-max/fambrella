import { and, arrayContains, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { LocPoint } from '../../core/shapes.ts';
import { sosAlerts, sosFamilies, type SosFamilyRow, type SosRow } from '../../db/schema/index.ts';

/** An emergency with the families it runs in. */
export interface Emergency {
  sos: SosRow;
  families: SosFamilyRow[];
}

/** Also the key of everything a phone shows of it, so that news takes the place of what it is about. */
export const tagOf = (sosId: string) => `sos:${sosId}`;

export const isOpen = ({ families }: Emergency) => families.some((family) => family.endedAt === null);

/** When it began for somebody who hears of it now: made loud, it is a new alarm for everybody. */
export const beganAt = ({ startedAt, loudAt }: SosRow) => loudAt ?? startedAt;

/**
 * Makes everything about the emergencies of a person happen one after the other: a phone may call twice at the same
 * moment, and an end may overtake its start.
 */
export const inTurn = (ctx: Ctx, userId: string) =>
  ctx.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${tagOf(userId)}, 0))`);

const withFamilies = async (ctx: Ctx, sos: SosRow | undefined): Promise<Emergency | null> =>
  sos
    ? { sos, families: await ctx.db.select().from(sosFamilies).where(eq(sosFamilies.sosId, sos.id)) }
    : null;

export async function load(ctx: Ctx, sosId: string): Promise<Emergency | null> {
  const [sos] = await ctx.db.select().from(sosAlerts).where(eq(sosAlerts.id, sosId));
  return withFamilies(ctx, sos);
}

/** The same, and nobody else changes it before this transaction is over. */
export async function claim(ctx: Ctx, sosId: string): Promise<Emergency | null> {
  const [sos] = await ctx.db.select().from(sosAlerts).where(eq(sosAlerts.id, sosId)).for('update');
  return withFamilies(ctx, sos);
}

/** By its own id, or by one that another device of the person used when it asked for help meanwhile. */
export async function find(ctx: Ctx, userId: string, id: string): Promise<Emergency | null> {
  const isAlias = and(eq(sosAlerts.userId, userId), arrayContains(sosAlerts.otherIds, [id]));
  const [sos] = await ctx.db
    .select()
    .from(sosAlerts)
    .where(or(eq(sosAlerts.id, id), isAlias))
    .for('update');
  return withFamilies(ctx, sos);
}

/** Emergencies in one family, by their ids or all of them. */
export async function inFamily(
  ctx: Ctx,
  familyId: string,
  ids?: string[],
): Promise<{ sos: SosRow; here: SosFamilyRow }[]> {
  if (ids?.length === 0) return [];
  return ctx.db
    .select({ sos: sosAlerts, here: sosFamilies })
    .from(sosFamilies)
    .innerJoin(sosAlerts, eq(sosAlerts.id, sosFamilies.sosId))
    .where(and(eq(sosFamilies.familyId, familyId), ids && inArray(sosAlerts.id, ids)));
}

export const keepPoint = (point: LocPoint) => z.encode(LocPoint, point);
export const pointOf = ({ point }: SosRow): LocPoint | null =>
  point === null ? null : z.decode(LocPoint, point as z.input<typeof LocPoint>);
