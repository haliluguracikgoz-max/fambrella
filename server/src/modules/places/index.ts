import { and, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import {
  members,
  placeAlerts,
  placeBeliefs,
  placeEvents,
  placeProgress,
  places as table,
  placeVisits,
} from '../../db/schema/index.ts';
import { lookAtPositions as lookAtTrip } from '../trips/progress.ts';
import { MEMORY, standStill } from './pictures.ts';
import { geofences, whereabouts } from './places.ts';
import { routes } from './routes.ts';
import { lookAtCrossing, lookAtPositions, loseSight, settleVisit } from './visits.ts';

/** Home, school, work: arrivals and departures. How somebody arrives is in `stay.ts`, who hears of it in `news.ts`. */
export const places: FbModule = {
  name: 'places',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};

function register(ctx: Ctx): void {
  ctx.bus.on('location.received', async (event) => {
    for (const member of event.members) {
      // An arrival ends the view of whoever may see somebody only on the way, so first of all the trip.
      await lookAtTrip(ctx, member, event.points);
      // Where somebody crossed an edge says only together with the crossing whether they come or go.
      if (!event.ofCrossing) await lookAtPositions(ctx, member);
    }
  });
  ctx.bus.on('device.geofence', (event) => lookAtCrossing(ctx, event));
  ctx.jobs.handle('place.settle', (payload) => settleVisit(ctx, payload));

  ctx.bus.on('share.changed', async ({ familyId, memberIds }) => {
    for (const member of await ctx.access.family(familyId)) {
      if (memberIds.includes(member.id)) await loseSight(ctx, member);
    }
  });
  ctx.bus.on('silence.began', (silence) => standStill(ctx, silence));
  ctx.bus.on('member.left', ({ memberId }) => forgetMember(ctx, memberId));

  ctx.presence.contribute('places', (them) => whereabouts(ctx, them));
  ctx.deviceConfig.contribute('geofences', (owner) => geofences(ctx, owner.members));

  ctx.cleanup.add('places', async (now) => {
    await ctx.db.delete(placeEvents).where(lt(placeEvents.at, plus(now, '-90d')));
    const passedBy = and(isNull(placeVisits.confirmedAt), lt(placeVisits.leftAt, plus(now, '-2d')));
    const longAgo = lt(placeVisits.leftAt, plus(now, '-90d'));
    await ctx.db.delete(placeVisits).where(or(passedBy, longAgo));
  });

  ctx.privacy.onExport('places', async (userId) => {
    const mine = await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    const ids = mine.map(({ id }) => id);
    if (ids.length === 0) return { created: [], visits: [] };
    return {
      created: await ctx.db
        .select({
          name: table.name,
          kind: table.kind,
          lat: table.lat,
          lng: table.lng,
          radiusM: table.radiusM,
        })
        .from(table)
        .where(inArray(table.createdBy, ids))
        .orderBy(table.createdAt, table.name),
      visits: await visitsOf(ctx, userId, ids),
    };
  });
}

/** For the file they can download. What a silent SOS hides from the device that asks is not in it either. */
async function visitsOf(ctx: Ctx, userId: string, ids: string[]) {
  const visits = await ctx.db
    .select({
      memberId: placeVisits.memberId,
      place: table.name,
      from: placeVisits.enteredAt,
      to: placeVisits.leftAt,
    })
    .from(placeVisits)
    .innerJoin(table, eq(table.id, placeVisits.placeId))
    .where(and(inArray(placeVisits.memberId, ids), isNotNull(placeVisits.confirmedAt)))
    .orderBy(placeVisits.enteredAt);
  const hidden = await ctx.emergencies.hiddenHere(userId);
  const silenceAt = (at: Date) =>
    hidden.find(({ from, until }) => at >= from && (until === null || at < until));
  const here = await ctx.access.memberships(userId);
  /** As everywhere else on this device: they were gone with the first position after the silence. */
  const seenAway = async (memberId: string, until: Date | null): Promise<Date | null> => {
    const me = here.find(({ id }) => id === memberId);
    if (!me || !until) return until;
    const [first] = await ctx.positions.trail(me, me, until);
    // Later the positions of that time are gone.
    return first?.at ?? (until < plus(ctx.clock.now(), `-${MEMORY}`) ? until : null);
  };
  const seen = [];
  for (const { memberId, to, ...visit } of visits) {
    if (silenceAt(visit.from)) continue;
    const silence = to && silenceAt(to);
    seen.push({ ...visit, to: silence ? await seenAway(memberId, silence.until) : to });
  }
  return seen;
}

/** Whoever left takes along where they were, what they wanted to hear and what others wanted to hear of them. */
async function forgetMember(ctx: Ctx, memberId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await tx
      .delete(placeAlerts)
      .where(or(eq(placeAlerts.listenerId, memberId), eq(placeAlerts.memberId, memberId)));
    await tx.delete(placeEvents).where(eq(placeEvents.memberId, memberId));
    await tx.delete(placeVisits).where(eq(placeVisits.memberId, memberId));
    await tx.delete(placeProgress).where(eq(placeProgress.memberId, memberId));
    await tx
      .delete(placeBeliefs)
      .where(or(eq(placeBeliefs.memberId, memberId), eq(placeBeliefs.viewerId, memberId)));
  });
}
