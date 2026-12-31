import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  alarms as table,
  devices,
  envelopes,
  reached,
  type Circle,
  type DuringSilentSos,
} from '../db/schema/index.ts';
import { isCarer, type Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Notification, NotificationType } from './notify.ts';
import { plus, type Duration } from './time.ts';

export type { Circle, DuringSilentSos };

/**
 * What must not end with nobody, by kind, with what its handler needs. A module adds its own in its folder:
 *
 *   declare module '../../core/alarms.ts' {
 *     interface AlarmPayloads { 'timer.alert': { timerId: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface AlarmPayloads {}
export type AlarmKind = keyof AlarmPayloads;

export interface AlarmRound {
  /** Whom it is about. */
  person: Member;
  /** Who is told now. */
  receivers: Member[];
  /**
   * Who is not told, because they know of the silent SOS from which others are left out. Those others must find them
   * in every list of who was told. With them alone in a circle there are no `receivers`, and the text goes to nobody.
   */
  spared: Member[];
  circle: Circle;
}
/** What they are told. Only `high` and `critical` notifications can reach somebody. */
export type AlarmText = {
  [T in NotificationType]: Omit<Notification<T>, 'familyId' | 'to' | 'about' | 'priority'> & {
    priority: 'high' | 'critical';
  };
}[NotificationType];

declare module './jobs.ts' {
  interface JobPayload {
    'alarm.circle': { kind: string; key: string };
  }
}
declare module './bus.ts' {
  interface BusEvents {
    /**
     * Somebody was reached. Comes once for every envelope that did it and for every `ctx.alarms.answered`, so what
     * listens must be harmless to repeat.
     */
    'person.reached': {
      familyId: string;
      memberId: string;
      userId: string;
      tag: string;
      /** Of the envelope. Null when they answered something that was never sent to them. */
      type: string | null;
      data: Record<string, unknown>;
      at: Date;
    };
  }
}

export interface Alarms {
  /**
   * Who was really reached by the notification with this tag: their main device made itself heard, or they answered on
   * any device. Known for 30 days.
   */
  reached(tag: string, memberIds: string[]): Promise<Set<string>>;
  /** They are told something new with a tag they have had before, so from here on only this counts. */
  countAnew(tag: string, memberIds: string[]): Promise<void>;
  /** Whom the alarm with this tag was told to. */
  told(tag: string): Promise<Set<string>>;
  /**
   * They answered, in whatever way. They count as reached, and the notification disappears from their devices, but not
   * from the one in `except`, where they are perhaps still looking at it.
   */
  answered(member: Member, tag: string, options?: { except?: string | undefined }): Promise<void>;

  /**
   * How an alarm of this kind is told. Runs in a transaction: write down who is told, because from now on they may see
   * it, and return the notification, or null when it is over meanwhile.
   */
  handle<K extends AlarmKind>(
    kind: K,
    tell: (payload: AlarmPayloads[K], round: AlarmRound) => Promise<AlarmText | null>,
    options?: {
      /** Who is told, one after the other. When left out the people in `first`, the close contacts, the family. */
      circles?: readonly Circle[];
      /**
       * Whom to look for when the person has been taken out of the family, by member id. Null: they are still in it, so
       * whoever is close to them and in the family at that moment.
       */
      peopleThen?: (payload: AlarmPayloads[K]) => Promise<PeopleThen | null>;
    },
  ): void;
  /**
   * Tells the first of its circles that has anybody in it. 20 seconds later (after the admins and caregivers 5 minutes),
   * if nobody was reached, the next one as well, and so on. Nobody is told twice, and the person never. The same kind
   * and key again does nothing. Whose app is off because their licence has ended is told only with the family: nobody
   * has to wait for them, and nobody is left alone because of them. Returns who was told at once.
   *
   * `duringSilentSos`: while the person is in a silent SOS, `known` tells only those who know of it. With `leftOut`,
   * and for an alarm that was raised before the SOS, it goes on as if there were none for those who were left out;
   * whoever knows of the SOS gets nothing, and counts as reached when their phone answers: if it does not, others are
   * looked for as usual. `insteadOf`: the key of the one that this replaces, because whoever had heard that is gone. It
   * goes on for the same people.
   */
  raise<K extends AlarmKind>(alarm: {
    kind: K;
    key: string;
    payload: AlarmPayloads[K];
    about: Member;
    first?: string[];
    duringSilentSos?: DuringSilentSos;
    insteadOf?: string | undefined;
  }): Promise<string[]>;
  /** It is over: nobody else is told. */
  stop(kind: AlarmKind, key: string): Promise<void>;
}

