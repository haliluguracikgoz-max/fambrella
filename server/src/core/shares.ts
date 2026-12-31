import { and, eq, gt, inArray, isNotNull, like, lte, ne, not, or, sql } from 'drizzle-orm';
import {
  approximatePositions,
  grants as grantTable,
  members,
  shares as shareTable,
  users,
  type GrantRow,
  type ShareMode,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import {
  changeSetting,
  sightAt,
  towardsNewcomer,
  type Pair,
  type Setting,
  type ShareChange,
  type Sight,
} from './sight.ts';
import { earlier, plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    'share.expire': { ownerId: string; viewerId: string };
    'grant.expire': { subjectId: string; reason: string };
  }
}

/** Somebody who may be able to see a person, and the rule for any moment. */
export interface Watcher {
  familyId: string;
  /** The person being seen, as a member of that family. */
  subjectId: string;
  viewer: Member;
  sightAt: (at: Date) => Sight;
}

export interface Shares {
  sight(viewer: Member, subject: Member, at?: Date): Promise<Sight>;
  /** By member id of the subject. */
  sights(viewer: Member, subjects: Member[], at?: Date): Promise<Map<string, Sight>>;
  /** Everybody in every family of the person, except themselves, and whoever still belongs to what protects them. */
  audience(userId: string): Promise<Watcher[]>;
  /** The stored settings of both directions with everybody else, by member id of the other. */
  settings(me: Member): Promise<Map<string, { mine: Setting; theirs: Setting }>>;
  /** Changes how `me` shares with these others. */
  change(me: Member, others: Member[], change: ShareChange): Promise<void>;
  /** The same with everybody. A `mode` also counts for those who join later. */
  changeAll(me: Member, change: ShareChange): Promise<void>;
  /**
   * Sets how somebody who has just joined and the others see each other. The new member chose `mode`; the others start
   * as carefully as they are with anybody else, a pause included, and with a caregiver switched off. An SOS that is
   * running is also for the new member. Belongs into the transaction in which they join.
   */
  begin(newcomer: Member, mode: ShareMode): Promise<void>;
  /** Somebody left. What a running SOS opened to them, or to others, stays until it is over. */
  forget(memberId: string): Promise<void>;
  /**
   * Nobody sees anybody any more, for whatever reason, until each has chosen it again. Whoever had also chosen for
   * those who come later is off for them as well.
   */
  closeAll(): Promise<void>;
  /** Tells phones and screens that these members see more or less than before. */
  announce(memberIds: string[]): Promise<void>;
}

/**
 * Whose app is off sees nobody, whatever anybody has set: they do not say either where they are. Only what an
 * emergency has opened to them stays open. Their settings are untouched and count again when the app is on.
 */
const asSeenFrom = ({ offSince }: Member, pair: Omit<Pair, 'grants'> & { grants: GrantRow[] }): Pair =>
  offSince
    ? {
        toViewer: undefined,
        toSubject: undefined,
        grants: pair.grants.filter(({ reason }) => reason.startsWith('sos:')),
      }
    : pair;

/** Exact visibility for a while, whatever the switches say. Every reason stands alone: `sos:<id>`, `trip:<id>`. */
export interface Grants {
  /**
   * Opens the position of `subjectId` to the viewers until `until`. The same reason again changes the end. With
   * `from` in the past, what was recorded since then is opened too, for "last known position". `secret`: the person's
   * own phone must not show that somebody more can see them.
   */
  give(grant: {
    subjectId: string;
    viewerIds: string[];
    reason: string;
    until: Date;
    from?: Date;
    secret?: boolean;
  }): Promise<void>;
  /**
   * With `at` it was over then already, as when a phone tells late of an arrival: whoever could see the person only for
   * this reason loses what was recorded since.
   */
  end(subjectId: string, reason: string, at?: Date): Promise<void>;
}

const OFF = (at: Date): Setting => ({
  mode: 'off',
  modeSince: at,
  modeChosen: false,
  tempMode: null,
  tempFrom: null,
  tempUntil: null,
});
/** So long the phones say where they are when somebody sees them in another way than before. */
const FIRST_LOOK = { for: '60s', intervalSec: 10 } as const;

