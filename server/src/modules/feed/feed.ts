import { and, arrayOverlaps, desc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { FeedEntry } from '../../core/feed.ts';
import { FAREWELL } from '../../core/privacy.ts';
import { page, readCursor } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { feedEntries, members } from '../../db/schema/index.ts';
import type { FeedPage, FeedQuery } from './shapes.ts';

/** Newest first. Who may see an entry was decided when it was written, so there is nothing left to weigh here. */
export async function readFeed(ctx: Ctx, me: Member, query: FeedQuery): Promise<FeedPage> {
  const person = query.memberId === undefined ? null : await ctx.access.member(me, query.memberId);
  const before = readCursor(query.before);
  const { at, id, subjectId, actorId } = feedEntries;
  const rows = await ctx.db
    .select()
    .from(feedEntries)
    .where(
      and(
        eq(feedEntries.familyId, me.familyId),
        arrayOverlaps(feedEntries.visibleTo, await ctx.emergencies.eyes(me)),
        person ? or(eq(subjectId, person.id), eq(actorId, person.id)) : undefined,
        before ? or(lt(at, before.at), and(eq(at, before.at), lt(id, before.id))) : undefined,
      ),
    )
    .orderBy(desc(at), desc(id))
    .limit(query.limit + 1);
  const shown = page(
    rows,
    query.limit,
    (row) => row,
    (row): FeedEntry => ({ ...row, data: row.data as FeedEntry['data'] }),
  );
  return { ...shown, people: await whoLeft(ctx, shown.items) };
}

async function whoLeft(ctx: Ctx, entries: FeedEntry[]): Promise<FeedPage['people']> {
  const mentioned = entries
    .flatMap(({ actorId, subjectId }) => [actorId, subjectId])
    .filter((id) => id !== null);
  if (mentioned.length === 0) return [];
  return ctx.db
    .select({ id: members.id, name: members.displayName, colorIndex: members.colorIndex })
    .from(members)
    .where(and(inArray(members.id, mentioned), eq(members.status, 'left')));
}

export function register(ctx: Ctx): void {
  ctx.cleanup.add('feed', (now) => {
    const { at, type, subjectId } = feedEntries;
    const farewell = and(eq(type, 'member.left'), isNull(subjectId), lt(at, plus(now, `-${FAREWELL}`)));
    return ctx.db.delete(feedEntries).where(or(lt(at, plus(now, '-90d')), farewell));
  });

  // Only what the person can read in the app as well: a silent SOS stays a secret in this file too.
  ctx.privacy.onExport('feed', async (userId) => {
    const mine = await ctx.access.memberships(userId);
    const ids = mine.map((me) => me.id);
    const eyes = (await Promise.all(mine.map((me) => ctx.emergencies.eyes(me)))).flat();
    if (ids.length === 0) return [];
    return ctx.db
      .select({ at: feedEntries.at, type: feedEntries.type, data: feedEntries.data })
      .from(feedEntries)
      .where(
        and(
          or(inArray(feedEntries.subjectId, ids), inArray(feedEntries.actorId, ids)),
          arrayOverlaps(feedEntries.visibleTo, eyes),
        ),
      )
      .orderBy(desc(feedEntries.at));
  });

  // What is about the person goes with them. What they did for others stays without their name and their words. That
  // they have left stays for a while, otherwise the family would only notice that a person is missing.
  ctx.privacy.onDelete('feed', async (userId) => {
    const mine = ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    const { subjectId, actorId } = feedEntries;
    const aboutThem = or(inArray(subjectId, mine), and(inArray(actorId, mine), isNull(subjectId)));
    await ctx.db.delete(feedEntries).where(and(ne(feedEntries.type, 'member.left'), aboutThem));
    await ctx.db
      .update(feedEntries)
      .set({ data: sql`${feedEntries.data} || '{"message": null}'` })
      .where(and(inArray(actorId, mine), sql`${feedEntries.data} ? 'message'`));
  });
}