/** The people around somebody at the moment in which they were taken out of the family. */
export interface PeopleThen {
  close: string[];
  /** All of them, the close contacts too. */
  family: string[];
}

/** What a receipt says about being reached. */
export interface Reaching {
  tag: string;
  familyId: string;
  memberId: string;
  userId: string;
  type: string | null;
  data: Record<string, unknown>;
  at: Date;
}

const USUAL_CIRCLES = ['first', 'close', 'family'] as const;
/** So long a phone has to make itself heard before the next circle is told. */
export const NEXT_AFTER: Duration = '20s';
/** After this one comes everybody, children too, so it gets more time. */
export const AFTER_CARERS: Duration = '5m';

export async function countAsReached(ctx: Ctx, reaching: Reaching): Promise<void> {
  const { tag, memberId, at } = reaching;
  await ctx.db
    .insert(reached)
    .values({ tag, memberId, at })
    .onConflictDoUpdate({
      target: [reached.tag, reached.memberId],
      set: { at: sql`greatest(${reached.at}, excluded.at)` },
    });
  await ctx.bus.emit('person.reached', reaching);
}

export function createAlarms(ctx: Ctx): Alarms {
  interface Handler {
    tell: (payload: never, round: AlarmRound) => Promise<AlarmText | null>;
    circles: readonly Circle[];
    peopleThen?: ((payload: never) => Promise<PeopleThen | null>) | undefined;
  }
  const handlers = new Map<string, Handler>();
  const jobKey = (kind: string, key: string) => `alarm:${kind}:${key}`;
  const isThis = (kind: string, key: string) => and(eq(table.kind, kind), eq(table.key, key));

  const peopleOf = async (
    circle: Circle,
    person: Member,
    firstIds: string[] | null,
    then: PeopleThen | null,
  ): Promise<Member[]> => {
    const everybody = then ? await ctx.access.everybody(person.familyId) : [];
    const these = (ids: string[]) => everybody.filter((member) => ids.includes(member.id));
    if (circle === 'close') return then ? these(then.close) : ctx.access.alarmContacts(person);
    const family = then ? these(then.family) : await ctx.access.family(person.familyId);
    if (circle === 'family') return family;
    return family.filter((member) => (circle === 'carers' ? isCarer(member) : firstIds?.includes(member.id)));
  };

  /** Whether one of these phones would be heard now. For people who are not told, so that it can only be asked. */
  const wouldHear = async (people: Member[]): Promise<boolean> => {
    for (const { userId } of people) if (await ctx.link.answers(userId)) return true;
    return false;
  };

  /**
   * Tells the next circle that has anybody, unless somebody was reached. Safe to run late and to run again. Returns who
   * was told.
   */
  const goOn = async (kind: string, key: string): Promise<string[]> => {
    const [alarm] = await ctx.db.select().from(table).where(isThis(kind, key)).for('update');
    if (!alarm || alarm.stoppedAt) return [];
    const { familyId, memberId, toldIds, tag } = alarm;
    const everybody = await ctx.access.everybody(familyId);
    const person = everybody.find((member) => member.id === memberId);
    const handler = handlers.get(kind);
    if (!person || !handler) throw new Error(`An alarm of kind ${kind} cannot be told`);

    const knowers = await ctx.emergencies.knowers(person.userId);
    const asIfNothing = knowers !== null && alarm.duringSilentSos === 'leftOut';
    const isSpared = ({ id }: Member) => asIfNothing && knowers.has(id);
    if (tag && (await alarms.reached(tag, toldIds)).size > 0) return [];
    // What they had been told before the SOS was taken from their phones when it began.
    if (await wouldHear(everybody.filter((one) => toldIds.includes(one.id) && isSpared(one)))) return [];

    const { tell, circles, peopleThen } = handler;
    const then = (await peopleThen?.(alarm.payload as never)) ?? null;
    const done = alarm.circle ? circles.indexOf(alarm.circle) + 1 : 0;
    for (const circle of circles.slice(done)) {
      const people = (await peopleOf(circle, person, alarm.firstIds, then)).filter(
        (one) =>
          one.id !== person.id &&
          !toldIds.includes(one.id) &&
          (!one.offSince || (circle === 'family' && ctx.licence.hearsAlarms(one))),
      );
      const receivers = people.filter(({ id }) => !knowers || knowers.has(id) !== asIfNothing);
      const spared = people.filter(isSpared);
      if (receivers.length + spared.length === 0) continue;
      const text = await tell(alarm.payload as never, { person, receivers, spared, circle });
      if (!text) return [];
      const ids = receivers.map((receiver) => receiver.id);
      await alarms.countAnew(text.tag, ids);
      await ctx.db
        .update(table)
        .set({ circle, toldIds: [...toldIds, ...ids], tag: text.tag })
        .where(isThis(kind, key));
      await ctx.notify({ ...text, familyId, to: ids, about: person.id, evenFrozen: asIfNothing });
      if (circle === 'family' || (await wouldHear(spared))) return ids;
      const runAt = plus(ctx.clock.now(), circle === 'carers' ? AFTER_CARERS : NEXT_AFTER);
      await ctx.jobs.schedule({
        key: jobKey(kind, key),
        kind: 'alarm.circle',
        runAt,
        payload: { kind, key },
      });
      return ids;
    }
    return [];
  };

  const alarms: Alarms = {
    async reached(tag, memberIds) {
      if (memberIds.length === 0) return new Set();
      const rows = await ctx.db
        .select({ id: reached.memberId })
        .from(reached)
        .where(and(eq(reached.tag, tag), inArray(reached.memberId, memberIds)));
      return new Set(rows.map((row) => row.id));
    },

    async countAnew(tag, memberIds) {
      if (memberIds.length === 0) return;
      await ctx.db.delete(reached).where(and(eq(reached.tag, tag), inArray(reached.memberId, memberIds)));
    },

    async told(tag) {
      const rows = await ctx.db.select({ toldIds: table.toldIds }).from(table).where(eq(table.tag, tag));
      return new Set(rows.flatMap((row) => row.toldIds));
    },

    answered: ({ id, familyId, userId }, tag, { except } = {}) =>
      ctx.db.transaction(async () => {
        const [last] = await ctx.db
          .select({ type: envelopes.type, body: envelopes.body })
          .from(envelopes)
          .innerJoin(devices, eq(devices.id, envelopes.deviceId))
          .where(and(eq(devices.userId, userId), eq(envelopes.memberId, id), eq(envelopes.replaceKey, tag)))
          .orderBy(desc(envelopes.number))
          .limit(1);
        await countAsReached(ctx, {
          tag,
          familyId,
          memberId: id,
          userId,
          type: last?.type ?? null,
          data: (last?.body as { data: Record<string, unknown> } | undefined)?.data ?? {},
          at: ctx.clock.now(),
        });
        await ctx.link.withdraw([id], tag, { exceptDevice: except });
      }),

    handle(kind, tell, { circles = USUAL_CIRCLES, peopleThen } = {}) {
      if (handlers.has(kind)) throw new Error(`Alarms of kind ${kind} already have a handler`);
      handlers.set(kind, { tell, circles, peopleThen });
    },

    raise: ({ kind, key, payload, about, first, duringSilentSos = 'known', insteadOf }) =>
      ctx.db.transaction(async (tx) => {
        const isSilent = (await ctx.emergencies.knowers(about.userId)) !== null;
        const [before] =
          insteadOf === undefined ? [] : await tx.select().from(table).where(isThis(kind, insteadOf));
        const { rowCount } = await tx
          .insert(table)
          .values({
            kind,
            key,
            familyId: about.familyId,
            memberId: about.id,
            payload,
            firstIds: first ?? null,
            // Whoever is left out of an SOS that starts now has seen this one begin, so they must see it go on.
            duringSilentSos: isSilent ? (before?.duringSilentSos ?? duringSilentSos) : 'leftOut',
            createdAt: ctx.clock.now(),
          })
          .onConflictDoNothing();
        return rowCount ? goOn(kind, key) : [];
      }),

    stop: (kind, key) =>
      ctx.db.transaction(async (tx) => {
        await tx.update(table).set({ stoppedAt: ctx.clock.now() }).where(isThis(kind, key));
        await ctx.jobs.cancel(jobKey(kind, key));
      }),
  };

  ctx.jobs.handle('alarm.circle', async ({ kind, key }) => {
    await goOn(kind, key);
  });
  // Kept for a while after the end, so that a module that raises it again after a failure disturbs nobody.
  ctx.cleanup.add('alarms', async (now) => {
    await ctx.db.delete(table).where(lt(table.createdAt, plus(now, '-2d')));
    await ctx.db.delete(reached).where(lt(reached.at, plus(now, '-30d')));
  });
  return alarms;
}
