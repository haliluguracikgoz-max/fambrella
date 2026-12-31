import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { AlarmRound, AlarmText } from '../../core/alarms.ts';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { timerAlerts, timers } from '../../db/schema/index.ts';
import { spare } from '../checkins/spared.ts';
import { waitingFor } from '../safety/listeners.ts';
import { alertText, tellDue, widerText } from './messages.ts';
import {
  alarmKey,
  ALERT_LASTS,
  around,
  changed,
  chosenIds,
  finish,
  giveUp,
  isInLoudSos,
  letSee,
  lockOne,
  reasonOf,
  tags,
  type Timer,
} from './timers.ts';

/** What happens when the time is up. The server keeps the time; every step is a job, so it survives a restart. */

/** So often the phone reports while somebody may be on the way to help. */
const LIVE_SEC = 10;

/** The time is up. The phone rings loudly, and still nobody else hears of it. */
export async function ring(ctx: Ctx, timerId: string): Promise<void> {
  const timer = await lockOne(ctx, timerId);
  if (timer?.status !== 'running') return;
  const now = ctx.clock.now();
  if (timer.endsAt > now) {
    const key = `${reasonOf(timerId)}:due`;
    return ctx.jobs.schedule({ key, kind: 'timer.due', runAt: timer.endsAt, payload: { timerId } });
  }
  const { person } = await around(ctx, timer);
  if (await isInLoudSos(ctx, person)) {
    await finish(ctx, person, timer, 'cancelled');
    return;
  }

  await ctx.db.update(timers).set({ status: 'due' }).where(eq(timers.id, timerId));
  await tellDue(ctx, timer);
  // Counted from now: if we were away ourselves, the answer may still be waiting on the phone.
  await planAlert(ctx, timerId, plus(now, `${timer.graceSec}s`));
  changed(ctx, { ...timer, status: 'due' });
}

const planAlert = (ctx: Ctx, timerId: string, runAt: Date) =>
  ctx.jobs.schedule({
    key: `${reasonOf(timerId)}:alert`,
    kind: 'timer.alert',
    runAt,
    payload: { timerId, at: runAt.toISOString() },
  });

/** Nobody pressed "İyiyim". */
export async function alert(ctx: Ctx, timerId: string, plannedAt: Date): Promise<void> {
  const timer = await lockOne(ctx, timerId);
  if (timer?.status !== 'due') return;
  const now = ctx.clock.now();
  // Held up by ourselves. The phones first get the time to come back with the answer.
  if (plus(plannedAt, '1m') < now) return planAlert(ctx, timerId, plus(now, '2m'));
  const { person } = await around(ctx, timer);
  if (await isInLoudSos(ctx, person)) {
    await finish(ctx, person, timer, 'cancelled');
    return;
  }

  const until = plus(now, ALERT_LASTS);
  await ctx.live.request(person.userId, { reason: reasonOf(timerId), until, intervalSec: LIVE_SEC });
  const [unread] = await waitingFor(ctx, [person], tags.due(timerId));
  const alerted = await raise(ctx, timer);
  if (unread) await tellDue(ctx, alerted);
  await ctx.jobs.schedule({
    key: `${reasonOf(timerId)}:over`,
    kind: 'timer.over',
    runAt: until,
    payload: { timerId },
  });
  await ctx.deviceConfig.touch([person.userId]);
  const { familyId, memberId } = timer;
  await ctx.bus.emit('timer.expired', {
    timerId,
    familyId,
    memberId,
    alertIds: chosenIds(timer),
    at: now,
  });
  changed(ctx, alerted);
}

/** Those who are to hear of it do so now, also when somebody else had before and is no longer there. */
export async function raise(ctx: Ctx, timer: Timer, among: { without?: Member } = {}): Promise<Timer> {
  const { person, family, chosen } = await around(ctx, timer, among);
  const values = { status: 'alerted', alertedAt: ctx.clock.now(), alerts: timer.alerts + 1 } as const;
  await ctx.db.update(timers).set(values).where(eq(timers.id, timer.id));
  const alerted = { ...timer, ...values };
  // Of a silent SOS that began in another family nobody here knows, so nobody here is left out of it either.
  const knowers = await ctx.emergencies.knowers(person.userId);
  const isElsewhere = person.hasLeft && !family.some(({ id }) => knowers?.has(id));
  await ctx.alarms.raise({
    kind: 'timer.alert',
    key: alarmKey(alerted),
    payload: { timerId: timer.id },
    about: person,
    first: chosen.map(({ id }) => id),
    duringSilentSos: isElsewhere ? 'leftOut' : 'known',
    insteadOf: timer.status === 'alerted' ? alarmKey(timer) : undefined,
  });
  return alerted;
}

/** One circle hears of it. Only the chosen people learn where the person is and what they were up to. */
export async function tellCircle(ctx: Ctx, timerId: string, round: AlarmRound): Promise<AlarmText | null> {
  const timer = await lockOne(ctx, timerId);
  if (timer?.status !== 'alerted' || timer.finishedAt) return null;
  const { person, receivers, spared, circle } = round;
  const now = ctx.clock.now();
  const ids = receivers.map((receiver) => receiver.id);
  await ctx.db
    .insert(timerAlerts)
    .values([...receivers, ...spared].map(({ id: memberId }) => ({ timerId, memberId, toldAt: now })))
    .onConflictDoUpdate({
      target: [timerAlerts.timerId, timerAlerts.memberId],
      set: { toldAt: sql`excluded.told_at`, reachedAt: null },
    });
  await spare(ctx, tags.alert(timer), spared);
  const isChosen = circle === 'first';
  await ctx.feed.add({
    type: 'timer.alerted',
    familyId: timer.familyId,
    subjectId: person.id,
    data: { timerId, note: isChosen ? timer.note : null },
    visibleTo: isChosen ? [person.id, ...ids] : ids,
    once: `${tags.alert(timer)}:${circle}`,
    evenFrozen: true,
  });
  const told = await lockOne(ctx, timerId);
  if (told) changed(ctx, told);
  const [first] = receivers;
  if (!isChosen || !first) {
    const { chosen } = await around(ctx, timer);
    return widerText(timer, person, { isInstead: circle === 'close' && chosen.length === 0 });
  }
  await letSee(ctx, timer, ids);
  return alertText(ctx, timer, person, first);
}

export async function over(ctx: Ctx, timerId: string): Promise<void> {
  const timer = await lockOne(ctx, timerId);
  if (timer && !timer.finishedAt) await giveUp(ctx, timer);
}

/** Somebody's phone made itself heard, or they answered. */
export async function noteReached(
  ctx: Ctx,
  { tag, memberId, at }: { tag: string; memberId: string; at: Date },
): Promise<void> {
  const timerId = tags.read(tag);
  if (!timerId) return;
  await ctx.db.transaction(async (tx) => {
    const timer = await lockOne(ctx, timerId);
    if (!timer || tag !== tags.alert(timer)) return;
    const { rowCount } = await tx
      .update(timerAlerts)
      .set({ reachedAt: at })
      .where(
        and(
          eq(timerAlerts.timerId, timerId),
          eq(timerAlerts.memberId, memberId),
          isNull(timerAlerts.reachedAt),
        ),
      );
    if (rowCount) changed(ctx, timer);
  });
}
