import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  devices,
  emergencies as table,
  emergencyViewers,
  members,
  type EmergencyRow,
  type SosKind,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { type Act, actNow, askedBy } from './asking.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import { SILENT_AFTER } from './phones.ts';
import { Presence, ProtectionView } from './presence.ts';
import { allBut, isPart, onlyOn, without } from './readers.ts';
import { Id, Time, type LocPoint } from './shapes.ts';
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
  sosId: string;
  /**
   * The first moment after the last word of the phone before the SOS. What it had said until then was known, and stays
   * known: a phone that loses its connection takes nothing back.
   */
  from: Date;
  /** The last thing they did meanwhile that somebody who is left out could see, see `Emergencies.acted`. */
  actedAt: Date | null;
  /**
   * When the main device and every phone that called were heard last, as far as somebody may know who is left out. By
   * device.
   */
  lastWords: ReadonlyMap<string, Date | null>;
  /** When the main device had last said how well it is protected. */
  protectionAt: Date | null;
  /** Null while it goes on. */
  until: Date | null;
  /** The phones that called. Nothing may ring there that can wait. */
  callers: string[];
  /**
   * The phone that called. Every other device of the person shows what those who are left out see. If a second one has
   * called meanwhile, nobody can say which of them is in the right hands: then it is none of them, and this is the id
   * of the SOS, which no device has.
   */
  deviceId: string;
  /**
   * Member ids, in all families of the person. Everybody else is cut off. The person is among them only if nobody was
   * left out: otherwise their own id stands for their other devices here.
   */
  knowers: ReadonlySet<string>;
}
/** What somebody may know of a word of this device, from whom these silences are hidden. */
export const lastWordIn = (hidden: Silence[], deviceId: string, at: Date | null): Date | null => {
  const silence = at && hidden.find(({ from, until }) => at >= from && (until === null || at < until));
  return silence?.lastWords.has(deviceId) ? (silence.lastWords.get(deviceId) ?? null) : at;
};
export const isCutOff = (silences: Silence[], viewerId: string, at: Date) =>
  silences.some(
    ({ from, until, knowers }) => at >= from && (until === null || at < until) && !knowers.has(viewerId),
  );

const Snapshot = z.object({
  presence: Presence,
  protection: ProtectionView,
  deviceId: Id.nullable(),
  /** When every phone that has called had been heard last before that, by device. */
  callers: z.record(Id, Time.nullable()).default({}),
});
/** What somebody who is left out sees of the person until it is over. */
export type Snapshot = z.output<typeof Snapshot> & {
  since: Date;
  /**
   * Another device of the person has taken the place of the phone meanwhile, by a sign-in or a sign-out. How that one is
   * can be seen as on any other day, and only the place is still the one from before.
   */
  isReplaced: boolean;
};
const readSnapshot = (stored: unknown) => z.decode(Snapshot, stored as z.input<typeof Snapshot>);

