import { createHmac } from 'node:crypto';
import { and, eq, isNull, lt, notExists, notInArray, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  licences as table,
  licenceYears,
  STORES,
  users,
  type LicenceRow,
  type Store,
} from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Text } from './i18n.ts';
import type { Channel } from './link/protocol.ts';
import { AppError } from './errors.ts';
import { OPENINGS } from './gate.ts';
import { Time } from './shapes.ts';
import { earlier, later, ms, plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    /** `again`: it had ended before, and something of the person still ran. */
    'licence.turn': { licenceId: string; again: boolean };
    /** The paid time is over as far as we know. The store knows better. */
    'licence.ask': { licenceId: string };
  }
}
declare module './bus.ts' {
  interface BusEvents {
    /** The app of this person is off from now on, or on again. */
    'person.off': { userId: string; off: boolean };
  }
}
declare module './notify.ts' {
  interface NotificationTypes {
    'licence.ended': Record<never, never>;
    'member.off': { memberId: string };
  }
}

export const LICENCE_STATES = ['trial', 'active', 'ended'] as const;

/** The licence as its owner sees it. */
export const Licence = z.object({
  state: z.enum(LICENCE_STATES),
  /**
   * When the trial or the paid time ends, or when it ended. Null: never. In the past although it is `active`: the
   * store still tries to collect the payment, or did not answer us yet.
   */
  until: Time.nullable(),
  renews: z.boolean(),
  /** What it is that runs, or ran last. Null as long as nothing was bought, and for a licence without an end. */
  kind: z.enum(['subscription', 'year']).nullable(),
  store: z.enum(STORES).nullable(),
  /** The name of the account at RevenueCat. */
  licenceId: z.guid(),
  /** Whether the person can call for help with the app and is called when somebody else does. */
  alarms: z.boolean(),
  /** The same for everybody: whether whoever is off still has `alarms`. So the others can say what gets through. */
  alarmsWhenOff: z.boolean(),
});
export type Licence = z.output<typeof Licence>;

/** A year bought once, which does not renew itself. The store does not say when it ends. */
export interface Year {
  /** The id of the purchase. */
  id: string;
  boughtAt: Date;
  /** False once the money was given back. */
  counts: boolean;
  store: Store | null;
  /** Paid with a test card. */
  isTest: boolean;
}
/** What the store says: the subscription, and every single year. */
export type StoreWord = Pick<LicenceRow, 'paidUntil' | 'renews' | 'store' | 'givesAccess'> & {
  years: Year[];
};
/** Asks the store what it says now, given what it said last. Null when it does not answer. */
export type AskStore = (licenceId: string, last: Omit<StoreWord, 'years'>) => Promise<StoreWord | null>;

/**
 * Seven days with everything for every e-mail address, then a subscription. The licence belongs to the address: it is
 * the same on every device, and when the account is deleted and made anew.
 *
 * Two things that are not the same: `state` is worked out from dates at every moment and decides what may be called.
 * `offSince` is written down, on every `Member` too, and is what the family sees: the app of this person is off, their
 * phone sends nothing and reminds of nothing. It comes with the end of the licence, or once nothing that they or the
 * others see running (an SOS, a timer, a trip, a question) runs any more. A silent SOS of their own does not delay it,
 * because whoever is left out would wonder why nothing is said.
 */
/** `channel` decides whether it can be read on a locked phone. Null when nothing else stops. */
export type SayMore = (
  me: Member,
  rest: Text,
) => Promise<{ to: string[]; channel: Channel; body: Text } | null>;

