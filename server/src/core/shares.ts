import { and, eq, gt, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { grants as grantTable, members, positions, shares as shareTable, users } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import { changeSetting, sightAt, type Pair, type Setting, type ShareChange, type Sight } from './sight.ts';
import { plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    'share.expire': { ownerId: string; viewerId: string };
    'grant.expire': { subjectId: string };
  }
}

/** Somebody who may be able to see a person, and the rule for any moment. */
export interface Watcher {
  familyId: string;
  /** The person being seen, as a member of that family. */
  subjectId: string;
  viewer: Member;
  sightAt(at: Date): Sight;
}

export interface Shares {
  sight(viewer: Member, subject: Member, at?: Date): Promise<Sight>;
  /** By member id of the subject. */
  sights(viewer: Member, subjects: Member[], at?: Date): Promise<Map<string, Sight>>;
  /** Everybody in every family of the person, except themselves. */
  audience(userId: string): Promise<Watcher[]>;
  /** The stored settings of both directions with everybody else, by member id of the other. */
  settings(me: Member): Promise<Map<string, { mine: Setting; theirs: Setting }>>;
  /** Changes how `me` shares with the others. Throws `forbidden` while an admin keeps it on. */
  change(me: Member, others: Member[], change: ShareChange): Promise<void>;
  /** Tells phones and screens that these members see more or less than before. */
  announce(memberIds: string[]): Promise<void>;
}

/** Exact visibility for a while, whatever the switches say. Every reason stands alone: `sos:<id>`, `trip:<id>`. */
export interface Grants {
  /**
   * Opens the position of `subjectId` to the viewers until `until`. The same reason again changes the end. With
   * `from` in the past, what was recorded since then is opened too, for "last known position".
   */
  give(grant: {
    subjectId: string;
    viewerIds: string[];
    reason: string;
    until: Date;
    from?: Date;
  }): Promise<void>;
  end(subjectId: string, reason: string): Promise<void>;
}

const OFF = (at: Date): Setting => ({
  mode: 'off',
  modeSince: at,
  tempMode: null,
  tempFrom: null,
  tempUntil: null,
});

export function createShares(ctx: Ctx): Shares {
  const pairs = async (viewer: Member, subjects: Member[], at: Date): Promise<Map<string, Pair>> => {
    const ids = subjects.map((subject) => subject.id);
    if (ids.length === 0) return new Map();
    const rows = await ctx.db
      .select()
      .from(shareTable)
      .where(
        or(
          and(eq(shareTable.viewerId, viewer.id), inArray(shareTable.ownerId, ids)),
          and(eq(shareTable.ownerId, viewer.id), inArray(shareTable.viewerId, ids)),
        ),
      );
    const given = await ctx.db
      .select()
      .from(grantTable)
      .where(
        and(
          eq(grantTable.viewerId, viewer.id),
          inArray(grantTable.subjectId, ids),
          lte(grantTable.fromAt, at),
          gt(grantTable.untilAt, at),
        ),
      );
    return new Map(
      subjects.map((subject) => [
        subject.id,
        {
          toViewer: rows.find((row) => row.ownerId === subject.id),
          toSubject: rows.find((row) => row.viewerId === subject.id),
          subjectLockedAt: subject.sharingLockedAt,
          viewerLockedAt: viewer.sharingLockedAt,
          grants: given.filter((grant) => grant.subjectId === subject.id),
        },
      ]),
    );
  };

  const shares: Shares = {
    async sight(viewer, subject, at) {
      const found = (await shares.sights(viewer, [subject], at)).get(subject.id);
      if (!found) throw new AppError('not_found');
      return found;
    },

    async sights(viewer, subjects, at = ctx.clock.now()) {
      const here = subjects.filter((subject) => subject.familyId === viewer.familyId);
      const others = here.filter((subject) => subject.id !== viewer.id);
      const result = new Map<string, Sight>(
        [...(await pairs(viewer, others, at))].map(([id, pair]) => [id, sightAt(pair, at)]),
      );
      if (here.length > others.length) {
        result.set(viewer.id, { view: 'precise', since: viewer.joinedAt, blockedBy: null });
      }
      return result;
    },

    async audience(userId) {
      const mine = await ctx.access.memberships(userId);
      if (mine.length === 0) return [];
      const ids = mine.map((member) => member.id);
      const rows = await ctx.db
        .select()
        .from(shareTable)
        .where(or(inArray(shareTable.ownerId, ids), inArray(shareTable.viewerId, ids)));
      const given = await ctx.db.select().from(grantTable).where(inArray(grantTable.subjectId, ids));
      const watchers: Watcher[] = [];
      for (const subject of mine) {
        for (const viewer of await ctx.access.family(subject.familyId)) {
          if (viewer.id === subject.id) continue;
          const pair: Pair = {
            toViewer: rows.find((row) => row.ownerId === subject.id && row.viewerId === viewer.id),
            toSubject: rows.find((row) => row.ownerId === viewer.id && row.viewerId === subject.id),
            subjectLockedAt: subject.sharingLockedAt,
            viewerLockedAt: viewer.sharingLockedAt,
            grants: given.filter((grant) => grant.subjectId === subject.id && grant.viewerId === viewer.id),
          };
          watchers.push({
            familyId: subject.familyId,
            subjectId: subject.id,
            viewer,
            sightAt: (at) => sightAt(pair, at),
          });
        }
      }
      return watchers;
    },

    async settings(me) {
      const rows = await ctx.db
        .select()
        .from(shareTable)
        .where(or(eq(shareTable.ownerId, me.id), eq(shareTable.viewerId, me.id)));
      const family = await ctx.access.family(me.familyId);
      return new Map(
        family
          .filter((other) => other.id !== me.id)
          .map((other) => [
            other.id,
            {
              mine: rows.find((row) => row.viewerId === other.id) ?? OFF(me.joinedAt),
              theirs: rows.find((row) => row.ownerId === other.id) ?? OFF(other.joinedAt),
            },
          ]),
      );
    },

    async change(me, others, change) {
      if (me.sharingLockedAt) throw new AppError('forbidden', { text: { key: 'common.sharingLocked' } });
      const now = ctx.clock.now();
      const targets = others.filter((other) => other.id !== me.id && other.familyId === me.familyId);
      await ctx.db.transaction(async (tx) => {
        for (const other of targets) {
          const pair = and(eq(shareTable.ownerId, me.id), eq(shareTable.viewerId, other.id));
          const [old] = await tx.select().from(shareTable).where(pair).for('update');
          const setting = changeSetting(old, change, now);
          await tx
            .insert(shareTable)
            .values({ ownerId: me.id, viewerId: other.id, familyId: me.familyId, ...setting })
            .onConflictDoUpdate({ target: [shareTable.ownerId, shareTable.viewerId], set: { ...setting } });
          const key = `share:${me.id}:${other.id}`;
          if (setting.tempUntil) {
            const payload = { ownerId: me.id, viewerId: other.id };
            await ctx.jobs.schedule({ key, kind: 'share.expire', runAt: setting.tempUntil, payload });
          } else await ctx.jobs.cancel(key);
        }
        await shares.announce([me.id, ...targets.map((other) => other.id)]);
      });
    },

    async announce(memberIds) {
      const rows = await ctx.db
        .select({ id: members.id, familyId: members.familyId, userId: users.id })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(inArray(members.id, memberIds));
      for (const familyId of new Set(rows.map((row) => row.familyId))) {
        const ids = rows.filter((row) => row.familyId === familyId).map((row) => row.id);
        // Without names: nobody should learn from this who else was switched off.
        ctx.ws.toMembers(ids, { type: 'share.changed', familyId, data: {} });
        await ctx.bus.emit('share.changed', { familyId, memberIds: ids });
      }
      await ctx.deviceConfig.touch(rows.map((row) => row.userId));
    },
  };

  ctx.jobs.handle('share.expire', ({ ownerId, viewerId }) => shares.announce([ownerId, viewerId]));
  return shares;
}

