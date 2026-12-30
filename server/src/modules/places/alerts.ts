import { and, eq, inArray } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { placeAlerts, places } from '../../db/schema/index.ts';
import { placeOf } from './places.ts';
import type { Alerts, Wishes } from './shapes.ts';

/** What the caller wants to hear, and who hears of the caller. */
export async function alertsOf(ctx: Ctx, me: Member): Promise<Alerts> {
  const items = await ctx.db
    .select({
      placeId: placeAlerts.placeId,
      memberId: placeAlerts.memberId,
      onArrive: placeAlerts.onArrive,
      onLeave: placeAlerts.onLeave,
    })
    .from(placeAlerts)
    .innerJoin(places, eq(places.id, placeAlerts.placeId))
    .where(and(eq(placeAlerts.listenerId, me.id), eq(places.familyId, me.familyId)));

  const about = await ctx.db
    .select({
      placeId: placeAlerts.placeId,
      fromMemberId: placeAlerts.listenerId,
      onArrive: placeAlerts.onArrive,
      onLeave: placeAlerts.onLeave,
    })
    .from(placeAlerts)
    .innerJoin(places, eq(places.id, placeAlerts.placeId))
    .where(and(eq(placeAlerts.memberId, me.id), eq(places.familyId, me.familyId)));
  const hearing = new Set<string>();
  for (const listener of await ctx.access.family(me.familyId)) {
    if (!about.some(({ fromMemberId }) => fromMemberId === listener.id)) continue;
    const { view, secret } = await ctx.shares.sight(listener, me);
    // That somebody sees them only because of a silent SOS must not be read on this phone.
    if (view === 'precise' && !secret) hearing.add(listener.id);
  }
  return { items, aboutMe: about.filter(({ fromMemberId }) => hearing.has(fromMemberId)) };
}

/** The wishes of the caller for this place are these from now on, and no others. */
export async function setAlerts(ctx: Ctx, me: Member, placeId: string, { items }: Wishes): Promise<Wishes> {
  const place = await placeOf(ctx, me, placeId);
  const wanted = new Map(
    items.filter((one) => one.onArrive || one.onLeave).map((one) => [one.memberId, one]),
  );
  if (wanted.has(me.id)) throw new AppError('invalid_request');
  await ctx.access.members(me, [...wanted.keys()]);
  await ctx.db.transaction(async (tx) => {
    const mine = and(eq(placeAlerts.placeId, place.id), eq(placeAlerts.listenerId, me.id));
    // Two taps in a row may come at the same time.
    await tx.select().from(places).where(eq(places.id, place.id)).for('key share');
    const old = await tx
      .select({ memberId: placeAlerts.memberId })
      .from(placeAlerts)
      .where(mine)
      .for('update');
    const gone = old.map(({ memberId }) => memberId).filter((id) => !wanted.has(id));
    if (gone.length > 0) await tx.delete(placeAlerts).where(and(mine, inArray(placeAlerts.memberId, gone)));
    for (const wish of wanted.values()) {
      const { memberId, onArrive, onLeave } = wish;
      await tx
        .insert(placeAlerts)
        .values({ placeId: place.id, listenerId: me.id, memberId, onArrive, onLeave })
        .onConflictDoUpdate({
          target: [placeAlerts.placeId, placeAlerts.listenerId, placeAlerts.memberId],
          set: { onArrive, onLeave },
        });
    }
  });
  return { items: [...wanted.values()] };
}
