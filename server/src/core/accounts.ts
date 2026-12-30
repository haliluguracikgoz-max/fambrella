import { and, eq, inArray, isNotNull, isNull, ne, notExists, or, type SQL } from 'drizzle-orm';
import {
  closeContacts,
  devices,
  emergencies,
  families,
  invites,
  members,
  sessions,
  users,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import { plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    'accounts.finish': Record<never, never>;
  }
}
declare module './notify.ts' {
  interface NotificationTypes {
    /** The last word about a family: an SOS no longer reaches anybody there. */
    'family.over': { familyId: string };
  }
}

/** How somebody leaves a family. */
export interface Departure {
  /** Somebody else has decided it. */
  removed: boolean;
  /** The account or the whole family is being deleted. */
  gone: boolean;
}

/**
 * Signing out, leaving, deleting and moving on. Everything runs in the caller's transaction, or in one of its own, and repeating
 * it does no harm.
 *
 * None of it may silence an SOS, because the danger can be a member of the family, or somebody who holds another device
 * of the person. What an open SOS still needs goes on until it is over, and no answer says so. See "The end" in
 * `docs/api/core.md`.
 */
export interface Accounts {
  /**
   * Signs these devices out: the app, `/v1/ws`, the link and the token of the phone. One from which an open SOS reports
   * loses only its sessions, its place in the list and everything about the family, and ends with the SOS. That is also so
   * when somebody signs out on that phone itself: it may be in the wrong hands, and "Güvendeyim" on it must still reach
   * us, or the alarm of an adult could be ended by nobody. `takenOver`: somebody else has signed in on it and our token
   * is gone from there, so it ends at once in any case.
   */
  endDevices(deviceIds: string[], options?: { takenOver?: boolean }): Promise<void>;
  /**
   * This member is no longer in the family: sharing, close contacts and waiting messages end, phones and screens hear
   * of it. Whoever was removed gets one last notification about it. Who may do it, the feed and what the others are
   * told is for the module `families`.
   */
  leave(member: Member, how: Pick<Departure, 'removed'>): Promise<void>;
  /** Everybody leaves and gets that last notification. Then everything goes, or once no SOS is open in it any more. */
  deleteFamily(familyId: string): Promise<void>;
  /**
   * Everything about this person goes, also a family nobody else is in, or once their own SOS is over. The address is
   * free at once. Whether they still own a family with others is for the caller to check.
   */
  delete(userId: string): Promise<void>;
  /** After a report: no more writing, asking, ringing and inviting. Everything that protects goes on. */
  suspend(userId: string): Promise<void>;
  restore(userId: string): Promise<void>;
  /** Somebody who tests the app for a shop. They live in a family of their own, away from all real people. */
  isReview(userId: string): Promise<boolean>;
  /**
   * Where the clocks of this person are now. Announced as `person.timezone` when it is another zone than before. During
   * a silent SOS nothing changes, because it would show that the phone is there; its next word brings it again.
   */
  setTimezone(userId: string, timezone: string): Promise<void>;
  /**
   * Runs in the same transaction for everybody who leaves, however it happens. For what must not work a moment longer,
   * for example their invitations; everything else listens to `member.left`. Who had chosen them as a close contact is
   * still to be found then.
   */
  onLeave(fn: (member: Member, how: Departure) => Promise<void>): void;
  /** This SOS is over, or reports from another device: soon ends what has only waited for that. */
  finishAfter(sosId: string): Promise<void>;
}

/** So that the phone still hears the answer to the call with which it ended the SOS. */
const FINISH_AFTER = '1m';
const LAST_WORD_TTL = '30d';

