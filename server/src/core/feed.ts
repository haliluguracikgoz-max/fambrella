import { and, eq, like, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { feedEntries, members } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { Id, Time } from './shapes.ts';
import { earlier } from './time.ts';

/**
 * What "Akış" lists, by type, with the `data` the app needs to write the line. A module adds its own in its folder:
 *
 *   declare module '../../core/feed.ts' {
 *     interface FeedTypes { 'place.arrived': { placeId: string; placeName: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface FeedTypes {}
export type FeedType = keyof FeedTypes;

/**
 * What concerns everybody in the family. All other types have to name their readers one by one, see "What is in the
 * feed" in `docs/api/core.md`, so nobody can open a dose or a trip to everybody by mistake.
 */
type ForEverybody =
  | `member.${string}`
  | `place.added`
  | `checkin.${'ok' | 'unanswered'}`
  | `sos.${string}`
  | `phone.${string}`
  | `mood.set`
  | `event.${string}`
  | `list.done`
  | `task.done`;

declare module './ws.ts' {
  interface ScreenEvents {
    /** An entry was taken back. */
    'feed.changed': { id: string };
  }
}

export const FeedEntry = z.object({
  id: Id,
  at: Time,
  type: z.string(),
  actorId: Id.nullable(),
  subjectId: Id.nullable(),
  data: z.record(z.string(), z.unknown()),
});
export type FeedEntry = z.output<typeof FeedEntry>;

export interface NewFeedEntry<T extends FeedType> {
  type: T;
  familyId: string;
  /** Who did it, and to whom or about whom. */
  actorId?: string;
  subjectId?: string;
  data: FeedTypes[T];
  /** When it happened, if a phone could tell us only later. Now when left out. */
  at?: Date;
  /**
   * Who may see it at this moment, and later as long as they are in the family. Whoever joins afterwards does not.
   * `docs/api/core.md` "What is in the feed" says it for every type.
   */
  visibleTo: string[] | (T extends ForEverybody ? 'family' : never);
  /**
   * Also for those who are left out of a silent SOS of the subject, who hear nothing new about them otherwise. Only for
   * what must look to them as if the phone had lost its connection, together with `evenFrozen` of the notification.
   */
  evenFrozen?: boolean;
  /** The same key is added once, however often this is called. */
  once?: string;
  /**
   * With `once`: an entry that is already there keeps its place and gets the new `data`. Whoever is named only now
   * sees it from now on, for example the whole family when a question goes one step further.
   */
  update?: boolean;
}

export interface Feed {
  add<T extends FeedType>(entry: NewFeedEntry<T>): Promise<void>;
  /**
   * Takes entries back, for example because a task was opened again: the one with this key and everything below it,
   * so `mood:<member>` also removes `mood:<member>:2027-03-01`.
   */
  remove(familyId: string, onceOrPrefix: string): Promise<void>;
}

export function createFeed(ctx: Ctx): Feed {
  /** Those who could see it before, and those who are named now and were already in the family when it happened. */
  const allReaders = sql`array(
    select ${members.id} from ${members}
    where ${members.id} = any(${feedEntries.visibleTo})
      or (${members.id} = any(excluded.visible_to) and ${members.joinedAt} <= ${feedEntries.at})
  )`;

  return {
    async add({ type, familyId, actorId, subjectId, data, at, visibleTo, evenFrozen, once, update = false }) {
      const now = ctx.clock.now();
      const happenedAt = at ? earlier(at, now) : now;
      const meant = (await ctx.access.family(familyId))
        .filter((member) => visibleTo === 'family' || visibleTo.includes(member.id))
        .filter((member) => member.joinedAt <= happenedAt)
        .map((member) => member.id);
      const readers = subjectId && !evenFrozen ? await ctx.emergencies.mayHear(subjectId, meant) : meant;
      if (readers.length === 0) return;

      const insert = ctx.db.insert(feedEntries).values({
        familyId,
        type,
        at: happenedAt,
        actorId: actorId ?? null,
        subjectId: subjectId ?? null,
        data,
        visibleTo: readers,
        onceKey: once ?? null,
      });
      const target = [feedEntries.familyId, feedEntries.onceKey];
      const [row] = await (
        update && once !== undefined
          ? insert.onConflictDoUpdate({ target, set: { data, visibleTo: allReaders } })
          : insert.onConflictDoNothing()
      ).returning();
      if (!row) return;
      const entry: FeedEntry = {
        id: row.id,
        at: row.at,
        type,
        actorId: row.actorId,
        subjectId: row.subjectId,
        data,
      };
      ctx.ws.toMembers(row.visibleTo, { type: 'feed.added', familyId, data: { entry } });
    },

    async remove(familyId, onceOrPrefix) {
      const below = `${onceOrPrefix.replace(/[\\%_]/g, '\\$&')}:%`;
      const taken = await ctx.db
        .delete(feedEntries)
        .where(
          and(
            eq(feedEntries.familyId, familyId),
            or(eq(feedEntries.onceKey, onceOrPrefix), like(feedEntries.onceKey, below)),
          ),
        )
        .returning({ id: feedEntries.id, visibleTo: feedEntries.visibleTo });
      for (const { id, visibleTo } of taken) {
        ctx.ws.toMembers(visibleTo, { type: 'feed.changed', familyId, data: { id } });
      }
    },
  };
}
