import { and, asc, eq, exists, inArray, isNull, lt, not, or, type SQL } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { eventMembers, events, members } from '../../db/schema/index.ts';
import { bury } from './store.ts';

/** Long enough for a phone that was offline for a holiday to send its last request. */
const KEEP_DELETED = '30d';

/** The events in which these members take part and nobody else: their own appointments. */
async function theirsAlone(ctx: Ctx, memberIds: string[]): Promise<{ id: string }[]> {
  if (memberIds.length === 0) return [];
  const theirs = inArray(eventMembers.memberId, memberIds);
  const takesPart = (who: SQL) =>
    exists(
      ctx.db
        .select({ id: eventMembers.memberId })
        .from(eventMembers)
        .where(and(eq(eventMembers.eventId, events.id), who)),
    );
  return ctx.db
    .select({ id: events.id })
    .from(events)
    .where(and(isNull(events.deletedAt), takesPart(theirs), not(takesPart(not(theirs)))));
}

export function register(ctx: Ctx): void {
  // Their own appointments go with them. In everything else they are simply no longer named.
  ctx.bus.on('member.left', async ({ familyId, memberId }) => {
    const alone = await theirsAlone(ctx, [memberId]);
    await ctx.db.transaction(async () => {
      for (const { id } of alone) await bury(ctx, id);
      await ctx.db.delete(eventMembers).where(eq(eventMembers.memberId, memberId));
    });
    const family = (await ctx.access.family(familyId)).map((member) => member.id);
    for (const { id } of alone) {
      ctx.ws.toMembers(family, { type: 'calendar.changed', familyId, data: { eventId: id } });
    }
  });

  const membershipsOf = async (userId: string) =>
    (await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId))).map(
      ({ id }) => id,
    );

  ctx.privacy.onDelete('events', async (userId) => {
    const alone = await theirsAlone(ctx, await membershipsOf(userId));
    if (alone.length === 0) return;
    await ctx.db.delete(events).where(
      inArray(
        events.id,
        alone.map(({ id }) => id),
      ),
    );
  });

  ctx.privacy.onExport('events', async (userId) => {
    const mine = await membershipsOf(userId);
    if (mine.length === 0) return [];
    const takesPart = ctx.db
      .select({ id: eventMembers.eventId })
      .from(eventMembers)
      .where(inArray(eventMembers.memberId, mine));
    const { title, kind, allDay, startsAt, endsAt, timezone, place, notes, repeatEvery, repeatUntil } =
      events;
    return ctx.db
      .select({ title, kind, allDay, startsAt, endsAt, timezone, place, notes, repeatEvery, repeatUntil })
      .from(events)
      .where(
        and(isNull(events.deletedAt), or(inArray(events.createdBy, mine), inArray(events.id, takesPart))),
      )
      .orderBy(asc(events.startsAt));
  });

  ctx.cleanup.add('events', (now) =>
    ctx.db.delete(events).where(lt(events.deletedAt, plus(now, `-${KEEP_DELETED}`))),
  );
}
