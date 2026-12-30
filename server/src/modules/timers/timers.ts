import { and, asc, eq, inArray, isNotNull, isNull, or, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import {
  members,
  timerAlerts,
  timers,
  type TimerAlertRow,
  type TimerRow,
  type TimerStatus,
} from '../../db/schema/index.ts';
import { spare } from '../checkins/spared.ts';
import { listeners } from '../safety/listeners.ts';
import { tellEnd, tellExtended, tellOver } from './messages.ts';
import type { NewTimer, Timer as TimerView } from './shapes.ts';

/** A timer with everybody it concerns, first the chosen people in their order. */
export interface Timer extends TimerRow {
  people: TimerAlertRow[];
}

const GRACE_SEC = 120;
/** An alert ends by itself after so long. */
export const ALERT_LASTS = '12h';
/** While it runs, the phone records the way for those who would come to help. */
const ON_THE_WAY_SEC = 60;

export const tags = {
  /** The loud reminder, from the server and from the phone itself. */
  due: (id: string) => `timer:${id}`,
  /** Every alert has its own, because who was reached is counted by tag. */
  alert: ({ id, alerts }: Pick<TimerRow, 'id' | 'alerts'>) => `timer:${id}:${alerts}`,
  read: (tag: string) => /^timer:([0-9a-f-]{36}):\d+$/.exec(tag)?.[1],
};
export const alarmKey = ({ id, alerts }: Pick<TimerRow, 'id' | 'alerts'>) => `${id}:${alerts}`;
/** Of the grant and of the live position. */
export const reasonOf = (id: string) => `timer:${id}`;

export const chosenIds = ({ people }: Timer) =>
  people.filter((one) => one.position !== null).map((one) => one.memberId);
export const toldIds = ({ people }: Timer) =>
  people.filter((one) => one.toldAt !== null).map((one) => one.memberId);
/** The person, and from the alert on the people they chose. */
const maySee = (timer: Timer, memberId: string) =>
  timer.memberId === memberId ||
  timer.people.some((one) => one.memberId === memberId && one.position !== null && one.toldAt !== null);

async function withPeople(ctx: Ctx, rows: TimerRow[]): Promise<Timer[]> {
  const ids = rows.map((row) => row.id);
  const people =
    ids.length === 0
      ? []
      : await ctx.db
          .select()
          .from(timerAlerts)
          .where(inArray(timerAlerts.timerId, ids))
          .orderBy(asc(timerAlerts.position), asc(timerAlerts.toldAt), asc(timerAlerts.memberId));
  return rows.map((row) => ({ ...row, people: people.filter((one) => one.timerId === row.id) }));
}

/** Only to look at them. */
export const openTimers = async (ctx: Ctx, where: SQL): Promise<Timer[]> =>
  withPeople(
    ctx,
    await ctx.db
      .select()
      .from(timers)
      .where(and(where, isNull(timers.finishedAt))),
  );

/** Reads a timer in order to change it. "İyiyim" and the alert wait for each other here, so only one of them happens. */
async function lock(ctx: Ctx, where: SQL | undefined): Promise<Timer | null> {
  const rows = await ctx.db.select().from(timers).where(where).for('update');
  return (await withPeople(ctx, rows))[0] ?? null;
}
export const lockOne = (ctx: Ctx, id: string) => lock(ctx, eq(timers.id, id));
export const lockOpen = (ctx: Ctx, memberId: string) =>
  lock(ctx, and(eq(timers.memberId, memberId), isNull(timers.finishedAt)));

export const view = (timer: Timer): TimerView => ({
  ...timer,
  alertIds: chosenIds(timer),
  told: timer.people.flatMap(({ memberId, toldAt: at, reachedAt }) =>
    at ? [{ memberId, at, reachedAt }] : [],
  ),
});

/** One's own, and those of others who did not say "İyiyim" and chose this member to hear of it. */
export async function activeOf(ctx: Ctx, me: Member): Promise<TimerView[]> {
  const rows = await ctx.db
    .selectDistinct({ timer: timers })
    .from(timers)
    .leftJoin(timerAlerts, eq(timerAlerts.timerId, timers.id))
    .where(
      and(
        eq(timers.familyId, me.familyId),
        isNull(timers.finishedAt),
        or(eq(timers.memberId, me.id), and(eq(timerAlerts.memberId, me.id), isNotNull(timerAlerts.toldAt))),
      ),
    )
    .orderBy(asc(timers.startedAt));
  const all = await withPeople(
    ctx,
    rows.map((row) => row.timer),
  );
  return all.filter((timer) => maySee(timer, me.id)).map(view);
}

export async function timerOf(ctx: Ctx, me: Member, id: string): Promise<TimerView> {
  const rows = await ctx.db
    .select()
    .from(timers)
    .where(and(eq(timers.id, id), eq(timers.familyId, me.familyId)));
  const [timer] = await withPeople(ctx, rows);
  if (!timer || !maySee(timer, me.id)) throw new AppError('not_found');
  return view(timer);
}

/** For somebody who wants to do something with it: only the person themselves. */
async function lockOwn(ctx: Ctx, me: Member, id: string): Promise<Timer> {
  const timer = await lockOne(ctx, id);
  if (!timer || !maySee(timer, me.id)) throw new AppError('not_found');
  if (timer.memberId !== me.id) throw new AppError('forbidden');
  return timer;
}

/** Open screens fetch it again. */
export function changed(ctx: Ctx, timer: Timer): void {
  ctx.ws.toMembers([timer.memberId, ...toldIds(timer)], {
    type: 'timer.changed',
    familyId: timer.familyId,
    data: { id: timer.id, memberId: timer.memberId },
  });
}

/** The phone rings at the end, also without internet, and until then it records the way. */
async function run(ctx: Ctx, me: Member, { id, endsAt, graceSec }: TimerRow): Promise<void> {
  await ctx.jobs.schedule({
    key: `${reasonOf(id)}:due`,
    kind: 'timer.due',
    runAt: endsAt,
    payload: { timerId: id },
  });
  await ctx.live.request(me.userId, {
    reason: reasonOf(id),
    until: plus(endsAt, `${graceSec}s`),
    intervalSec: ON_THE_WAY_SEC,
  });
  await ctx.deviceConfig.touch([me.userId]);
}

export async function start(ctx: Ctx, me: Member, wanted: NewTimer): Promise<TimerView> {
  const chosen = await ctx.access.members(me, wanted.alertIds);
  if (chosen.some((member) => member.id === me.id)) {
    throw new AppError('invalid_request', { text: { key: 'timers.notYourself' } });
  }
  return ctx.db.transaction(async (tx) => {
    // Two devices that start at the same moment go through here one after the other.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, me.id)).for('no key update');
    const same = wanted.id ? await lockOne(ctx, wanted.id) : null;
    if (same) {
      if (same.memberId !== me.id) throw new AppError('conflict');
      return view(same);
    }
    const open = await lockOpen(ctx, me.id);
    if (open) {
      const text = { key: 'timers.alreadyRunning' } as const;
      throw new AppError('conflict', { text, details: { timerId: open.id } });
    }

    // Whoever's app is off would hear nothing, and the person would rely on them.
    const hearing = chosen.filter((member) => !member.offSince);
    const [silent] = chosen;
    if (silent && hearing.length === 0) {
      throw new AppError('conflict', { text: { key: 'timers.off', params: { name: silent.displayName } } });
    }

    const now = ctx.clock.now();
    const [row] = await tx
      .insert(timers)
      .values({
        ...(wanted.id && { id: wanted.id }),
        familyId: me.familyId,
        memberId: me.id,
        note: wanted.note ?? null,
        startedAt: now,
        endsAt: plus(now, `${wanted.minutes}m`),
        graceSec: GRACE_SEC,
        status: 'running',
      })
      .returning();
    if (!row) throw new Error('No timer was stored');
    const people = await tx
      .insert(timerAlerts)
      .values(hearing.map((member, position) => ({ timerId: row.id, memberId: member.id, position })))
      .returning();
    const timer = { ...row, people };
    await run(ctx, me, timer);
    changed(ctx, timer);
    return view(timer);
  });
}

/**
 * More time. A running timer gets it on top; after the end it counts from now, and whoever was alerted hears that
 * all is well.
 */
export async function extend(
  ctx: Ctx,
  me: Member,
  id: string,
  { minutes, endsAt: seen }: { minutes: number; endsAt?: Date | undefined },
): Promise<TimerView> {
  return ctx.db.transaction(async (tx) => {
    const timer = await lockOwn(ctx, me, id);
    if (timer.finishedAt) throw new AppError('gone', { text: { key: 'timers.over' } });
    if (seen && seen.getTime() !== timer.endsAt.getTime()) return view(timer);
    const now = ctx.clock.now();
    const base = timer.status === 'running' ? timer.endsAt : now;
    const values = { status: 'running', endsAt: plus(base, `${minutes}m`), alertedAt: null } as const;
    await quiet(ctx, me, timer);
    await tx.update(timers).set(values).where(eq(timers.id, id));
    // Until the next alert the timer is a matter of the person alone again.
    await tx.delete(timerAlerts).where(and(eq(timerAlerts.timerId, id), isNull(timerAlerts.position)));
    await tx.update(timerAlerts).set({ toldAt: null, reachedAt: null }).where(eq(timerAlerts.timerId, id));
    const next: Timer = {
      ...timer,
      ...values,
      people: timer.people
        .filter((one) => one.position !== null)
        .map((one) => ({ ...one, toldAt: null, reachedAt: null })),
    };
    await run(ctx, me, next);
    changed(ctx, { ...next, people: timer.people });
    await tellExtended(ctx, next, me, await listeners(ctx, me, toldIds(timer)));
    return view(next);
  });
}

/** Nothing rings any more, and nobody sees more than before. */
async function quiet(ctx: Ctx, person: Pick<Member, 'id' | 'userId'>, timer: Timer): Promise<void> {
  await ctx.jobs.cancel(reasonOf(timer.id));
  await ctx.link.withdraw([person.id], tags.due(timer.id));
  if (timer.alerts > 0) await ctx.alarms.stop('timer.alert', alarmKey(timer));
  await ctx.grants.end(person.id, reasonOf(timer.id));
  await ctx.live.end(person.userId, reasonOf(timer.id));
}

/** It is over. Whom to tell is for the caller. */
export async function finish(
  ctx: Ctx,
  person: Pick<Member, 'id' | 'userId'>,
  timer: Timer,
  status: TimerStatus,
): Promise<Timer> {
  const values = { status, finishedAt: ctx.clock.now() };
  await ctx.db.update(timers).set(values).where(eq(timers.id, timer.id));
  await quiet(ctx, person, timer);
  await ctx.deviceConfig.touch([person.userId]);
  const ended = { ...timer, ...values };
  changed(ctx, ended);
  return ended;
}

/** "İyiyim" on the timer itself, or taking it back. After an alert both mean the same, and everybody hears it. */
export async function stop(
  ctx: Ctx,
  me: Member,
  id: string,
  how: { status: 'done' | 'cancelled'; at: Date },
): Promise<TimerView> {
  return ctx.db.transaction(async () => {
    const timer = await lockOwn(ctx, me, id);
    if (timer.finishedAt) return view(timer);
    if (timer.status === 'alerted') return view(await allWell(ctx, me, timer, how.at));
    return view(await finish(ctx, me, timer, how.status));
  });
}

async function allWell(ctx: Ctx, me: Member, timer: Timer, at: Date): Promise<Timer> {
  const ended = await finish(ctx, me, timer, 'done');
  await tellEnd(ctx, ended, me, await listeners(ctx, me, toldIds(timer)), at);
  return ended;
}

/** An "İyiyim" that is not said to the timer still ends one that has run out. Returns who hears it because of that. */
export async function endTimerWithOk(ctx: Ctx, me: Member, at: Date): Promise<string[]> {
  return ctx.db.transaction(async () => {
    const timer = await lockOpen(ctx, me.id);
    if (!timer || at < timer.endsAt) return [];
    if (timer.status === 'alerted') await allWell(ctx, me, timer, at);
    else await finish(ctx, me, timer, 'done');
    return toldIds(timer);
  });
}

/**
 * Twelve hours after the alert, or when the person has left the family: it ends without an "İyiyim". `quietly`: they
 * have deleted their account, so nothing more is written down about them.
 */
export async function giveUp(ctx: Ctx, timer: Timer, { quietly = false } = {}): Promise<void> {
  const person = (await ctx.access.everybody(timer.familyId)).find(({ id }) => id === timer.memberId);
  if (!person) throw new Error('A timer without a person');
  const isAlerted = timer.status === 'alerted';
  await finish(ctx, person, timer, isAlerted ? 'alerted' : 'cancelled');
  if (isAlerted && !quietly) {
    await tellOver(ctx, timer, person, await listeners(ctx, person, toldIds(timer)));
  }
}

/** An SOS says it louder and takes over. `knownBy`: only they know of it, for everybody else the alert goes on. */
export async function takeOver(
  ctx: Ctx,
  person: Member,
  { knownBy }: { knownBy: string[] | null },
): Promise<void> {
  await ctx.db.transaction(async () => {
    const timer = await lockOpen(ctx, person.id);
    if (!timer || timer.status === 'running') return;
    const told = toldIds(timer);
    if (!knownBy) {
      await ctx.link.withdraw(told, tags.alert(timer));
      await finish(ctx, person, timer, timer.status === 'alerted' ? 'alerted' : 'cancelled');
      return;
    }
    const knowers = (await ctx.access.family(person.familyId)).filter(
      ({ id }) => knownBy.includes(id) && told.includes(id),
    );
    await ctx.link.withdraw(
      knowers.map(({ id }) => id),
      tags.alert(timer),
    );
    await spare(ctx, tags.alert(timer), knowers);
  });
}