export interface Licences {
  /**
   * The licence of this address. The first time somebody signs in with it, the seven days begin; with `used` they are
   * over from the start.
   */
  begin(email: string, options?: { used?: boolean }): Promise<string>;
  /** A licence without an end, for accounts that are not of real people. */
  grant(email: string): Promise<string>;
  /** Sets it as wished, for testing. */
  set(email: string, values: Partial<Omit<LicenceRow, 'id'>>): Promise<string>;
  of(userId: string): Promise<Licence>;
  /** Of the module `licence`: where to ask. */
  askWith(ask: AskStore): void;
  /** Asks the store. If it does not answer nothing changes, and we ask again by ourselves. */
  check(licenceId: string): Promise<void>;
  /** The same within seconds and without waiting for it. */
  checkSoon(licenceId: string): Promise<void>;
  /** Asks about everybody. After an old database was put back it knows nothing of what was bought since then. */
  checkAll(): Promise<void>;
  /** Throws `licence_required` when the licence has ended and this route is not open any more, see `core/gate.ts`. */
  admit(userId: string, route: string): Promise<void>;
  /** Whether the app of this person is off. Where there is a `Member`, it is there as `offSince`. */
  isOff(userId: string): Promise<boolean>;
  /** Whether something runs that others rely on, see `whileRunning`. */
  isBusy(userId: string): Promise<boolean>;
  /** Whether alarms of others still reach this member. */
  hearsAlarms(member: Pick<Member, 'offSince'>): boolean;
  /**
   * Something that others rely on: the app is not switched off in the middle of it. When the licence has ended a person
   * can begin nothing of this any more, so it comes to an end.
   */
  whileRunning(name: string, isRunning: (userId: string) => Promise<boolean>): void;
  /**
   * What else stops with the app of this person and not everybody in the family may know. Whoever may reads `body`
   * instead of the notice for the others, which is handed over as `rest`.
   */
  alsoStops(say: SayMore): void;
}

export const TRIAL = '7d';
/** So long a licence outlives its end when the store says nothing, or says that it still tries to collect. */
const PATIENCE = '3d';
/** A renewal may reach us a little late. */
const ASK_AFTER = '10m';
/** While it tries to collect. */
const ASK_AGAIN = '1h';
const NO_ANSWER = '15m';
const YEAR = '365d';
/** Of everybody at once, so that the shop does not turn us away. */
const ASKED_A_SECOND = 2;
const LOOK_AGAIN = '1m';
/** After the end, if no account has it. Then nothing is known about the address any more. */
const KEPT = '365d';

const ENDLESS = {
  paidUntil: null,
  renews: false,
  givesAccess: true,
  yearsUntil: null,
  store: null,
  checkedAt: null,
} as const;

type Dates = Omit<LicenceRow, 'id' | 'offSince'>;

/** Until when somebody has everything without paying. */
export const freeDaysEnd = ({ trialStartedAt, freeUntil }: Pick<Dates, 'trialStartedAt' | 'freeUntil'>) =>
  freeUntil ?? plus(trialStartedAt, TRIAL);

/**
 * The end of seven free days that begin on this day, at the hour at which the person signed in for the first time. At
 * midnight they would end for whole families at once and wake them up.
 */
function sevenDaysFrom(day: Date, trialStartedAt: Date): Date {
  const daysBefore = Math.max(0, Math.ceil((day.getTime() - trialStartedAt.getTime()) / ms('1d')));
  return plus(plus(trialStartedAt, `${daysBefore}d`), TRIAL);
}

/** How a licence stands at a moment. `changesAt`: when that is no longer true if we hear nothing new. */
export function licenceAt(
  { trialStartedAt, freeUntil, paidUntil, renews, givesAccess, yearsUntil, store, checkedAt }: Dates,
  now: Date,
): Omit<Licence, 'licenceId' | 'alarms' | 'alarmsWhenOff'> & { changesAt: Date | null } {
  if (givesAccess && !paidUntil) {
    return { state: 'active', until: null, renews, kind: null, store, changesAt: null };
  }
  const paidLasts = givesAccess && paidUntil && plus(later(paidUntil, checkedAt ?? paidUntil), PATIENCE);
  const hasYear = yearsUntil !== null && now < yearsUntil;
  // Of the two the one that ends later, but whoever is going to pay again has to see that.
  if (paidLasts && now < paidLasts && (renews || !hasYear || paidUntil >= yearsUntil)) {
    return { state: 'active', until: paidUntil, renews, kind: 'subscription', store, changesAt: paidLasts };
  }
  if (hasYear) {
    return { state: 'active', until: yearsUntil, renews: false, kind: 'year', store, changesAt: yearsUntil };
  }
  const trialEnds = freeDaysEnd({ trialStartedAt, freeUntil });
  if (now < trialEnds) {
    return { state: 'trial', until: trialEnds, renews: false, kind: null, store: null, changesAt: trialEnds };
  }
  const [bought, kind] =
    yearsUntil && (!paidUntil || yearsUntil > paidUntil)
      ? [yearsUntil, 'year' as const]
      : [paidUntil, paidUntil && ('subscription' as const)];
  const until = bought ? later(bought, trialEnds) : trialEnds;
  return { state: 'ended', until, renews: false, kind, store, changesAt: null };
}

/** Says nothing about the address, and is the same for ever. */
export function licenceIdOf(secret: string, email: string): string {
  const hex = createHmac('sha256', secret).update(email.toLowerCase()).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join(
    '-',
  );
}