export function createGrants(ctx: Ctx): Grants {
  /** The viewers of a grant that ended, or one that is given, see something else from now on. */
  const announce = async (subjectId: string) => {
    const rows = await ctx.db
      .select({ viewerId: grantTable.viewerId })
      .from(grantTable)
      .where(eq(grantTable.subjectId, subjectId));
    await ctx.shares.announce([subjectId, ...new Set(rows.map((row) => row.viewerId))]);
  };

  ctx.jobs.handle('grant.expire', ({ subjectId }) => announce(subjectId));

  return {
    async give({ subjectId, viewerIds, reason, until, from }) {
      const now = ctx.clock.now();
      const [subject] = await ctx.db
        .select({ familyId: members.familyId, userId: members.userId })
        .from(members)
        .where(and(eq(members.id, subjectId), eq(members.status, 'active')));
      if (!subject?.userId) throw new AppError('not_found');
      const viewers = await ctx.access.members(subject, viewerIds);
      const ids = viewers.map((viewer) => viewer.id).filter((id) => id !== subjectId);
      if (ids.length === 0) return;
      const fromAt = from ?? now;
      await ctx.db.transaction(async (tx) => {
        await tx
          .insert(grantTable)
          .values(
            ids.map((viewerId) => ({
              subjectId,
              viewerId,
              reason,
              familyId: subject.familyId,
              fromAt,
              untilAt: until,
            })),
          )
          .onConflictDoUpdate({
            target: [grantTable.subjectId, grantTable.viewerId, grantTable.reason],
            set: { fromAt: sql`least(${grantTable.fromAt}, excluded.from_at)`, untilAt: until },
          });
        if (fromAt < now) {
          const opened = sql.param(ids);
          await tx
            .update(positions)
            .set({
              visibleTo: sql`array(select distinct unnest(${positions.visibleTo} || ${opened}::uuid[]))`,
            })
            .where(
              and(
                eq(positions.userId, subject.userId ?? ''),
                gte(positions.at, fromAt),
                sql`not ${positions.visibleTo} @> ${opened}::uuid[]`,
              ),
            );
        }
        const key = `grant:${subjectId}:${reason}`;
        await ctx.jobs.schedule({ key, kind: 'grant.expire', runAt: until, payload: { subjectId } });
        await announce(subjectId);
      });
    },

    async end(subjectId, reason) {
      const now = ctx.clock.now();
      // Kept with its real end: points of that time may still arrive from a phone that was offline.
      const ended = await ctx.db
        .update(grantTable)
        .set({ untilAt: sql`greatest(${grantTable.fromAt}, ${now})` })
        .where(
          and(
            eq(grantTable.subjectId, subjectId),
            eq(grantTable.reason, reason),
            gt(grantTable.untilAt, now),
          ),
        )
        .returning({ viewerId: grantTable.viewerId });
      if (ended.length === 0) return;
      await ctx.jobs.cancel(`grant:${subjectId}:${reason}`);
      await announce(subjectId);
    },
  };
}

/** How long a finished grant is kept: as long as positions of its time may still arrive. */
export const oldestGrant = (now: Date) => plus(now, '-48h');
