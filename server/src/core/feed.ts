import { and, eq, like, or } from 'drizzle-orm';
import { z } from 'zod';
import { feedEntries } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { isPart } from './readers.ts';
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
   * so `mood:<member>` also removes `mood:<member>:2027-03-01`. Whoever is left out of a silent SOS of the subject
   * keeps them, unless `evenFrozen`.
   */
  remove(familyId: string, onceOrPrefix: string, options?: { evenFrozen?: boolean }): Promise<void>;
}

type Row = typeof feedEntries.$inferSelect;

/**
 * Whoever is left out of a silent SOS must not notice that an entry changes or goes: a phone that has lost its
 * connection takes nothing back. They keep the row as it was (`keptOf`) until they hear of it again.
 */
export function createFeed(ctx: Ctx): Feed {
  /** These readers lose the entry. The others keep it as it is, and it no longer goes by its key. */
  const takeFrom = async (row: Row, memberIds: string[]) => {
    const { left, lost } = await ctx.emergencies.replace(row.subjectId, row.visibleTo, memberIds);
    if (lost.length === 0 && row.onceKey === null) return;
    const isRow = eq(feedEntries.id, row.id);
    const kept = { visibleTo: left, onceKey: null, keptOf: row.onceKey ?? row.keptOf };
    await (left.length === 0
      ? ctx.db.delete(feedEntries).where(isRow)
      : ctx.db.update(feedEntries).set(kept).where(isRow));
    ctx.ws.toMembers(lost, {
      type: 'feed.changed',
      familyId: row.familyId,
      data: { id: row.id },
    });
  };

  /** What readers of the new version had kept until now. */
  const forgetOlder = async ({ familyId, onceKey, visibleTo }: Row) => {
    if (onceKey === null) return;
    const older = await ctx.db
      .select()
      .from(feedEntries)
      .where(and(eq(feedEntries.familyId, familyId), eq(feedEntries.keptOf, onceKey)))
      .for('update');
    for (const row of older) await takeFrom(row, visibleTo);
  };

  return {
    async add({ type, familyId, actorId, subjectId, data, at, visibleTo, evenFrozen, once, update = false }) {
      const now = ctx.clock.now();
      const happenedAt = at ? earlier(at, now) : now;
      const family = await ctx.access.family(familyId);
      const mayHear = async (memberIds: string[]) =>
        subjectId && !evenFrozen ? ctx.emergencies.readers(subjectId, memberIds, happenedAt) : memberIds;
      /** Nobody sees what happened before they joined. */
      const readersAt = async (moment: Date) => {
        const there = family
          .filter((member) => visibleTo === 'family' || visibleTo.includes(member.id))
          .filter((member) => member.joinedAt <= moment)
          .map((member) => member.id);
        return [...(await mayHear(there)), ...(visibleTo === 'family' ? [] : visibleTo.filter(isPart))];
      };

      /** The entry that is already there keeps its place and gets the new data, for everybody who hears of it. */
      const change = async (key: string): Promise<Row | undefined> => {
        const isIt = and(eq(feedEntries.familyId, familyId), eq(feedEntries.onceKey, key));
        const [old] = await ctx.db.select().from(feedEntries).where(isIt).for('update');
        if (!old) return undefined;
        const hear = await mayHear(old.visibleTo);
        const newer = { data, visibleTo: [...new Set([...hear, ...(await readersAt(old.at))])] };
        const { id, ...rest } = old;
        if (old.visibleTo.every((reader) => hear.includes(reader))) {
          const isRow = eq(feedEntries.id, id);
          const [changed] = await ctx.db.update(feedEntries).set(newer).where(isRow).returning();
          return changed;
        }
        await takeFrom(old, hear);
        const [another] = await ctx.db
          .insert(feedEntries)
          .values({ ...rest, ...newer })
          .returning();
        return another;
      };

      const readers = await readersAt(happenedAt);
      if (readers.length === 0) return;
      await ctx.db.transaction(async (tx) => {
        const [added] = await tx
          .insert(feedEntries)
          .values({
            familyId,
            type,
            at: happenedAt,
            actorId: actorId ?? null,
            subjectId: subjectId ?? null,
            data,
            visibleTo: readers,
            onceKey: once ?? null,
          })
          .onConflictDoNothing()
          .returning();
        const row = added ?? (update && once !== undefined ? await change(once) : undefined);
        if (!row) return;
        await forgetOlder(row);
        const entry: FeedEntry = {
          id: row.id,
          at: row.at,
          type,
          actorId: row.actorId,
          subjectId: row.subjectId,
          data,
        };
        ctx.ws.toMembers(row.visibleTo, { type: 'feed.added', familyId, data: { entry } });
      });
    },

    remove: (familyId, onceOrPrefix, { evenFrozen = false } = {}) =>
      ctx.db.transaction(async (tx) => {
        const below = `${onceOrPrefix.replace(/[\\%_]/g, '\\$&')}:%`;
        const keys = [feedEntries.onceKey, feedEntries.keptOf];
        const rows = await tx
          .select()
          .from(feedEntries)
          .where(
            and(
              eq(feedEntries.familyId, familyId),
              or(...keys.flatMap((key) => [eq(key, onceOrPrefix), like(key, below)])),
            ),
          )
          .for('update');
        for (const row of rows) {
          const { subjectId, visibleTo } = row;
          const hear =
            subjectId && !evenFrozen ? await ctx.emergencies.readers(subjectId, visibleTo) : visibleTo;
          await takeFrom(row, hear);
        }
      }),
  };
}