export function createAccounts(ctx: Ctx): Accounts {
  const leaving: ((member: Member, how: Departure) => Promise<void>)[] = [];

  const openSos = (needs: SQL) =>
    ctx.db
      .select({ sosId: emergencies.sosId })
      .from(emergencies)
      .where(and(needs, isNull(emergencies.endedAt)));

  const endSessions = async (deviceIds: string[]): Promise<void> => {
    const ended = await ctx.db
      .update(sessions)
      .set({ revokedAt: ctx.clock.now() })
      .where(and(inArray(sessions.deviceId, deviceIds), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    ctx.ws.close(ended.map((session) => session.id));
  };

  const endDevices = (deviceIds: string[], { takenOver = false } = {}): Promise<void> =>
    ctx.db.transaction(async (tx) => {
      if (deviceIds.length === 0) return;
      // Locked first, so that an SOS which begins at this very moment is either seen here or came too late.
      const signedIn = await tx
        .select({ id: devices.id, userId: devices.userId })
        .from(devices)
        .where(and(inArray(devices.id, deviceIds), isNull(devices.revokedAt)))
        .for('update');
      const reporting = await tx
        .select({ id: emergencies.deviceId })
        .from(emergencies)
        .where(and(inArray(emergencies.deviceId, deviceIds), isNull(emergencies.endedAt)));
      const goesOn = ({ id }: { id: string }) => !takenOver && reporting.some((one) => one.id === id);
      const now = ctx.clock.now();
      for (const userId of new Set(signedIn.map((device) => device.userId))) {
        const theirs = signedIn.filter((device) => device.userId === userId);
        await ctx.phones.reassign(userId, async () => {
          for (const device of theirs) {
            const end = goesOn(device) ? { endingAt: now } : { endingAt: null, revokedAt: now };
            await tx
              .update(devices)
              .set({ chosenAt: null, ...end })
              .where(eq(devices.id, device.id));
          }
        });
        if (theirs.some(goesOn)) await ctx.deviceConfig.touch([userId]);
      }
      const idsOf = (some: { id: string }[]) => some.map((device) => device.id);
      await endSessions(deviceIds);
      await ctx.link.forget({ deviceIds: idsOf(signedIn.filter(goesOn)) });
      await ctx.link.revoke(idsOf(signedIn.filter((device) => !goesOn(device))));
    });

  /** These members of one family leave together. Returns those who had not left already. */
  const depart = async (who: Member[], how: Departure): Promise<Member[]> => {
    const [first] = who;
    if (!first) return [];
    const { familyId } = first;
    const family = await ctx.access.family(familyId);
    const those = inArray(
      members.id,
      who.map((member) => member.id),
    );
    const rows = await ctx.db
      .update(members)
      .set({ status: 'left', leftAt: ctx.clock.now() })
      .where(and(those, eq(members.status, 'active')))
      .returning({ id: members.id });
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) return [];
    const left = who.filter((member) => ids.includes(member.id));
    for (const id of ids) {
      await ctx.shares.forget(id);
      await ctx.markers.set('left', id);
    }
    await ctx.link.forget({ memberIds: ids });
    for (const member of left) for (const fn of leaving) await fn(member, how);
    await ctx.db
      .delete(closeContacts)
      .where(or(inArray(closeContacts.memberId, ids), inArray(closeContacts.contactId, ids)));
    await ctx.deviceConfig.touch(family.map((member) => member.userId));
    ctx.ws.toMembers(
      family.map((member) => member.id),
      { type: 'family.changed', familyId, data: {} },
    );
    for (const { id, userId } of left) {
      await ctx.bus.emit('member.left', { familyId, memberId: id, userId, gone: how.gone });
    }
    return left;
  };

  /** Nobody may lose the protection without noticing it. */
  const lastWord = async (userId: string, family: { id: string; name: string }, wasRemoved: boolean) => {
    const isAlone = (await ctx.access.memberships(userId)).length === 0;
    await ctx.tellPerson(userId, {
      type: 'family.over',
      priority: 'high',
      channel: 'family',
      title: {
        key: `common.${wasRemoved ? 'removedTitle' : 'deletedTitle'}`,
        params: { family: family.name },
      },
      body: { key: 'common.sosReachesNobody', params: { alone: isAlone ? 'yes' : 'no' } },
      tag: `family:${family.id}`,
      link: '/home',
      ttl: LAST_WORD_TTL,
      data: { familyId: family.id },
    });
  };

  const eraseFamily = async (familyId: string): Promise<void> => {
    await ctx.media.forget({ familyId });
    await ctx.db.delete(families).where(eq(families.id, familyId));
  };
  const erase = async (userId: string): Promise<void> => {
    await ctx.privacy.delete(userId);
    const theirs = await ctx.db.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId));
    for (const { id } of theirs) await ctx.jobs.cancel(`device:${id}`);
    await ctx.media.forget({ ownerId: userId });
    await ctx.db.delete(users).where(eq(users.id, userId));
  };

  const closeFamily = async (familyId: string, everybody: Member[]): Promise<void> => {
    await depart(everybody, { removed: false, gone: true });
    const [open] = await openSos(eq(emergencies.familyId, familyId)).limit(1);
    if (!open) return eraseFamily(familyId);
    await ctx.db.delete(invites).where(eq(invites.familyId, familyId));
    await ctx.db.delete(members).where(and(eq(members.familyId, familyId), eq(members.status, 'invited')));
    await ctx.db.update(families).set({ deletedAt: ctx.clock.now() }).where(eq(families.id, familyId));
  };

  /** Ends whatever only waited for an SOS that is over now. */
  const finish = (): Promise<void> =>
    ctx.db.transaction(async (tx) => {
      const phones = await tx
        .select({ id: devices.id })
        .from(devices)
        .where(and(isNotNull(devices.endingAt), notExists(openSos(eq(emergencies.deviceId, devices.id)))));
      await endDevices(phones.map((phone) => phone.id));
      const closed = await tx
        .select({ id: families.id })
        .from(families)
        .where(and(isNotNull(families.deletedAt), notExists(openSos(eq(emergencies.familyId, families.id)))));
      for (const { id } of closed) await eraseFamily(id);
      const people = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(isNotNull(users.deletedAt), notExists(openSos(eq(emergencies.userId, users.id)))));
      for (const { id } of people) await erase(id);
    });
  ctx.jobs.handle('accounts.finish', finish);
  ctx.cleanup.add('accounts', finish);

  return {
    endDevices,

    leave: (member, { removed }) =>
      ctx.db.transaction(async (tx) => {
        const left = await depart([member], { removed, gone: false });
        const [family] = await tx.select().from(families).where(eq(families.id, member.familyId));
        if (removed && family) for (const { userId } of left) await lastWord(userId, family, true);
      }),

    deleteFamily: (familyId) =>
      ctx.db.transaction(async (tx) => {
        const [family] = await tx
          .select()
          .from(families)
          .where(and(eq(families.id, familyId), isNull(families.deletedAt)))
          .for('update');
        if (!family) return;
        const everybody = await ctx.access.family(familyId);
        await closeFamily(familyId, everybody);
        for (const { userId } of everybody) await lastWord(userId, family, false);
      }),

    delete: (userId) =>
      ctx.db.transaction(async (tx) => {
        const here = and(eq(users.id, userId), isNull(users.deletedAt));
        const [user] = await tx.select({ id: users.id }).from(users).where(here).for('update');
        if (!user) return;
        await ctx.markers.set('deleted', userId);
        for (const member of await ctx.access.memberships(userId)) {
          const family = await ctx.access.family(member.familyId);
          if (family.length === 1) await closeFamily(member.familyId, family);
          else await depart([member], { removed: false, gone: true });
        }
        const signedIn = await tx.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId));
        await endDevices(signedIn.map((device) => device.id));
        const [open] = await openSos(eq(emergencies.userId, userId)).limit(1);
        if (!open) return erase(userId);
        // Nobody can write to such an address, and their own is free for a new account.
        const email = `${userId}@deleted.invalid`;
        await tx.update(users).set({ email, deletedAt: ctx.clock.now() }).where(eq(users.id, userId));
      }),

    async suspend(userId) {
      await ctx.db.update(users).set({ suspendedAt: ctx.clock.now() }).where(eq(users.id, userId));
      await ctx.markers.set('suspended', userId, 'on');
    },
    async restore(userId) {
      await ctx.db.update(users).set({ suspendedAt: null }).where(eq(users.id, userId));
      await ctx.markers.set('suspended', userId, 'off');
    },

    async isReview(userId) {
      const [user] = await ctx.db.select({ review: users.review }).from(users).where(eq(users.id, userId));
      return user?.review ?? false;
    },

    setTimezone: (userId, timezone) =>
      ctx.db.transaction(async (tx) => {
        if (await ctx.emergencies.knowers(userId)) return;
        const isElsewhere = and(eq(users.id, userId), ne(users.timezone, timezone));
        const { rowCount } = await tx.update(users).set({ timezone }).where(isElsewhere);
        if (!rowCount) return;
        await ctx.deviceConfig.touch([userId]);
        await ctx.bus.emit('person.timezone', { userId, timezone });
      }),

    onLeave: (fn) => void leaving.push(fn),

    finishAfter: (sosId) =>
      ctx.jobs.schedule({
        key: `accounts:finish:${sosId}`,
        kind: 'accounts.finish',
        runAt: plus(ctx.clock.now(), FINISH_AFTER),
        payload: {},
      }),
  };
}
