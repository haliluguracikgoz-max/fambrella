import { and, asc, eq, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner, Reminder } from '../../core/deviceConfig.ts';
import { plus } from '../../core/time.ts';
import { members, timers } from '../../db/schema/index.ts';
import { alert, noteReached, over, ring, tellCircle } from './clockwork.ts';
import { leave } from './leaving.ts';
import { buttons, due, MORE_MIN } from './messages.ts';
import { Timer } from './shapes.ts';
import { outliving } from './outliving.ts';
import { activeOf, extend, isInLoudSos, openTimers, stop, tags, takeOver, thenOf } from './timers.ts';

const KEPT = '30d';
/** The first, soft reminder comes so long before the end. */
const WARNING = '2m';

export function register(ctx: Ctx): void {
  ctx.jobs.handle('timer.due', ({ timerId }) => ring(ctx, timerId));
  ctx.jobs.handle('timer.alert', ({ timerId, at }) => alert(ctx, timerId, new Date(at)));
  ctx.jobs.handle('timer.over', ({ timerId }) => over(ctx, timerId));
  ctx.alarms.handle('timer.alert', ({ timerId }, round) => tellCircle(ctx, timerId, round), {
    peopleThen: ({ timerId }) => thenOf(ctx, timerId),
  });

  ctx.actions.handle('timer.ok', async ({ me, payload, at }) => {
    await stop(ctx, me, payload.timerId, { status: 'done', at });
    return { message: { key: 'timers.stopped' } };
  });
  ctx.actions.handle('timer.more', async ({ me, payload }) => {
    const { endsAt } = await extend(ctx, me, payload.timerId, {
      minutes: MORE_MIN,
      endsAt: new Date(payload.endsAt),
    });
    return { message: { key: 'timers.newEnd', params: { time: { time: endsAt } } } };
  });

  ctx.licence.whileRunning('timers', async (userId) => {
    const found = await ctx.db
      .select({ id: timers.id })
      .from(timers)
      .innerJoin(members, eq(members.id, timers.memberId))
      .where(and(eq(members.userId, userId), isNull(timers.finishedAt)));
    return found.length > 0;
  });

  ctx.bus.on('person.reached', (event) => noteReached(ctx, event));
  ctx.bus.on('sos.started', async ({ members: people, knownBy }) => {
    for (const { familyId, memberId } of people) {
      const person = (await ctx.access.everybody(familyId)).find((member) => member.id === memberId);
      if (person) await takeOver(ctx, person, { knownBy });
    }
  });
  ctx.accounts.onLeave((member, how) => leave(ctx, member, how));
  ctx.accounts.outlives(outliving(ctx));

  ctx.deviceConfig.contribute('reminders', (owner) => reminders(ctx, owner));
  ctx.today.contribute('timers', z.array(Timer), (me) => activeOf(ctx, me));
  ctx.privacy.onExport('timers', (userId) => exported(ctx, userId));
  ctx.cleanup.add('timers', (now) =>
    ctx.db
      .delete(timers)
      .where(and(lt(timers.startedAt, plus(now, `-${KEPT}`)), isNotNull(timers.finishedAt))),
  );
}

/** The phone keeps the time as well, so it rings without internet. Both have one tag: an answer to one ends both. */
async function reminders(ctx: Ctx, owner: DeviceOwner): Promise<Reminder[]> {
  const ids: string[] = [];
  for (const me of [...owner.members, ...owner.leftMembers]) {
    if (!(await isInLoudSos(ctx, me))) ids.push(me.id);
  }
  const now = ctx.clock.now();
  const mine = await openTimers(ctx, inArray(timers.memberId, ids));
  const all: Reminder[] = [];
  for (const timer of mine) {
    if (timer.status === 'alerted') continue;
    const { id, startedAt, endsAt, graceSec, memberId } = timer;
    const { title, body } = await due(ctx, timer);
    const common = {
      memberId,
      kind: 'timer',
      body: ctx.t(owner, body.key, body.params),
      channel: 'safety',
      link: `/timers/${id}`,
      tag: tags.due(id),
      repeatEveryMin: null,
      repeatUntil: null,
      actions: buttons(timer).map(({ id: button, label, action, payload }) => ({
        id: button,
        label: ctx.t(owner, label.key, 'params' in label ? label.params : {}),
        kind: 'server' as const,
        token: ctx.actions.token(memberId, action, payload as never, '48h'),
      })),
    } as const;
    const warnAt = plus(endsAt, `-${WARNING}`);
    if (warnAt > startedAt && endsAt > now) {
      all.push({
        ...common,
        id: `${tags.due(id)}:soon`,
        at: warnAt,
        title: ctx.t(owner, 'timers.soonTitle'),
        sound: 'soft',
        expiresAt: endsAt,
      });
    }
    all.push({
      ...common,
      id: `${tags.due(id)}:end`,
      at: endsAt,
      title: ctx.t(owner, title.key),
      sound: 'urgent',
      expiresAt: plus(endsAt, `${graceSec + 3600}s`),
    });
  }
  return all;
}

const exported = (ctx: Ctx, userId: string) =>
  ctx.db
    .select({
      startedAt: timers.startedAt,
      endsAt: timers.endsAt,
      status: timers.status,
      note: timers.note,
      finishedAt: timers.finishedAt,
    })
    .from(timers)
    .innerJoin(members, eq(members.id, timers.memberId))
    .where(eq(members.userId, userId))
    .orderBy(asc(timers.startedAt));
