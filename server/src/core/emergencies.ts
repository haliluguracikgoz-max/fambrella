import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  emergencies as table,
  emergencyViewers,
  members,
  type EmergencyRow,
  type SosKind,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { type Act, actNow } from './acts.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import { SILENT_AFTER } from './phones.ts';
import { Presence, ProtectionView } from './presence.ts';
import { Id, type LocPoint } from './shapes.ts';
import { createSilentChoices, type SilentChoices } from './silentChoices.ts';
import { earlier, later, plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    /** For whoever is left out of a silent SOS the phone has now said nothing for too long. */
    'emergency.silent': { sosId: string };
  }
}

/** The SOS somebody is in, as it really is. */
export interface Running {
  sosId: string;
  kind: SosKind;
  startedAt: Date;
  /** The one the person is holding. */
  deviceId: string | null;
}

/** The same as one member of the family may know it. */
export interface KnownSos {
  sosId: string;
  kind: SosKind;
  /** Later than the real start for somebody who had been left out until it was made loud. */
  startedAt: Date;
}

/** One family of the person in danger. */
export interface Alerted {
  /** May have left the family meanwhile. */
  person: Member;
  /** Who is to be told. `quiet`: they may be standing next to the danger, so their phone must not make a sound. */
  receivers: { member: Member; quiet: boolean }[];
}

export interface NewSos {
  sosId: string;
  userId: string;
  deviceId: string;
  kind: SosKind;
  at: Date;
  point: LocPoint | null;
}
export interface Started {
  /** Of the SOS that was already running, if there was one: one emergency has one id. */
  sosId: string;
  /** `over`: this one has ended already, the call came late. Nothing is to be done. */
  news: 'started' | 'loud' | 'again' | 'over';
  families: Alerted[];
}

/** A time in which only some may know that the phone of a person was there at all. */
export interface Silence {
  /**
   * The first moment after the last word of the phone before the SOS. What it had said until then was known, and stays
   * known: a phone that loses its connection takes nothing back.
   */
  from: Date;
  /** The last thing they did meanwhile that somebody who is left out could see, see `Emergencies.acted`. */
  actedAt: Date | null;
  /** Null while it goes on. */
  until: Date | null;
  /** Member ids, in all families of the person. Everybody else is cut off. */
  knowers: ReadonlySet<string>;
}
export const isCutOff = (silences: Silence[], viewerId: string, at: Date) =>
  silences.some(
    ({ from, until, knowers }) => at >= from && (until === null || at < until) && !knowers.has(viewerId),
  );

const Snapshot = z.object({ presence: Presence, protection: ProtectionView, deviceId: Id.nullable() });
/** What somebody who is left out sees of the person until it is over. */
export type Snapshot = z.output<typeof Snapshot> & { since: Date };
const readSnapshot = (stored: unknown) => z.decode(Snapshot, stored as z.input<typeof Snapshot>);

/**
 * Who may know of an SOS. The danger can be a member of the family, and then a silent SOS leaves them out. For them the
 * phone of the person has lost its connection from the start until it is over: nothing new comes from it, and nothing
 * says why. This is decided here and nowhere else, and whatever could give it away asks here first: messages, mail,
 * live messages, feed, answers to sirens and questions. What core shows (state, positions, configuration) does so
 * already. See "Silent SOS" in `docs/api/features.md`.
 *
 * Leaving, being removed, signing out from elsewhere and deleting the family or the account do not end an SOS, neither
 * for the person nor for whoever got it. What they would take away waits in `core/accounts.ts` until it is over.
 */
export interface Emergencies extends SilentChoices {
  /**
   * A phone reports an SOS, perhaps for the second time, perhaps hours late. Counts as a sign of life, stores the
   * position, opens the exact view to everybody who may know from `at` on, asks the phone to report every few seconds,
   * keeps the phones of the person quiet if it is a silent one, and tells the new state. What the module `sos` stores
   * and sends belongs into the same transaction.
   *
   * Another id than the running one is a new press, and from then on that device reports. For a call that only came
   * again hand in the id of the running one.
   */
  start(sos: NewSos): Promise<Started>;
  /** It is over, or with `familyId` over in this family only. */
  end(sosId: string, familyId?: string): Promise<void>;
  /**
   * Everybody who may know of it, by family. Who is close by is judged at this moment, so ask anew for every alert.
   * Whoever was removed is among them until it is over, so ask before `end` whom to tell about the end.
   */
  viewers(sosId: string): Promise<Alerted[]>;