/** Before anything that was bought is over, the store is asked whether it goes on. */
function nextQuestion({ givesAccess, paidUntil, yearsUntil }: Dates, now: Date): Date | null {
  const soonest = plus(now, ASK_AGAIN);
  const ofYears = yearsUntil && plus(yearsUntil, `-${ASK_AGAIN}`);
  if (givesAccess && paidUntil) return later(plus(paidUntil, ASK_AFTER), soonest);
  return ofYears && ofYears > now ? ofYears : null;
}

const turnKey = (licenceId: string) => `licence:${licenceId}:turn`;
const askKey = (licenceId: string) => `licence:${licenceId}:ask`;
const offTag = (memberId: string) => `off:${memberId}`;

export function createLicences(ctx: Ctx): Licences {
  const { LICENCE_OPEN_UNTIL: openUntil, LICENCE_TEST_PURCHASES, LICENCE_SECRET, REVIEW_ACCOUNTS } = ctx.env;
  const isOpenForAlarms = ctx.env.LICENCE_ALARMS === 'open';
  const testers = REVIEW_ACCOUNTS.map(({ email, ended }) => ({
    id: licenceIdOf(LICENCE_SECRET, email),
    ended,
  }));
  let askStore: AskStore = async () => null;
  const running = new Map<string, (userId: string) => Promise<boolean>>();
  let sayMore: SayMore = async () => null;

  const viewOf = (row: LicenceRow, now: Date): Licence => {
    const { changesAt: _, ...licence } = licenceAt(row, now);
    return {
      ...licence,
      licenceId: row.id,
      alarms: row.offSince === null || isOpenForAlarms,
      alarmsWhenOff: isOpenForAlarms,
    };
  };

  /** The account keeps its id. So the secret is needed only for whoever is new, or comes back after deleting it. */
  const idOf = async (email: string): Promise<string> => {
    const [known] = await ctx.db
      .select({ id: users.licenceId })
      .from(users)
      .where(eq(users.email, email.toLowerCase()));
    return known?.id ?? licenceIdOf(LICENCE_SECRET, email);
  };
  const find = async (userId: string): Promise<LicenceRow | undefined> => {
    const [found] = await ctx.db
      .select({ licence: table })
      .from(users)
      .innerJoin(table, eq(table.id, users.licenceId))
      .where(eq(users.id, userId));
    return found?.licence;
  };
  const rowOf = async (userId: string): Promise<LicenceRow> => {
    const row = await find(userId);
    if (!row) throw new AppError('unauthorized');
    return row;
  };

  const lock = async (id: string): Promise<LicenceRow | undefined> =>
    (await ctx.db.select().from(table).where(eq(table.id, id)).for('no key update'))[0];

  const hasSomethingRunning = async (userId: string): Promise<boolean> => {
    for (const isRunning of running.values()) if (await isRunning(userId)) return true;
    return false;
  };

  const others = async (me: Member): Promise<string[]> =>
    (await ctx.access.family(me.familyId)).map((member) => member.id).filter((id) => id !== me.id);

  /** Phones and screens, theirs and those of the family, learn that this app is off or on again. */
  const spread = async (userId: string, mine: Member[], off: boolean): Promise<void> => {
    await ctx.deviceConfig.touch([userId]);
    // Whose app is off sees nobody, so the others are seen by one person less.
    for (const me of mine) await ctx.shares.announce([me.id, ...(await others(me))]);
    await ctx.presence.changed(userId);
    // Whoever is left out of a silent SOS learns it like everybody else: it has nothing to do with the phone.
    const cutOff = await ctx.emergencies.cutOff(userId);
    if (cutOff.size > 0) await ctx.presence.changed(userId, cutOff);
    ctx.ws.follow([userId]);
    await ctx.bus.emit('person.off', { userId, off });
  };

  const switchOff = async (userId: string): Promise<void> => {
    const mine = await ctx.access.memberships(userId);
    await ctx.link.forget({ memberIds: mine.map((me) => me.id) });
    await spread(userId, mine, true);
    await ctx.tellPerson(userId, {
      type: 'licence.ended',
      priority: 'high',
      channel: 'safety',
      title: { key: 'licence.endedTitle' },
      body: { key: `licence.${isOpenForAlarms ? 'endedBody' : 'endedBodyClosed'}` },
      tag: 'licence',
      link: '/licence',
      ttl: '30d',
      data: {},
    });
    for (const me of mine) {
      const everybody = await others(me);
      const notice = {
        type: 'member.off' as const,
        familyId: me.familyId,
        about: me.id,
        evenFrozen: true,
        title: { key: 'licence.offTitle' as const, params: { name: me.displayName } },
        tag: offTag(me.id),
        link: `/member/${me.id}`,
        ttl: '7d' as const,
        data: { memberId: me.id },
      };
      const rest: Text = { key: isOpenForAlarms ? 'licence.offBody' : 'licence.offBodyClosed' };
      const more = await sayMore(me, rest);
      const inside = everybody.filter((id) => more?.to.includes(id));
      if (more) await ctx.notify({ ...notice, to: inside, channel: more.channel, body: more.body });
      await ctx.notify({
        ...notice,
        to: everybody.filter((id) => !inside.includes(id)),
        channel: 'safety',
        body: rest,
      });
    }
  };

  const switchOn = async (userId: string): Promise<void> => {
    const mine = await ctx.access.memberships(userId);
    await spread(userId, mine, false);
    for (const me of mine) await ctx.link.withdraw(await others(me), offTag(me.id));
  };

  const lookAt = (licenceId: string, runAt: Date, again = false): Promise<void> =>
    ctx.jobs.schedule({
      key: turnKey(licenceId),
      kind: 'licence.turn',
      runAt,
      payload: { licenceId, again },
    });
  const askAt = (licenceId: string, runAt: Date): Promise<void> =>
    ctx.jobs.schedule({ key: askKey(licenceId), kind: 'licence.ask', runAt, payload: { licenceId } });

  /** Brings everything that hangs on a licence up to date with it. Safe to run at any time and to repeat. */
  const turn = (licenceId: string, isNews: boolean): Promise<void> =>
    ctx.db.transaction(async (tx) => {
      const row = await lock(licenceId);
      if (!row) return;
      const now = ctx.clock.now();
      const { state, changesAt } = licenceAt(row, now);
      const [person] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.licenceId, licenceId), isNull(users.deletedAt)));
      if (changesAt) await lookAt(licenceId, changesAt);
      else await ctx.jobs.cancel(turnKey(licenceId));
      const askNext = nextQuestion(row, now);
      if (askNext) await askAt(licenceId, askNext);
      else await ctx.jobs.cancel(askKey(licenceId));

      const isOff = row.offSince !== null;
      const shallBeOff = state === 'ended';
      const waits = shallBeOff && !isOff && person && (await hasSomethingRunning(person.id));
      if (waits) await lookAt(licenceId, plus(now, LOOK_AGAIN), true);
      const offSince = isOff === shallBeOff || waits ? row.offSince : shallBeOff ? now : null;
      const changes = offSince !== row.offSince;
      if (changes) await tx.update(table).set({ offSince }).where(eq(table.id, licenceId));
      if (!person) return;
      if (changes) await (shallBeOff ? switchOff : switchOn)(person.id);
      if (changes || isNews) {
        ctx.ws.toPerson(person.id, { type: 'licence.changed', data: viewOf({ ...row, offSince }, now) });
      }
    });

  const write = (licenceId: string, values: Partial<Dates>): Promise<void> =>
    ctx.db.transaction(async (tx) => {
      const before = await lock(licenceId);
      if (!before) return;
      const now = ctx.clock.now();
      await tx.update(table).set(values).where(eq(table.id, licenceId));
      const summary = (row: Dates) => JSON.stringify({ ...licenceAt(row, now), changesAt: null });
      await turn(licenceId, summary(before) !== summary({ ...before, ...values }));
    });

  /**
   * Counts the single years that we have not counted, each from the end of what the person has by then, so that nothing
   * paid is lost. Money that was given back takes its year with it.
   */
  const countYears = async (row: LicenceRow, years: Year[]): Promise<Date | null> => {
    const known = await ctx.db.select().from(licenceYears).where(eq(licenceYears.licenceId, row.id));
    const counted = new Set(known.filter(({ counts }) => counts).map(({ purchaseId }) => purchaseId));
    const now = ctx.clock.now();
    let until = row.yearsUntil;
    const inOrder = years.toSorted((a, b) => +a.boughtAt - +b.boughtAt);
    for (const { id: purchaseId, boughtAt, counts, isTest } of inOrder) {
      if (counted.has(purchaseId) === counts) continue;
      if (counts) {
        const others = [freeDaysEnd(row), row.givesAccess ? row.paidUntil : null, until];
        const starts = others.filter((end) => end !== null).reduce(later, boughtAt);
        until = plus(starts, YEAR);
      } else if (until) until = later(plus(until, `-${YEAR}`), earlier(until, now));
      await ctx.db
        .insert(licenceYears)
        .values({ licenceId: row.id, purchaseId, boughtAt, counts, isTest })
        .onConflictDoUpdate({ target: [licenceYears.licenceId, licenceYears.purchaseId], set: { counts } });
    }
    return until;
  };

  /** What the store answered to a question. Told by us alone, so that nobody can say something else in its name. */
  const learn = (licenceId: string, { years, ...word }: StoreWord, askedAt: Date): Promise<void> =>
    ctx.db.transaction(async () => {
      const before = await lock(licenceId);
      // An answer that was long on its way knows nothing of what was bought meanwhile.
      if (!before || (before.checkedAt && before.checkedAt > askedAt)) return;
      const now = ctx.clock.now();
      let { paidUntil } = word;
      if (!word.givesAccess) {
        // Money that was given back ends it before the time that was paid, and at that moment for good.
        const ends = before.givesAccess ? now : (before.paidUntil ?? now);
        const paid = paidUntil ?? before.paidUntil;
        paidUntil = paid && earlier(paid, ends);
      }
      const yearsUntil = await countYears({ ...before, ...word, paidUntil }, years);
      const store = word.store ?? years.at(-1)?.store ?? before.store;
      await write(licenceId, { ...word, paidUntil, yearsUntil, store, checkedAt: askedAt });
    });

  const check: Licences['check'] = async (licenceId) => {
    const [last] = await ctx.db.select().from(table).where(eq(table.id, licenceId));
    // One that we have given without an end is none of the store's business.
    if (!last || (last.givesAccess && !last.checkedAt)) return;
    const { paidUntil, renews, store, givesAccess } = last;
    const askedAt = ctx.clock.now();
    const word = await askStore(licenceId, { paidUntil, renews, store, givesAccess });
    if (word) await learn(licenceId, word, askedAt);
    // Also for whoever has nothing yet: perhaps they have just paid.
    else await askAt(licenceId, plus(ctx.clock.now(), NO_ANSWER));
  };

  const begin: Licences['begin'] = async (email, { used = false } = {}) => {
    const id = await idOf(email);
    const now = ctx.clock.now();
    const trialStartedAt = used ? plus(now, `-${TRIAL}`) : now;
    const freeUntil = !used && openUntil && now < openUntil ? sevenDaysFrom(openUntil, now) : null;
    const { rowCount } = await ctx.db
      .insert(table)
      .values({ id, trialStartedAt, freeUntil })
      .onConflictDoNothing();
    if (rowCount) await turn(id, false);
    return id;
  };

  /**
   * `LICENCE_OPEN_UNTIL`: the seven free days of everybody begin on that day, also of whoever has used them up. It is
   * written down, so what somebody has read in the app stays true when the day is changed or the setting is gone. Not
   * for the account that shows the testers of the shops the page that sells.
   */
  const openForAll = async (day: Date): Promise<void> => {
    const onSale = testers.filter(({ ended }) => ended).map(({ id }) => id);
    const isBehind = or(isNull(table.freeUntil), lt(table.freeUntil, plus(day, TRIAL)));
    const behind = await ctx.db
      .select({ id: table.id, trialStartedAt: table.trialStartedAt })
      .from(table)
      .where(and(isBehind, notInArray(table.id, onSale)));
    for (const { id, trialStartedAt } of behind) {
      await write(id, { freeUntil: sevenDaysFrom(day, trialStartedAt) });
    }
  };

  /**
   * Years that were bought with a test card no longer count. Whoever had one gets seven days again, so that nobody is
   * switched off without a word.
   */
  const forgetTests = (licenceId: string): Promise<void> =>
    ctx.db.transaction(async (tx) => {
      const row = await lock(licenceId);
      if (!row) return;
      const counting = and(eq(licenceYears.licenceId, licenceId), eq(licenceYears.counts, true));
      const { rowCount } = await tx
        .update(licenceYears)
        .set({ counts: false })
        .where(and(counting, eq(licenceYears.isTest, true)));
      const isLeft = (await tx.$count(licenceYears, counting)) > 0;
      const yearsUntil = row.yearsUntil && isLeft ? plus(row.yearsUntil, `-${(rowCount ?? 0) * 365}d`) : null;
      const freeUntil = later(freeDaysEnd(row), sevenDaysFrom(ctx.clock.now(), row.trialStartedAt));
      await write(licenceId, { yearsUntil, freeUntil });
    });

  ctx.cleanup.add('licences.settings', async (now) => {
    if (openUntil && now < openUntil) await openForAll(openUntil);
    if (LICENCE_TEST_PURCHASES) return;
    const isOfTester = testers.map(({ id }) => id);
    const tested = await ctx.db
      .selectDistinct({ id: licenceYears.licenceId })
      .from(licenceYears)
      .where(
        and(
          eq(licenceYears.isTest, true),
          eq(licenceYears.counts, true),
          notInArray(licenceYears.licenceId, isOfTester),
        ),
      );
    for (const { id } of tested) await forgetTests(id);
  });

  ctx.jobs.handle('licence.turn', ({ licenceId, again }) => turn(licenceId, !again));
  ctx.jobs.handle('licence.ask', ({ licenceId }) => check(licenceId), { transaction: false });
  ctx.cleanup.add('licences', async (now) => {
    const long = plus(now, `-${KEPT}`);
    const isUsed = ctx.db.select({ id: users.id }).from(users).where(eq(users.licenceId, table.id));
    const isLongOver = (end: typeof table.paidUntil | typeof table.yearsUntil | typeof table.freeUntil) =>
      or(isNull(end), lt(end, long));
    await ctx.db
      .delete(table)
      .where(
        and(
          lt(table.trialStartedAt, plus(long, `-${TRIAL}`)),
          isLongOver(table.freeUntil),
          isLongOver(table.paidUntil),
          isLongOver(table.yearsUntil),
          notExists(isUsed),
        ),
      );
    // A net below the jobs: nobody stays switched on, or loses what they have paid for, because one was lost.
    const paidIsOver = lt(table.paidUntil, plus(now, `-${ASK_AGAIN}`));
    const toAsk = await ctx.db
      .select({ licenceId: table.id })
      .from(table)
      .where(and(eq(table.givesAccess, true), paidIsOver));
    for (const payload of toAsk) {
      const key = askKey(payload.licenceId);
      await ctx.jobs.ensure({ key, kind: 'licence.ask', runAt: now, payload });
    }
    const toLookAt = await ctx.db
      .select({ licenceId: table.id })
      .from(table)
      .where(
        and(
          isNull(table.offSince),
          lt(table.trialStartedAt, plus(now, `-${TRIAL}`)),
          or(isNull(table.freeUntil), lt(table.freeUntil, now)),
          or(eq(table.givesAccess, false), lt(table.paidUntil, plus(now, `-${PATIENCE}`))),
          or(isNull(table.yearsUntil), lt(table.yearsUntil, now)),
        ),
      );
    for (const { licenceId } of toLookAt) {
      const payload = { licenceId, again: true };
      await ctx.jobs.ensure({ key: turnKey(licenceId), kind: 'licence.turn', runAt: now, payload });
    }
  });

  const licences: Licences = {
    begin,
    grant: (email) => licences.set(email, ENDLESS),
    async set(email, values) {
      const id = await begin(email);
      await write(id, values);
      return id;
    },
    of: async (userId) => viewOf(await rowOf(userId), ctx.clock.now()),

    askWith(ask) {
      askStore = ask;
    },
    check,
    checkSoon: (licenceId) => askAt(licenceId, ctx.clock.now()),
    async checkAll() {
      const now = ctx.clock.now();
      const all = await ctx.db.select({ id: table.id }).from(table);
      for (const [index, { id }] of all.entries()) await askAt(id, plus(now, `${index / ASKED_A_SECOND}s`));
    },

    async admit(userId, route) {
      const row = await rowOf(userId);
      if (licenceAt(row, ctx.clock.now()).state !== 'ended') return;
      const opening = OPENINGS.get(route);
      if (opening === 'always') return;
      if (opening && row.offSince === null) return;
      if (opening === 'alarm' && (isOpenForAlarms || (await ctx.emergencies.running(userId)))) return;
      throw new AppError('licence_required');
    },

    isOff: async (userId) => Boolean((await find(userId))?.offSince),
    isBusy: hasSomethingRunning,
    hearsAlarms: ({ offSince }) => offSince === null || isOpenForAlarms,

    whileRunning(name, isRunning) {
      if (running.has(name)) throw new Error(`${name} already says what is running`);
      running.set(name, isRunning);
    },
    alsoStops(say) {
      sayMore = say;
    },
  };
  return licences;
}
