import { z } from 'zod';
import { feedEntries } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { Id, Time } from './shapes.ts';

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
  /** When it happened, if a phone told of it late. Now when left out. */
  at?: Date;
  /**
   * Who may see it at this moment, and later as long as they are in the family. Whoever joins afterwards does not.
   * `docs/api/core.md` "What is in the feed" says it for every type.
   */
  visibleTo: 'family' | string[];
  /**
   * Also for those who are left out of a silent SOS of the subject, who hear nothing new about them otherwise. Only for
   * what must look to them as if the phone had lost its connection, together with `evenFrozen` of the notification.
   */
  evenFrozen?: boolean;
  /** The same key is added once, however often this is called. */
  once?: string;
  /** With `once`: an entry that is already there keeps its place and gets the new `data`. */
  update?: boolean;
}

export interface Feed {
  add<T extends FeedType>(entry: NewFeedEntry<T>): Promise<void>;
}

export function createFeed(ctx: Ctx): Feed {
  return {
    async add({ type, familyId, actorId, subjectId, data, at, visibleTo, evenFrozen, once, update = false }) {
      const meant =
        visibleTo === 'family' ? (await ctx.access.family(familyId)).map((member) => member.id) : visibleTo;
      const readers = subjectId && !evenFrozen ? await ctx.emergencies.mayHear(subjectId, meant) : meant;
      const insert = ctx.db.insert(feedEntries).values({
        familyId,
        type,
        at: at ?? ctx.clock.now(),
        actorId: actorId ?? null,
        subjectId: subjectId ?? null,
        data,
        visibleTo: readers,
        onceKey: once ?? null,
      });
      const target = [feedEntries.familyId, feedEntries.onceKey];
      const [row] = await (
        update && once !== undefined
          ? insert.onConflictDoUpdate({ target, set: { data } })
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
  };
}