  /** For decisions only. What may be said about it is answered by `known`. */
  running(userId: string): Promise<Running | null>;
  /** Null: not in a silent SOS. Otherwise the members, in all families, who may know of it. */
  knowers(userId: string): Promise<Set<string> | null>;
  /** Who has left but still belongs to the running SOS of this person: they themselves, and whoever got it. */
  departed(userId: string): Promise<{ subjects: Member[]; viewers: Member[] }>;
  /**
   * The memberships this person has left, where an open SOS is still theirs: they got it, or it is their own. Their own
   * only if it is loud, because somebody else may be holding the phone that asks.
   */
  stillIn(userId: string): Promise<Member[]>;

  /** The running SOS of these members, as far as the viewer may know. By member id. One's own only if it is loud. */
  known(viewer: Member, subjects: Member[]): Promise<Map<string, KnownSos>>;
  /** Since when the viewer may know of this SOS, also when it is over. Null: for them there is none, answer 404. */
  since(viewer: Member, sosId: string): Promise<Date | null>;
  /**
   * What to answer somebody who wants to ring or ask a person. Null: nothing special. `unreachable` for whoever is
   * left out of a silent SOS, `not_allowed` for whoever knows of it. In both cases nothing is sent.
   */
  refusal(asker: Member, person: Member): Promise<'unreachable' | 'not_allowed' | null>;

  /** Since when nothing new of this person may reach the viewer. Null: nothing special. */
  cutOffSince(viewer: Member, person: Member): Promise<Date | null>;
  /** Everybody, in all families, whom nothing new of this person may reach right now. */
  cutOff(userId: string): Promise<Set<string>>;
  /**
   * Of these members those who may hear news about somebody. `ctx.notify` and `ctx.feed` ask this by themselves.
   * `at`: when it happened, if a phone could tell only later. What they were left out of then is not made up for.
   */
  mayHear(subjectId: string, memberIds: string[], at?: Date): Promise<string[]>;
  /** By member id: how the viewer sees those they are cut off from. */
  snapshots(viewer: Member, subjects: Member[]): Promise<Map<string, Snapshot>>;
  /**
   * The person has done something with their own hand, and `told` could see it. If somebody is among them who is left
   * out of a silent SOS, their phone was there for that moment, for everybody who is left out: as if it had connected,
   * said this one thing and gone silent again. What nobody of them can see changes nothing.
   */
  acted(act: Act, told: ReadonlySet<string>): Promise<void>;
  /** Every silent SOS of a person whose positions may still be stored or arrive. */
  silences(userId: string): Promise<Silence[]>;
  /**
   * When the viewer could first know of what the phone of this person said at `at`: then, or for somebody who was left
   * out of a silent SOS only when that was over. Null: it goes on.
   */
  knownFrom(viewer: Member, person: Member, at: Date): Promise<Date | null>;

  /**
   * Somebody has just joined: a loud SOS that is running is for them too, from now on. A silent one only if it was
   * theirs already, before they were removed.
   */
  welcome(newcomer: Member): Promise<void>;
}

type News = Omit<Started, 'families'> & { rows: EmergencyRow[] };

/** The module ends it after 12 hours. This is only the net below. */
const LONGEST = '13h';
const LIVE_SEC = 8;
/** A fix from shortly before the start still belongs to it. */
const FIX_AGE = '15m';
/** A phone keeps an SOS it could not send for a day. Nothing older is ever opened. */
const OLDEST_START = '24h';
/** Longer than any position is kept. */
const REMEMBERED = '31d';
const CLOSE_BY_M = 200;
/**
 * When a silence is over the phone says once where it is, like any phone that is switched on again. More words close
 * together would tell whoever was left out that something else has happened.
 */
const FIRST_WORD = { for: '30s', intervalSec: 20 } as const;