/** Who has left and still belongs to an SOS of this person, or to a timer of theirs. Each of them once. */
async function departedWith(ctx: Ctx, userId: string): Promise<{ subjects: Member[]; viewers: Member[] }> {
  const all = [await ctx.emergencies.departed(userId), await ctx.accounts.departed(userId)];
  const once = (some: Member[]) => [...new Map(some.map((member) => [member.id, member])).values()];
  return {
    subjects: once(all.flatMap(({ subjects }) => subjects)),
    viewers: once(all.flatMap(({ viewers }) => viewers)),
  };
}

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
      ids.map((id) => [
        id,
        asSeenFrom(viewer, {
          toViewer: rows.find((row) => row.ownerId === id),
          toSubject: rows.find((row) => row.viewerId === id),
          grants: given.filter((grant) => grant.subjectId === id),
        }),
      ]),
    );
  };

  /** Which of these pairs see each other now, in any way. */
  const inSight = async (me: Member, others: Member[]): Promise<Set<string>> => {
    const sights = await shares.sights(me, others);
    return new Set([...sights].filter(([, sight]) => sight.view !== 'none').map(([id]) => id));
  };

  /** What was recorded for another view does not count for the new one: the map would be empty at first, or old. */
  const look = async (me: Member, others: Member[]) => {
    for (const { userId } of [me, ...others]) {
      await ctx.live.request(userId, {
        reason: `look:${me.id}`,
        until: plus(ctx.clock.now(), FIRST_LOOK.for),
        intervalSec: FIRST_LOOK.intervalSec,
      });
    }
  };

  /** At the end of a setting for a while the screens hear of it, and the phones say where they are. */
  const endAt = async (ownerId: string, viewerId: string, until: Date | null) => {
    const key = `share:${ownerId}:${viewerId}`;
    if (!until) await ctx.jobs.cancel(key);
    else await ctx.jobs.schedule({ key, kind: 'share.expire', runAt: until, payload: { ownerId, viewerId } });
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
        result.set(viewer.id, { view: 'precise', since: viewer.joinedAt, blockedBy: null, secret: false });
      }
      return result;
    },

    async audience(userId) {
      const departed = await departedWith(ctx, userId);
      const subjects = [...(await ctx.access.memberships(userId)), ...departed.subjects];
      if (subjects.length === 0) return [];
      const ids = subjects.map((member) => member.id);
      const rows = await ctx.db
        .select()
        .from(shareTable)
        .where(or(inArray(shareTable.ownerId, ids), inArray(shareTable.viewerId, ids)));
      const given = await ctx.db.select().from(grantTable).where(inArray(grantTable.subjectId, ids));
      const watchers: Watcher[] = [];
      for (const subject of subjects) {
        const family = await ctx.access.family(subject.familyId);
        const gone = departed.viewers.filter((viewer) => viewer.familyId === subject.familyId);
        for (const viewer of [...family, ...gone]) {
          if (viewer.id === subject.id) continue;
          const pair = asSeenFrom(viewer, {
            toViewer: rows.find((row) => row.ownerId === subject.id && row.viewerId === viewer.id),
            toSubject: rows.find((row) => row.ownerId === viewer.id && row.viewerId === subject.id),
            grants: given.filter((grant) => grant.subjectId === subject.id && grant.viewerId === viewer.id),
          });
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
      const now = ctx.clock.now();
      const targets = others.filter((other) => other.id !== me.id && other.familyId === me.familyId);
      await ctx.db.transaction(async (tx) => {
        const before = await inSight(me, targets);
        for (const other of targets) {
          const pair = and(eq(shareTable.ownerId, me.id), eq(shareTable.viewerId, other.id));
          const [old] = await tx.select().from(shareTable).where(pair).for('update');
          const setting = changeSetting(old, change, now);
          await tx
            .insert(shareTable)
            .values({ ownerId: me.id, viewerId: other.id, familyId: me.familyId, ...setting })
            .onConflictDoUpdate({ target: [shareTable.ownerId, shareTable.viewerId], set: { ...setting } });
          await endAt(me.id, other.id, setting.tempUntil);
        }
        await shares.announce([me.id, ...targets.map((other) => other.id)]);

        const after = await inSight(me, targets);
        const fresh = targets.filter((other) => after.has(other.id) && !before.has(other.id));
        if (after.size > 0) await look(me, fresh);
      });
    },

    changeAll: (me, change) =>
      ctx.db.transaction(async (tx) => {
        const { mode } = change;
        if (mode) await tx.update(members).set({ shareDefault: mode }).where(eq(members.id, me.id));
        await shares.change(me, await ctx.access.family(me.familyId), change);
      }),

    begin: (newcomer, mode) =>
      ctx.db.transaction(async (tx) => {
        const { id, familyId, role } = newcomer;
        const now = ctx.clock.now();
        const others = (await ctx.access.family(familyId)).filter((other) => other.id !== id);
        if (others.length === 0) return;
        const rows = await tx.select().from(shareTable).where(eq(shareTable.familyId, familyId));
        const forEverybody = await tx
          .select({ id: members.id, mode: members.shareDefault })
          .from(members)
          .where(eq(members.familyId, familyId));
        const caregivers = others.filter((other) => other.role === 'caregiver').map((other) => other.id);
        const usual = (other: Member): Setting => {
          if (role === 'caregiver') return OFF(now);
          const mine = rows.filter((row) => row.ownerId === other.id && !caregivers.includes(row.viewerId));
          return towardsNewcomer(mine, forEverybody.find((row) => row.id === other.id)?.mode ?? null, now);
        };
        for (const other of others) {
          const theirs = usual(other);
          await tx.insert(shareTable).values([
            { ownerId: id, viewerId: other.id, familyId, mode, modeSince: now },
            { ownerId: other.id, viewerId: id, familyId, ...theirs },
          ]);
          if (theirs.tempUntil) await endAt(other.id, id, theirs.tempUntil);
        }
        await ctx.emergencies.welcome(newcomer);
      }),

    forget: (memberId) =>
      ctx.db.transaction(async (tx) => {
        await tx
          .delete(shareTable)
          .where(or(eq(shareTable.ownerId, memberId), eq(shareTable.viewerId, memberId)));
        await tx
          .delete(grantTable)
          .where(
            and(
              or(eq(grantTable.viewerId, memberId), eq(grantTable.subjectId, memberId)),
              not(like(grantTable.reason, 'sos:%')),
            ),
          );
      }),

    async closeAll() {
      const everybody = await ctx.db.transaction(async (tx) => {
        await tx.update(shareTable).set({ ...OFF(ctx.clock.now()) });
        await tx.delete(grantTable);
        await tx.delete(approximatePositions);
        await tx.update(members).set({ shareDefault: 'off' }).where(isNotNull(members.shareDefault));
        return tx.select({ id: members.id }).from(members).where(eq(members.status, 'active'));
      });
      await shares.announce(everybody.map(({ id }) => id));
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

  ctx.jobs.handle('share.expire', async ({ ownerId, viewerId }) => {
    await shares.announce([ownerId, viewerId]);
    const [row] = await ctx.db
      .select({ familyId: shareTable.familyId })
      .from(shareTable)
      .where(and(eq(shareTable.ownerId, ownerId), eq(shareTable.viewerId, viewerId)));
    const [owner, viewer] = row ? await ctx.access.members(row, [ownerId, viewerId]) : [];
    if (owner && viewer && (await inSight(owner, [viewer])).size > 0) await look(owner, [viewer]);
  });
  return shares;
}

export function createGrants(ctx: Ctx): Grants {
  /** The viewers see something else from now on, and the person is seen by more or fewer people. */
  const announce = async (subjectId: string, given: { viewerId: string; secret: boolean }[]) => {
    const isSecret = given.every((grant) => grant.secret);
    await ctx.shares.announce([
      ...(isSecret ? [] : [subjectId]),
      ...new Set(given.map((grant) => grant.viewerId)),
    ]);
  };

  ctx.jobs.handle('grant.expire', async ({ subjectId, reason }) => {
    const isIt = and(eq(grantTable.subjectId, subjectId), eq(grantTable.reason, reason));
    const given = await ctx.db.select().from(grantTable).where(isIt);
    if (given.length > 0) await announce(subjectId, given);
  });

  return {
    async give({ subjectId, viewerIds, reason, until, from, secret = false }) {
      const now = ctx.clock.now();
      const [subject] = await ctx.db
        .select({ familyId: members.familyId, userId: members.userId })
        .from(members)
        .where(and(eq(members.id, subjectId), ne(members.status, 'invited')));
      if (!subject?.userId) throw new AppError('not_found');
      const { familyId, userId } = subject;
      const everybody = await ctx.access.everybody(familyId);
      const ids = everybody
        .map((member) => member.id)
        .filter((id) => id !== subjectId && viewerIds.includes(id));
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
              familyId,
              fromAt,
              untilAt: until,
              secret,
            })),
          )
          .onConflictDoUpdate({
            target: [grantTable.subjectId, grantTable.viewerId, grantTable.reason],
            set: { fromAt: sql`least(${grantTable.fromAt}, excluded.from_at)`, untilAt: until, secret },
          });
        if (fromAt < now) await ctx.positions.open(userId, ids, fromAt);
        const key = `grant:${subjectId}:${reason}`;
        await ctx.jobs.schedule({ key, kind: 'grant.expire', runAt: until, payload: { subjectId, reason } });
        await announce(
          subjectId,
          ids.map((viewerId) => ({ viewerId, secret })),
        );
      });
    },

    async end(subjectId, reason, at) {
      const now = ctx.clock.now();
      const end = at ? earlier(at, now) : now;
      await ctx.db.transaction(async (tx) => {
        const lasting = and(
          eq(grantTable.subjectId, subjectId),
          eq(grantTable.reason, reason),
          gt(grantTable.untilAt, end),
        );
        const rows = await tx.select().from(grantTable).where(lasting).for('update');
        if (rows.length === 0) return;
        // Kept with its real end: points of that time may still arrive from a phone that was offline.
        await tx
          .update(grantTable)
          .set({ untilAt: sql`greatest(${grantTable.fromAt}, ${end})` })
          .where(lasting);
        if (end < now) {
          await ctx.positions.close(
            subjectId,
            rows.map(({ viewerId }) => viewerId),
            end,
          );
        }
        // For whom it was over already, nothing looks different now.
        const running = rows.filter(({ untilAt }) => untilAt > now);
        if (running.length === 0) return;
        await ctx.jobs.cancel(`grant:${subjectId}:${reason}`);
        await announce(subjectId, running);
      });
    },
  };
}

/** How long a finished grant is kept: as long as positions of its time may still arrive. */
export const oldestGrant = (now: Date) => plus(now, '-48h');