/**
 * Who may know of an SOS. The danger can be a member of the family, and then a silent SOS leaves them out. For them the
 * phone of the person has lost its connection from the start until it is over: nothing new comes from it, and nothing
 * says why. This is decided here and nowhere else, and whatever could give it away asks here first: messages, mail,
 * live messages, feed, answers to sirens and questions. What core shows (state, positions, configuration) does so
 * already. See "Silent SOS" in `docs/api/features.md`.
 *
 * Any device of the person but the one that called may be in the hands of the danger as well, so it shows the same.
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
  /**
   * The same for what somebody does with their own hand: null as well on every device but the one that called, if it is
   * a silent one. There everything has to go on as on any other day.
   */
  runningHere(userId: string): Promise<Running | null>;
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
   *
   * What the person does on another device than the one that called is no news from that phone: everybody hears it, or
   * whoever holds that device would see that something is held back.
   */
  mayHear(subjectId: string, memberIds: string[], at?: Date): Promise<string[]>;
  /** The same for `visibleTo` and for open screens: of the person themselves only the devices that may show it. */
  readers(subjectId: string, memberIds: string[], at?: Date): Promise<string[]>;
  /** In whose name this member reads on the device that asks: `visibleTo` has to contain one of these. */
  eyes(me: Pick<Member, 'id' | 'userId'>): Promise<string[]>;
  /**
   * Who still reads the old when `gone` has read something newer about somebody, and who does not any more. Both may
   * hold parts of the devices of the person, see `core/readers.ts`.
   */
  replace(
    subjectId: string | null,
    readers: string[],
    gone: string[],
  ): Promise<{ left: string[]; lost: string[] }>;
  /** Of this person's own silences those that the device must not show on which they ask. */
  hiddenHere(userId: string): Promise<Silence[]>;
  /** The readers under whose names stands what this person must not see about themselves on the device that asks. */
  notHere(userId: string): Promise<string[]>;
  /**
   * Right now, and on the device that asks, this person must not see what the one shows that called: they get what is
   * held back from `cutOff` neither.
   */
  isAway(userId: string): Promise<boolean>;
  /** Of `cutOff` those from whom to hold back what is done right now: nobody, if it is done on another device. */
  heldFrom(userId: string): Promise<Set<string>>;
  /**
   * By member id: the silences the viewer must not learn of. Also their own, if they ask on another device than the one
   * that called. Without anybody who was left out those are hidden nowhere.
   */
  hiddenFrom(viewer: Member, subjects: Member[]): Promise<Map<string, Silence[]>>;
  /**
   * The only device on which this person may see how they really are, and whether that is so right now. Null: all of
   * their devices know the same.
   */
  caller(userId: string): Promise<{ deviceId: string; isSilent: boolean } | null>;
  /** By member id: how the viewer sees those they are cut off from. On another device of theirs also themselves. */
  snapshots(viewer: Member, subjects: Member[]): Promise<Map<string, Snapshot>>;
  /**
   * The person has done something with their own hand, and `told` could see it. If somebody is among them who is left
   * out of a silent SOS, or if another device of theirs shows it, their phone was there for that moment, for everybody
   * who is left out: as if it had connected, said this one thing and gone silent again. What none of them can see
   * changes nothing.
   */
  acted(act: Act, told: ReadonlySet<string>): Promise<void>;
  /** During a silent SOS: whether the main device is another one than before it, see `Snapshot`. */
  isReplaced(userId: string): Promise<boolean>;
  /** When the last SOS of this person ended, if it was a silent one and that was a moment ago. */
  justEnded(userId: string): Promise<Date | null>;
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
/** So long the phone may take to become quiet again, and the person to put the app away in which they have ended it. */
const LAST_WORDS = '10m';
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

  /** A silent SOS, also one that was made loud, whose traces may still be somewhere. */
  const isRemembered = () =>
    and(
      or(eq(table.kind, 'silent'), isNotNull(table.loudAt)),
      or(isRunning, gt(table.endedAt, plus(ctx.clock.now(), `-${REMEMBERED}`))),
    );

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

  const callerOf = async (deviceId: string): Promise<Snapshot['callers']> => ({
    [deviceId]: (await ctx.phones.state({ id: deviceId }))?.lastSeenAt ?? null,
  });

  /** How the person looks at this moment, also where: not everybody may see that. */
  /** Whether the main device is another one than before the SOS, and none that has called. */
  const isReplaced = (
    { deviceId, callers }: Pick<Snapshot, 'deviceId' | 'callers'>,
    main: { device: { id: string } } | undefined,
  ): boolean => Boolean(deviceId && main && main.device.id !== deviceId && !(main.device.id in callers));

  const snapshotOf = async (person: Member, callerId: string): Promise<z.output<typeof Snapshot>> => {
    const presence = (await ctx.presence.of(person, [person])).get(person.id);
    if (!presence) throw new Error('A person without a state');
    const main = (await ctx.phones.main([person.userId])).get(person.userId);
    return {
      presence,
      protection: await ctx.presence.protection(person, person),
      deviceId: main?.device.id ?? null,
      callers: await callerOf(callerId),
    };
  };

  /** Somebody asks on another device of this person than the one that called. */
  const isElsewhere = (userId: string, callerId: string | null): boolean => {
    const from = askedBy();
    return from?.userId === userId && from.deviceId !== callerId;
  };

  /** Of a silent SOS that somebody is left out of, or was. Without anybody the person may know of it everywhere. */
  const isSecret = async (userId: string, { knowers }: Silence): Promise<boolean> =>
    !(await ownIds(userId)).some((id) => knowers.has(id));

  /** The silent SOS of this person that somebody is left out of right now. Null: none, or everybody may know. */
  const hiding = async (userId: string): Promise<Silence | null> => {
    const silence = (await emergencies.silences(userId)).find((one) => one.until === null);
    return silence && (await isSecret(userId, silence)) ? silence : null;
  };

  /** Whether somebody was not meant to know of it, also if they have left since: they may still hold the tablet. */
  const leftSomebodyOut = async (
    rows: EmergencyRow[],
    knowers: ReadonlySet<string>,
    from: Date,
    until: Date,
  ) => {
    const [first] = rows;
    const people = await ctx.db
      .select()
      .from(members)
      .where(
        inArray(
          members.familyId,
          rows.map((row) => row.familyId),
        ),
      );
    return people.some(
      ({ id, userId, joinedAt, leftAt }) =>
        userId !== first?.userId &&
        !knowers.has(id) &&
        joinedAt &&
        joinedAt < until &&
        !(leftAt && leftAt <= from),
    );
  };

  const ownIds = async (userId: string) =>
    (await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId))).map(
      ({ id }) => id,
    );
  /** Every device they ever had, because what was written for one of them stays, and `Silence.deviceId` of none. */
  const placesOf = async (userId: string): Promise<string[]> => {
    const all = await ctx.db.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId));
    const called = await emergencies.silences(userId);
    return [...new Set([...all.map(({ id }) => id), ...called.map(({ deviceId }) => deviceId)])];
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
    let snapshot: z.output<typeof Snapshot> | null = null;
    for (const person of await ctx.access.memberships(userId)) {
      const others = await othersOf(person.familyId, person.id);
      const receivers = kind === 'silent' ? others.filter((other) => !isLeftOut(other)) : others;
      snapshot = kind === 'silent' ? await snapshotOf(person, deviceId) : null;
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
    if (cutOff.size > 0) {
      ctx.ws.follow([userId]);
      await ctx.bus.emit('silence.began', {
        userId,
        memberIds: [...cutOff, ...(await ownIds(userId))],
        at: now,
      });
    }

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
    const reporting = await ctx.phones.locating(userId);
    const rows = await ctx.db
      .update(table)
      .set({ deviceId, ...(loud && { kind, loudAt: now }) })
      .where(and(eq(table.userId, userId), isRunning))
      .returning();
    if (kind === 'silent' && first.deviceId !== deviceId) await callFrom(userId, rows, deviceId);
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
      await ctx.live.repeat(userId, reporting);
      await ctx.accounts.finishAfter(sosId);
    }
    return { sosId, news: loud ? 'loud' : 'again', rows };
  };

  /** A second phone has called. Whoever holds the first one or this one: see `Silence.deviceId`. */
  const callFrom = async (userId: string, rows: EmergencyRow[], deviceId: string): Promise<void> => {
    const caller = await callerOf(deviceId);
    for (const { familyId, sosId, snapshot } of rows) {
      if (!snapshot) continue;
      const { callers, ...before } = readSnapshot(snapshot);
      await ctx.db
        .update(table)
        .set({ snapshot: z.encode(Snapshot, { ...before, callers: { ...caller, ...callers } }) })
        .where(and(eq(table.familyId, familyId), eq(table.sosId, sosId)));
    }
    ctx.ws.follow([userId]);
    await ctx.link.hush(userId);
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
    // A stopped phone says nothing, nor does anybody expect it to.
    if ((await ctx.phones.main([first.userId])).get(first.userId)?.state?.paused) return;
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
        const running = (await runningOf(userId)).filter((row) => row.sosId === sosId);
        const viewers = await allWhoMayKnow(running);
        const cutOff = await emergencies.cutOff(userId);
        const reporting = await ctx.phones.locating(userId);
        // While the phone that called still is the one that reports: nobody else has to hear that it need not.
        if (running.length > 0 && running.every((row) => row.familyId === (familyId ?? row.familyId)))
          await ctx.live.end(userId, reasonOf(sosId));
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
        }
        await ctx.live.repeat(userId, reporting);
        const isStopped = await stopAgain(ended);
        if (cutOff.size > 0 && !isStopped) await comeBack(ended, [...cutOff]);
        // Of a stopped phone there is no news for whoever was left out.
        await ctx.presence.changed(userId, isStopped ? new Set(idsOf(viewers)) : undefined);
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

    async runningHere(userId) {
      const sos = await emergencies.running(userId);
      return sos?.kind === 'silent' && isElsewhere(userId, sos.deviceId) ? null : sos;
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
      if (row.memberId === viewer.id) {
        // Their own silent one is on the phone that called and nowhere else, whether somebody is left out or not.
        const wasSilent = row.kind === 'silent' || row.loudAt !== null;
        return wasSilent && isElsewhere(row.userId, row.deviceId) ? row.loudAt : row.startedAt;
      }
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
      const { userId } = subject;
      const isActElsewhere = ({ deviceId }: Silence) => Boolean(actNow()) && isElsewhere(userId, deviceId);
      const silences = (await emergencies.silences(userId)).filter((one) => !isActElsewhere(one));
      const cutOff = silences.some((one) => one.until === null)
        ? await emergencies.cutOff(userId)
        : new Set<string>();
      return memberIds.filter(
        (id) => id === subjectId || !(cutOff.has(id) || (at && isCutOff(silences, id, at))),
      );
    },

    async readers(subjectId, memberIds, at) {
      const hear = await emergencies.mayHear(subjectId, memberIds, at);
      const [subject] = await ctx.db
        .select({ userId: members.userId })
        .from(members)
        .where(eq(members.id, subjectId));
      if (!subject?.userId) return hear;
      const past =
        at && (await emergencies.silences(subject.userId)).find((one) => isCutOff([one], subjectId, at));
      const silence = (await hiding(subject.userId)) ?? past;
      if (!silence || (actNow() && isElsewhere(subject.userId, silence.deviceId))) return hear;
      const [here, elsewhere] = [onlyOn(subjectId, silence.deviceId), allBut(subjectId, silence.deviceId)];
      return hear.filter((id) => id !== elsewhere).map((id) => (id === subjectId ? here : id));
    },

    async eyes({ id, userId }) {
      const from = askedBy();
      const all = await placesOf(userId);
      if (from?.userId !== userId) return [id, ...all.map((deviceId) => onlyOn(id, deviceId))];
      const others = all.filter((deviceId) => deviceId !== from.deviceId);
      return [id, onlyOn(id, from.deviceId), ...others.map((deviceId) => allBut(id, deviceId))];
    },

    async replace(subjectId, readers, gone) {
      if (subjectId === null || ![...readers, ...gone].some(isPart)) return without(readers, gone, null);
      const [subject] = await ctx.db
        .select({ userId: members.userId })
        .from(members)
        .where(eq(members.id, subjectId));
      const deviceIds = subject?.userId ? await placesOf(subject.userId) : [];
      return without(readers, gone, { memberId: subjectId, deviceIds });
    },

    async hiddenHere(userId) {
      const own = await ownIds(userId);
      return (await emergencies.silences(userId)).filter(
        ({ knowers, deviceId }) => isElsewhere(userId, deviceId) && !own.some((id) => knowers.has(id)),
      );
    },

    async notHere(userId) {
      const own = await ownIds(userId);
      const thisDevice = askedBy()?.deviceId;
      return (await emergencies.hiddenHere(userId))
        .flatMap(({ deviceId, callers }) => [deviceId, ...callers])
        .filter((deviceId) => deviceId !== thisDevice)
        .flatMap((deviceId) => own.map((id) => onlyOn(id, deviceId)));
    },

    async isAway(userId) {
      if (askedBy()?.userId !== userId) return false;
      const silence = await hiding(userId);
      return silence !== null && isElsewhere(userId, silence.deviceId);
    },

    heldFrom: async (userId) => ((await emergencies.isAway(userId)) ? new Set() : emergencies.cutOff(userId)),

    async hiddenFrom(viewer, subjects) {
      const found = new Map<string, Silence[]>();
      const userIds = [...new Set(subjects.map(({ userId }) => userId))];
      if (userIds.length === 0) return found;
      const had = await ctx.db
        .selectDistinct({ userId: table.userId })
        .from(table)
        .where(and(inArray(table.userId, userIds), isRemembered()));
      for (const { userId } of had) {
        const isOwn = userId === viewer.userId;
        const hidden = (await emergencies.silences(userId)).filter(
          ({ knowers, deviceId }) => !knowers.has(viewer.id) && (!isOwn || isElsewhere(userId, deviceId)),
        );
        if (hidden.length === 0) continue;
        for (const subject of subjects) if (subject.userId === userId) found.set(subject.id, hidden);
      }
      return found;
    },

    async caller(userId) {
      const own = await ownIds(userId);
      const secret = (await emergencies.silences(userId)).filter(
        ({ knowers }) => !own.some((id) => knowers.has(id)),
      );
      const last = secret.find(({ until }) => until === null) ?? secret.at(-1);
      return last ? { deviceId: last.deviceId, isSilent: last.until === null } : null;
    },

    async snapshots(viewer, subjects) {
      const found = new Map<string, Snapshot>();
      const isSelf = subjects.some((one) => one.userId === viewer.userId);
      const isAway = isSelf && (await emergencies.isAway(viewer.userId));
      const others = subjects.filter((one) => isAway || one.userId !== viewer.userId);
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
      const mains = await ctx.phones.main(rows.map((row) => row.userId));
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
          isReplaced: isReplaced(rest, mains.get(userId)),
        });
      }
      return found;
    },

    async acted({ userId, deviceId, at }, told) {
      const isIt = and(eq(table.userId, userId), isRunning, eq(table.kind, 'silent'));
      const [sos] = await ctx.db.select().from(table).where(isIt).limit(1);
      // Of another device of theirs nobody knew before whether it is there.
      if (!sos || readSnapshot(sos.snapshot).deviceId !== deviceId) return;
      if (!(await hiding(userId))) return;
      const cutOff = await emergencies.cutOff(userId);
      const own = await ownIds(userId);
      const isSeenElsewhere = own.some((id) => told.has(id)) && (await ctx.phones.all(userId)).length > 1;
      if (!isSeenElsewhere && ![...told].some((id) => cutOff.has(id))) return;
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
      await ctx.presence.changed(userId, new Set([...cutOff, ...own]));
    },

    async isReplaced(userId) {
      const sos = (await runningOf(userId)).find(({ kind }) => kind === 'silent');
      if (!sos?.snapshot) return false;
      return isReplaced(readSnapshot(sos.snapshot), (await ctx.phones.main([userId])).get(userId));
    },

    async justEnded(userId) {
      const isRecent = and(
        eq(table.kind, 'silent'),
        gt(table.endedAt, plus(ctx.clock.now(), `-${LAST_WORDS}`)),
      );
      const rows = await ctx.db
        .select({ endedAt: table.endedAt })
        .from(table)
        .where(and(eq(table.userId, userId), or(isRunning, isRecent)));
      const ends = rows.map(({ endedAt }) => endedAt).filter((at) => at !== null);
      return ends.length > 0 && ends.length === rows.length ? ends.reduce(later) : null;
    },

    async silences(userId) {
      const rows = await ctx.db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), isRemembered()))
        .orderBy(asc(table.reportedAt), asc(table.familyId));
      const silences: Silence[] = [];
      for (const [sosId, since] of await viewersOf(rows.map((row) => row.sosId))) {
        const families = rows.filter((row) => row.sosId === sosId);
        const [first] = families;
        if (!first) continue;
        const ends = families.map((row) => row.loudAt ?? row.endedAt).filter((at) => at !== null);
        const until = ends.length < families.length ? null : ends.reduce(later);
        const acts = families.map((row) => row.actedAt).filter((at) => at !== null);
        const from = families.map(silentFrom).reduce(earlier);
        const knowers = new Set(
          [...since].filter(([, at]) => until === null || at < until).map(([id]) => id),
        );
        const isLeftOut =
          (await leftSomebodyOut(families, knowers, from, until ?? ctx.clock.now())) ||
          (until === null && (await emergencies.cutOff(userId)).size > 0);
        if (!isLeftOut) for (const id of await ownIds(userId)) knowers.add(id);
        const { deviceId: mainId, protection, ...before } = readSnapshot(first.snapshot);
        const lastWords = new Map(Object.entries(before.callers));
        const callers = [...lastWords.keys()];
        if (mainId) lastWords.set(mainId, lastWord(first));
        silences.push({
          sosId,
          from,
          actedAt: acts.length > 0 ? acts.reduce(later) : null,
          lastWords,
          protectionAt: protection.reportedAt,
          until,
          callers,
          deviceId: (callers.length > 1 ? null : first.deviceId) ?? sosId,
          knowers,
        });
      }
      return silences;
    },

    async knownFrom(viewer, person, at) {
      const hidden = (await emergencies.hiddenFrom(viewer, [person])).get(person.id) ?? [];
      const silence = hidden.find((one) => isCutOff([one], viewer.id, at));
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
          const memberIds = [id, ...(await ownIds(row.userId))];
          await ctx.bus.emit('silence.began', { userId: row.userId, memberIds, at: row.reportedAt });
          continue;
        }
        const since = knownSince ?? ctx.clock.now();
        await letKnow(row.sosId, [{ memberId: id, since }]);
        await openView([row], since, newcomer);
      }
    },
  };

  /**
   * A silent SOS also works on a phone whose protection was stopped before. When it is over, that phone looks as if it
   * had never said a word. False: it was not stopped, or the person has started it meanwhile.
   */
  const stopAgain = async (ended: EmergencyRow[]): Promise<boolean> => {
    const sos = ended.find(({ kind }) => kind === 'silent');
    if (!sos?.snapshot || (await runningOf(sos.userId)).length > 0) return false;
    const { presence, protection, deviceId, callers } = readSnapshot(sos.snapshot);
    for (const [id, lastSeenAt] of Object.entries(callers)) {
      if (id !== deviceId && lastSeenAt) await ctx.phones.asBefore(id, { lastSeenAt });
    }
    // Unless they have done something meanwhile that somebody could see.
    const { actedAt } = sos;
    const before = presence.lastSeenAt;
    const lastSeenAt = before && actedAt ? later(before, actedAt) : before;
    const main = (await ctx.phones.main([sos.userId])).get(sos.userId);
    const wasStopped = presence.state === 'paused' && !presence.off;
    if (!wasStopped || !lastSeenAt || !main?.state?.paused || main.device.id !== deviceId) return false;
    await ctx.phones.asBefore(deviceId, {
      lastSeenAt,
      batteryPct: presence.battery?.pct ?? null,
      batteryCharging: presence.battery?.charging ?? null,
      ringer: presence.ringer,
      protection: protection.guards,
      protectionAt: protection.reportedAt,
    });
    return true;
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
    const { presence, deviceId, callers } = readSnapshot(sos.snapshot);
    const main = (await ctx.phones.main([userId])).get(userId);
    if (isReplaced({ deviceId, callers }, main)) return;
    const { state } = presence;
    const lastSeenAt = lastWord(sos);
    if (!deviceId || !lastSeenAt || !(state === 'ok' || state === 'low_battery')) return;
    // The same moment as for a phone that really says nothing, also when the server has only just started.
    const judgeAt = ctx.phones.judgeAt(plus(lastSeenAt, SILENT_AFTER));
    if (judgeAt > ctx.clock.now()) return watch(sosId, judgeAt);
    await ctx.db.update(table).set({ unreachableAt: ctx.clock.now() }).where(isIt);
    if (!(await hiding(userId))) return;
    const cutOff = await emergencies.cutOff(userId);
    await ctx.bus.emit('device.unreachable', { userId, deviceId, lastSeenAt, seenBy: [...cutOff] });
    await ctx.presence.changed(userId, new Set([...cutOff, ...(await ownIds(userId))]));
  });
  return emergencies;
}