const reasonOf = (sosId: string) => `sos:${sosId}`;
const silentJob = (sosId: string) => `sos:${sosId}:silent`;
const isRunning = isNull(table.endedAt);
const idsOf = (people: Member[]) => people.map((member) => member.id);

export function createEmergencies(ctx: Ctx): Emergencies {
  const { leavesOut, settleIn, ...choices } = createSilentChoices(ctx);

  /** One after the other, because a phone may report twice at the same moment. Nobody else ever waits for this. */
  const oneByOne = (userId: string) =>
    ctx.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sos:${userId}`}, 0))`);

  const runningOf = (userId: string) =>
    ctx.db
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), isRunning))
      .orderBy(asc(table.familyId));

  /** By SOS and member: since when they may know. */
  const viewersOf = async (sosIds: string[]): Promise<Map<string, Map<string, Date>>> => {
    const found = new Map(sosIds.map((id) => [id, new Map<string, Date>()]));
    if (found.size === 0) return found;
    const rows = await ctx.db
      .select()
      .from(emergencyViewers)
      .where(inArray(emergencyViewers.sosId, [...found.keys()]));
    for (const { sosId, memberId, since } of rows) found.get(sosId)?.set(memberId, since);
    return found;
  };

  const letKnow = async (sosId: string, viewers: { memberId: string; since: Date }[]): Promise<void> => {
    if (viewers.length === 0) return;
    await ctx.db
      .insert(emergencyViewers)
      .values(viewers.map((viewer) => ({ sosId, ...viewer })))
      .onConflictDoNothing();
  };

  /** In the family of this row. Whoever got it and was removed keeps it until it is over, or until they are back. */
  const mayKnow = async ({ sosId, familyId, endedAt }: EmergencyRow): Promise<Member[]> => {
    const viewers = (await viewersOf([sosId])).get(sosId);
    const knowers = (await ctx.access.everybody(familyId)).filter((member) => viewers?.has(member.id));
    const here = knowers.filter((member) => !member.hasLeft);
    const isBack = ({ userId }: Member) => here.some((member) => member.userId === userId);
    return endedAt ? here : knowers.filter((member) => !member.hasLeft || !isBack(member));
  };
  const allWhoMayKnow = async (rows: EmergencyRow[]): Promise<Member[]> => {
    const people: Member[] = [];
    for (const row of rows) people.push(...(await mayKnow(row)));
    return people;
  };

  const alerted = async (rows: EmergencyRow[]): Promise<Alerted[]> => {
    const families: Alerted[] = [];
    for (const row of rows) {
      const { familyId, memberId, userId, kind } = row;
      const person = (await ctx.access.everybody(familyId)).find((member) => member.id === memberId);
      if (!person) continue;
      const viewers = await mayKnow(row);
      const others = viewers.map((viewer) => viewer.userId);
      const closeBy =
        kind === 'silent' ? await ctx.positions.closeTo(userId, others, CLOSE_BY_M) : new Set<string>();
      families.push({
        person,
        receivers: viewers.map((member) => ({ member, quiet: closeBy.has(member.userId) })),
      });
    }
    return families;
  };

  const watch = (sosId: string, runAt: Date) =>
    ctx.jobs.schedule({ key: silentJob(sosId), kind: 'emergency.silent', runAt, payload: { sosId } });

  /** When whoever is left out believes that the phone was heard last. */
  const lastWord = ({ userId, snapshot, actedAt }: EmergencyRow): Date | null => {
    const { presence, deviceId } = readSnapshot(snapshot);
    const act = actNow();
    const isActing = act?.userId === userId && act.deviceId === deviceId;
    const words = [presence.lastSeenAt, actedAt, isActing ? earlier(act.at, ctx.clock.now()) : null];
    return words.filter((at) => at !== null).reduce<Date | null>((a, b) => (a ? later(a, b) : b), null);
  };

  const silentFrom = ({ snapshot, startedAt, reportedAt }: EmergencyRow): Date => {
    const { lastSeenAt } = readSnapshot(snapshot).presence;
    return lastSeenAt ? earlier(new Date(lastSeenAt.getTime() + 1), reportedAt) : startedAt;
  };

  const openView = async (rows: EmergencyRow[], from: Date, onlyTo?: Member): Promise<void> => {
    for (const row of rows) {
      await ctx.grants.give({
        subjectId: row.memberId,
        viewerIds: idsOf(onlyTo ? [onlyTo] : await mayKnow(row)),
        reason: reasonOf(row.sosId),
        from,
        until: plus(ctx.clock.now(), LONGEST),
        secret: row.kind === 'silent',
      });
    }
  };

  /** Whom an SOS in this family can be for. Not for whoever has no licence, if we have closed alarms to them. */
  const othersOf = async (familyId: string, memberId: string): Promise<Member[]> =>
    (await ctx.access.family(familyId)).filter(
      (member) => member.id !== memberId && ctx.licence.hearsAlarms(member),
    );

  /** How the person looks at this moment, also where: not everybody may see that. */
  const snapshotOf = async (person: Member): Promise<Omit<Snapshot, 'since'>> => {
    const presence = (await ctx.presence.of(person, [person])).get(person.id);
    if (!presence) throw new Error('A person without a state');
    const main = (await ctx.phones.main([person.userId])).get(person.userId);
    return {
      presence,
      protection: await ctx.presence.protection(person, person),
      deviceId: main?.device.id ?? null,
    };
  };

  const begin = async ({ sosId, userId, deviceId, kind, at, point }: NewSos): Promise<News> => {
    const [same] = await ctx.db.select().from(table).where(eq(table.sosId, sosId)).limit(1);
    if (same) {
      if (same.userId !== userId) throw new AppError('conflict');
      return { sosId, news: 'over', rows: [] };
    }
    const now = ctx.clock.now();
    const startedAt = earlier(later(at, plus(now, `-${OLDEST_START}`)), now);
    const isLeftOut = await leavesOut(userId);
    const rows: EmergencyRow[] = [];
    let snapshot: Omit<Snapshot, 'since'> | null = null;
    for (const person of await ctx.access.memberships(userId)) {
      const others = await othersOf(person.familyId, person.id);
      const receivers = kind === 'silent' ? others.filter((other) => !isLeftOut(other)) : others;
      snapshot = kind === 'silent' ? await snapshotOf(person) : null;
      const [row] = await ctx.db
        .insert(table)
        .values({
          familyId: person.familyId,
          sosId,
          memberId: person.id,
          userId,
          deviceId,
          kind,
          startedAt,
          reportedAt: now,
          snapshot: snapshot && z.encode(Snapshot, snapshot),
        })
        .returning();
      if (!row) throw new Error('No emergency was stored');
      rows.push(row);
      await letKnow(
        sosId,
        receivers.map(({ id, joinedAt }) => ({ memberId: id, since: later(startedAt, joinedAt) })),
      );
    }
    if (rows.length === 0) return { sosId, news: 'started', rows };
    const cutOff = await emergencies.cutOff(userId);
    if (cutOff.size > 0) await ctx.bus.emit('silence.began', { userId, memberIds: [...cutOff], at: now });

    const viewers = await allWhoMayKnow(rows);
    // First, and all at once: two people of one family may call for help in the same second.
    await ctx.deviceConfig.touch([userId, ...viewers.map((viewer) => viewer.userId)]);
    if (kind === 'silent') {
      await ctx.link.hush(userId);
      await watch(sosId, plus(snapshot?.presence.lastSeenAt ?? now, SILENT_AFTER));
    }
    const fixAt = point && point.at < startedAt ? point.at : startedAt;
    await openView(rows, later(fixAt, plus(startedAt, `-${FIX_AGE}`)));
    await ctx.live.request(userId, {
      reason: reasonOf(sosId),
      until: plus(now, LONGEST),
      intervalSec: LIVE_SEC,
    });
    const own = kind === 'silent' ? [] : rows.map((row) => row.memberId);
    await ctx.presence.changed(userId, new Set([...own, ...idsOf(viewers)]));
    return { sosId, news: 'started', rows };
  };

  /** One that is already running is reported again, from the same or from another device. */
  const goOn = async (first: EmergencyRow, call: NewSos): Promise<News> => {
    const { sosId, userId } = first;
    const { kind } = call;
    const now = ctx.clock.now();
    // The first phone may be broken or in the wrong hands, so the one somebody pressed last is the one that counts. The
    // same id again is no new press, only a call whose answer was lost.
    const deviceId = call.sosId === sosId ? (first.deviceId ?? call.deviceId) : call.deviceId;
    // An impact alone does not make a silent one loud: only the person decides that.
    const loud = first.kind === 'silent' && kind === 'sos';
    const cutOff = await emergencies.cutOff(userId);
    const rows = await ctx.db
      .update(table)
      .set({ deviceId, ...(loud && { kind, loudAt: now }) })
      .where(and(eq(table.userId, userId), isRunning))
      .returning();
    if (loud) {
      for (const { familyId, memberId } of rows) {
        const others = await othersOf(familyId, memberId);
        await letKnow(
          sosId,
          others.map((other) => ({ memberId: other.id, since: now })),
        );
      }
    }
    if (loud || first.deviceId !== deviceId) {
      const viewers = await allWhoMayKnow(rows);
      await ctx.deviceConfig.touch([userId, ...viewers.map((viewer) => viewer.userId)]);
      if (loud) {
        await ctx.link.hush(userId);
        await ctx.jobs.cancel(silentJob(sosId));
        await openView(rows, now);
        await ctx.presence.changed(userId);
        ctx.ws.follow([userId]);
        await hearAgain(rows, cutOff);
      }
      await ctx.live.repeat(userId);
      await ctx.accounts.finishAfter(sosId);
    }
    return { sosId, news: loud ? 'loud' : 'again', rows };
  };

  const hearAgain = async (rows: EmergencyRow[], cutOff: Set<string>): Promise<void> => {
    const [first] = rows;
    if (!first || cutOff.size === 0) return;
    const now = ctx.clock.now();
    await ctx.bus.emit('silence.over', {
      userId: first.userId,
      memberIds: [...cutOff],
      from: rows.map(silentFrom).reduce(earlier),
      at: now,
    });
    // Whoever has left meanwhile is not on anybody's map any more.
    if ((await ctx.access.memberships(first.userId)).length === 0) return;
    // Somebody waits for its words already, for example on a trip: it speaks in that pace, and in no other.
    if (await ctx.live.current(first.userId)) return;
    // What was recorded meanwhile is not for them, and at rest a phone says nothing new for a long time.
    const { for: soLong, intervalSec } = FIRST_WORD;
    await ctx.live.request(first.userId, { reason: 'again', until: plus(now, soLong), intervalSec });
  };

  // Nobody loses the app in the middle of an SOS, their own or one they were called to. Only their own silent one does
  // not count: it shows nowhere, so this must not show either. It goes on all the same.
  ctx.licence.whileRunning('sos', async (userId) => {
    const isLoudOrOfOthers = or(ne(table.kind, 'silent'), ne(table.userId, userId));
    const found = await ctx.db
      .select({ sosId: table.sosId })
      .from(table)
      .innerJoin(members, eq(members.userId, userId))
      .leftJoin(
        emergencyViewers,
        and(eq(emergencyViewers.sosId, table.sosId), eq(emergencyViewers.memberId, members.id)),
      )
      .where(
        and(isRunning, isLoudOrOfOthers, or(eq(table.userId, userId), isNotNull(emergencyViewers.memberId))),
      )
      .limit(1);
    return found.length > 0;
  });

  const emergencies: Emergencies = {
    ...choices,

    start: (sos) =>
      ctx.db.transaction(async () => {
        const { userId, deviceId, point } = sos;
        const device = { id: deviceId, userId };
        await oneByOne(userId);
        const [first] = await runningOf(userId);
        const { rows, ...started } = first ? await goOn(first, sos) : await begin(sos);
        // Only now, so that for whoever is left out the phone does not come back at this very moment.
        await ctx.phones.heard(device);
        if (point) await ctx.positions.record(device, [point]);
        return { ...started, families: await alerted(rows) };
      }),

    end: (sosId, familyId) =>
      ctx.db.transaction(async (tx) => {
        const [sos] = await tx.select().from(table).where(eq(table.sosId, sosId)).limit(1);
        if (!sos) return;
        const { userId } = sos;
        await oneByOne(userId);
        const viewers = await allWhoMayKnow(await runningOf(userId));
        const cutOff = await emergencies.cutOff(userId);
        const here = familyId === undefined ? undefined : eq(table.familyId, familyId);
        const ended = await tx
          .update(table)
          .set({ endedAt: ctx.clock.now() })
          .where(and(eq(table.sosId, sosId), isRunning, here))
          .returning();
        if (ended.length === 0) return;
        await ctx.deviceConfig.touch([userId, ...viewers.map((viewer) => viewer.userId)]);
        for (const { memberId } of ended) await ctx.grants.end(memberId, reasonOf(sosId));
        if ((await runningOf(userId)).length === 0) {
          await ctx.link.hush(userId);
          await ctx.jobs.cancel(silentJob(sosId));
          await ctx.live.end(userId, reasonOf(sosId));
        }
        await ctx.live.repeat(userId);
        if (cutOff.size > 0) await comeBack(ended, [...cutOff]);
        await ctx.presence.changed(userId);
        await hearAgain(ended, cutOff);
        await ctx.accounts.finishAfter(sosId);
        ctx.ws.follow([userId, ...viewers.filter((viewer) => viewer.hasLeft).map((viewer) => viewer.userId)]);
      }),

    viewers: async (sosId) => alerted(await ctx.db.select().from(table).where(eq(table.sosId, sosId))),

    async running(userId) {
      const [first] = await runningOf(userId);
      if (!first) return null;
      const { sosId, kind, startedAt, deviceId } = first;
      return { sosId, kind, startedAt, deviceId };
    },

    async knowers(userId) {
      const silent = (await runningOf(userId)).find((row) => row.kind === 'silent');
      if (!silent) return null;
      return new Set((await viewersOf([silent.sosId])).get(silent.sosId)?.keys());
    },

    async departed(userId) {
      const subjects: Member[] = [];
      const viewers: Member[] = [];
      for (const row of await runningOf(userId)) {
        const everybody = await ctx.access.everybody(row.familyId);
        subjects.push(...everybody.filter((member) => member.hasLeft && member.id === row.memberId));
        viewers.push(...(await mayKnow(row)).filter((member) => member.hasLeft));
      }
      return { subjects, viewers };
    },

    async stillIn(userId) {
      const theirs = and(eq(emergencyViewers.sosId, table.sosId), eq(emergencyViewers.memberId, members.id));
      const rows = await ctx.db
        .selectDistinct({ id: members.id, familyId: members.familyId })
        .from(members)
        .innerJoin(table, and(eq(table.familyId, members.familyId), isRunning))
        .leftJoin(emergencyViewers, theirs)
        .where(
          and(
            eq(members.userId, userId),
            eq(members.status, 'left'),
            or(
              and(eq(table.memberId, members.id), ne(table.kind, 'silent')),
              isNotNull(emergencyViewers.memberId),
            ),
          ),
        );
      const found: Member[] = [];
      for (const { id, familyId } of rows) {
        found.push(...(await ctx.access.everybody(familyId)).filter((member) => member.id === id));
      }
      return found;
    },

    async known(viewer, subjects) {
      const found = new Map<string, KnownSos>();
      const ids = idsOf(subjects.filter((one) => one.familyId === viewer.familyId));
      if (ids.length === 0) return found;
      const rows = await ctx.db
        .select()
        .from(table)
        .where(and(inArray(table.memberId, ids), isRunning));
      const viewers = await viewersOf(rows.map((row) => row.sosId));
      for (const { sosId, kind, memberId, startedAt: start } of rows) {
        // Somebody else may be holding this phone: one's own silent SOS is not mentioned anywhere.
        const own = memberId === viewer.id;
        const startedAt = own ? (kind === 'silent' ? null : start) : viewers.get(sosId)?.get(viewer.id);
        if (startedAt) found.set(memberId, { sosId, kind, startedAt });
      }
      return found;
    },

    async since(viewer, sosId) {
      const [row] = await ctx.db
        .select()
        .from(table)
        .where(and(eq(table.sosId, sosId), eq(table.familyId, viewer.familyId)));
      if (!row || (viewer.hasLeft && row.endedAt)) return null;
      if (row.memberId === viewer.id) return row.startedAt;
      return (await viewersOf([sosId])).get(sosId)?.get(viewer.id) ?? null;
    },

    async refusal(asker, person) {
      const knowers = await emergencies.knowers(person.userId);
      if (!knowers || asker.userId === person.userId) return null;
      return knowers.has(asker.id) ? 'not_allowed' : 'unreachable';
    },

    cutOffSince: async (viewer, person) =>
      (await emergencies.snapshots(viewer, [person])).get(person.id)?.since ?? null,

    async cutOff(userId) {
      const knowers = await emergencies.knowers(userId);
      const cutOff = new Set<string>();
      if (!knowers) return cutOff;
      const { subjects } = await emergencies.departed(userId);
      for (const { familyId } of [...(await ctx.access.memberships(userId)), ...subjects]) {
        for (const member of await ctx.access.family(familyId)) {
          if (member.userId !== userId && !knowers.has(member.id)) cutOff.add(member.id);
        }
      }
      return cutOff;
    },

    async mayHear(subjectId, memberIds, at) {
      const [subject] = await ctx.db
        .select({ userId: members.userId })
        .from(members)
        .where(eq(members.id, subjectId));
      if (!subject?.userId) return memberIds;
      const cutOff = await emergencies.cutOff(subject.userId);
      const silences = at ? await emergencies.silences(subject.userId) : [];
      return memberIds.filter(
        (id) => id === subjectId || !(cutOff.has(id) || (at && isCutOff(silences, id, at))),
      );
    },

    async snapshots(viewer, subjects) {
      const found = new Map<string, Snapshot>();
      const others = subjects.filter((one) => one.userId !== viewer.userId);
      if (others.length === 0) return found;
      const rows = await ctx.db
        .select()
        .from(table)
        .where(
          and(
            inArray(
              table.userId,
              others.map((other) => other.userId),
            ),
            isRunning,
            eq(table.kind, 'silent'),
          ),
        );
      const viewers = await viewersOf(rows.map((row) => row.sosId));
      for (const { id, userId, familyId } of others) {
        const inFamilies = rows.filter((row) => row.userId === userId);
        const here = inFamilies.find((row) => row.familyId === familyId);
        const row = here ?? inFamilies[0];
        if (!row || viewers.get(row.sosId)?.has(viewer.id)) continue;
        const { presence, protection, ...rest } = readSnapshot(row.snapshot);
        const lastSeenAt = lastWord(row);
        const seen: Presence = {
          ...presence,
          lastSeenAt,
          ...(row.unreachableAt && { state: 'unreachable' }),
          // In a family they joined meanwhile the places of another one mean nothing.
          ...(!here && { place: null }),
        };
        const link = { ...protection.link, lastSeenAt };
        found.set(id, {
          ...rest,
          presence: seen,
          protection: { ...protection, link },
          since: row.reportedAt,
        });
      }
      return found;
    },

    async acted({ userId, deviceId, at }, told) {
      const isIt = and(eq(table.userId, userId), isRunning, eq(table.kind, 'silent'));
      const [sos] = await ctx.db.select().from(table).where(isIt).limit(1);
      // Of another device of theirs nobody knew before whether it is there.
      if (!sos || readSnapshot(sos.snapshot).deviceId !== deviceId) return;
      const cutOff = await emergencies.cutOff(userId);
      if (![...told].some((id) => cutOff.has(id))) return;
      const now = ctx.clock.now();
      const actedAt = earlier(at, now);
      const silentAgainAt = plus(actedAt, SILENT_AFTER);
      const isBack = sos.unreachableAt !== null && silentAgainAt > now;
      await ctx.db
        .update(table)
        .set({
          actedAt: sql`greatest(${table.actedAt}, ${actedAt.toISOString()}::timestamptz)`,
          ...(isBack && { unreachableAt: null }),
        })
        .where(isIt);
      if (!isBack) return;
      await watch(sos.sosId, silentAgainAt);
      await ctx.bus.emit('device.back', { userId, deviceId, at: now, seenBy: [...cutOff] });
      await ctx.presence.changed(userId, cutOff);
    },

    async silences(userId) {
      const rows = await ctx.db
        .select()
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            or(eq(table.kind, 'silent'), isNotNull(table.loudAt)),
            or(isRunning, gt(table.endedAt, plus(ctx.clock.now(), `-${REMEMBERED}`))),
          ),
        );
      const viewers = await viewersOf(rows.map((row) => row.sosId));
      return [...viewers].map(([sosId, since]) => {
        const families = rows.filter((row) => row.sosId === sosId);
        const ends = families.map((row) => row.loudAt ?? row.endedAt).filter((at) => at !== null);
        const until = ends.length < families.length ? null : ends.reduce(later);
        const acts = families.map((row) => row.actedAt).filter((at) => at !== null);
        return {
          from: families.map(silentFrom).reduce(earlier),
          actedAt: acts.length > 0 ? acts.reduce(later) : null,
          until,
          knowers: new Set([...since].filter(([, at]) => until === null || at < until).map(([id]) => id)),
        };
      });
    },

    async knownFrom(viewer, person, at) {
      if (viewer.userId === person.userId) return at;
      const silence = (await emergencies.silences(person.userId)).find((one) =>
        isCutOff([one], viewer.id, at),
      );
      return silence ? silence.until : at;
    },

    async welcome(newcomer) {
      await settleIn(newcomer);
      const { id, userId, familyId } = newcomer;
      const here = and(eq(table.familyId, familyId), isRunning, ne(table.userId, userId));
      const rows = await ctx.db.select().from(table).where(here);
      if (rows.length === 0) return;
      const viewers = await viewersOf(rows.map((row) => row.sosId));
      const before = (await emergencies.stillIn(userId)).filter((member) => member.familyId === familyId);
      for (const row of rows) {
        const knownSince = before.map((member) => viewers.get(row.sosId)?.get(member.id)).find(Boolean);
        if (row.kind === 'silent' && !knownSince) {
          await ctx.bus.emit('silence.began', { userId: row.userId, memberIds: [id], at: row.reportedAt });
          continue;
        }
        const since = knownSince ?? ctx.clock.now();
        await letKnow(row.sosId, [{ memberId: id, since }]);
        await openView([row], since, newcomer);
      }
    },
  };

  /** For whoever was cut off the phone has just connected again, perhaps after they were told that it is unreachable. */
  const comeBack = async ([sos]: EmergencyRow[], memberIds: string[]): Promise<void> => {
    if (!sos?.snapshot) return;
    const { userId, unreachableAt } = sos;
    const { deviceId } = readSnapshot(sos.snapshot);
    const main = (await ctx.phones.main([userId])).get(userId);
    if (!main?.state || main.state.unreachableSince || main.state.paused) return;
    if (await ctx.link.answers(userId)) await ctx.phones.heard({ id: main.device.id, userId });
    if (!unreachableAt || !deviceId) return;
    await ctx.bus.emit('device.back', { userId, deviceId, at: ctx.clock.now(), seenBy: memberIds });
  };

  ctx.jobs.handle('emergency.silent', async ({ sosId }) => {
    const isIt = and(eq(table.sosId, sosId), isRunning, eq(table.kind, 'silent'));
    const [sos] = await ctx.db.select().from(table).where(isIt);
    if (!sos) return;
    const { userId } = sos;
    const { presence, deviceId } = readSnapshot(sos.snapshot);
    const { state } = presence;
    const lastSeenAt = lastWord(sos);
    if (!deviceId || !lastSeenAt || !(state === 'ok' || state === 'low_battery')) return;
    // The same moment as for a phone that really says nothing, also when the server has only just started.
    const judgeAt = ctx.phones.judgeAt(plus(lastSeenAt, SILENT_AFTER));
    if (judgeAt > ctx.clock.now()) return watch(sosId, judgeAt);
    await ctx.db.update(table).set({ unreachableAt: ctx.clock.now() }).where(isIt);
    const cutOff = await emergencies.cutOff(userId);
    if (cutOff.size === 0) return;
    await ctx.bus.emit('device.unreachable', { userId, deviceId, lastSeenAt, seenBy: [...cutOff] });
    await ctx.presence.changed(userId, cutOff);
  });
  return emergencies;
}
