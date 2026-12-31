import { and, asc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import type { BusEvents } from '../../core/bus.ts';
import { plus } from '../../core/time.ts';
import { checkinAsks, checkins, members } from '../../db/schema/index.ts';
import { answerHelp, answerOk, arrived, expire, forget, noticed, settle } from './answer.ts';
import { askBySystem } from './ask.ts';
import { sosIdOf, takeOver } from './emergency.ts';
import { noteReached, takeStep, tellCircle, tellHelp, tellLast } from './escalation.ts';
import { BUTTONS_LIVE, changed, lockOne, openTo } from './questions.ts';
import { registerSpared } from './spared.ts';

const KEPT = '30d';

export function register(ctx: Ctx): void {
  ctx.jobs.handle('checkin.step', ({ checkinId }) => takeStep(ctx, checkinId));
  ctx.jobs.handle('checkin.expire', ({ checkinId }) => expire(ctx, checkinId));
  ctx.jobs.handle('checkin.arrived', ({ tripId, at }) => arrived(ctx, tripId, new Date(at)));
  ctx.alarms.handle('checkin.unanswered', ({ checkinId }, round) => tellCircle(ctx, checkinId, round));
  ctx.alarms.handle('checkin.last', ({ checkinId }, round) => tellLast(ctx, checkinId, round), {
    circles: ['close', 'carers', 'family'],
  });
  ctx.alarms.handle('checkin.help', (payload, round) => tellHelp(ctx, payload, round));
  buttons(ctx);
  listen(ctx);
  registerSpared(ctx);

  ctx.deviceConfig.contribute('summaryQuestion', (owner) => forWidget(ctx, owner));
  ctx.privacy.onExport('checkins', (userId) => exported(ctx, userId));
  ctx.cleanup.add('checkins', (now) =>
    ctx.db.delete(checkins).where(lt(checkins.askedAt, plus(now, `-${KEPT}`))),
  );
}

function buttons(ctx: Ctx): void {
  const questionFor = async (checkinId: string) => {
    const question = await lockOne(ctx, checkinId);
    if (!question) throw new AppError('gone', { text: { key: 'common.buttonExpired' } });
    return question;
  };
  ctx.actions.handle('checkin.ok', async ({ me, payload, at }) => {
    await answerOk(ctx, me, await questionFor(payload.checkinId), { at, note: null });
    return { message: { key: 'checkins.okSent' } };
  });
  ctx.actions.handle('checkin.help', async ({ me, payload, at, token }) => {
    const question = await questionFor(payload.checkinId);
    await answerHelp(ctx, me, question, { at, note: null, sosId: sosIdOf(token) });
    return { message: { key: 'checkins.helpSent' } };
  });
  ctx.actions.handle('checkin.settle', async ({ me, payload }) => {
    await settle(ctx, me, payload.checkinId);
    return { message: { key: 'checkins.settledSent' } };
  });
}

function listen(ctx: Ctx): void {
  // For whoever was asked and for whoever waits for the answer.
  ctx.licence.whileRunning('checkins', async (userId) => {
    const found = await ctx.db
      .select({ id: checkins.id })
      .from(checkins)
      .leftJoin(checkinAsks, eq(checkinAsks.checkinId, checkins.id))
      .innerJoin(members, or(eq(members.id, checkins.toId), eq(members.id, checkinAsks.askerId)))
      .where(and(eq(members.userId, userId), eq(checkins.state, 'open')))
      .limit(1);
    return found.length > 0;
  });
  ctx.bus.on('person.reached', (event) => noteReached(ctx, event));
  ctx.bus.on('link.receipt', (event) => noteShown(ctx, event));

  // Only the main device says how a person is. The tablet at home may be in somebody else's hands.
  ctx.bus.on('device.activity', async ({ userId, deviceId: id, at }) => {
    if (await ctx.phones.isMain({ id, userId })) await noticed(ctx, userId, at);
  });
  ctx.bus.on('device.heartbeat', async ({ userId, lastActivityAt }) => {
    if (lastActivityAt) await noticed(ctx, userId, lastActivityAt);
  });
  // An answer is one on any device, and it is enough for the other families of the person too.
  ctx.bus.on('checkin.answered', async ({ familyId, memberId, answer, at }) => {
    if (answer !== 'ok') return;
    const me = (await ctx.access.family(familyId)).find((member) => member.id === memberId);
    if (me) await noticed(ctx, me.userId, at);
  });

  ctx.bus.on('trip.late', async ({ tripId, familyId, memberId, followerIds }) => {
    const person = await ctx.access.member({ familyId }, memberId);
    await askBySystem(ctx, person, { cause: 'trip_late', tripId, followerIds });
  });
  ctx.bus.on('trip.arrived', ({ tripId, at }) => arrived(ctx, tripId, at));

  ctx.bus.on('sos.started', async ({ members: people, at, knownBy }) => {
    for (const { familyId, memberId } of people) {
      const person = (await ctx.access.everybody(familyId)).find((member) => member.id === memberId);
      if (person) await takeOver(ctx, person, { at, knownBy });
    }
  });
  // In the same transaction, because of a deleted account nothing is left afterwards.
  ctx.accounts.onLeave((member, how) => forget(ctx, member, how));
}

/** The question has appeared on one of the devices of the person. Whoever asked sees that. */
async function noteShown(ctx: Ctx, { type, state, data, at }: BusEvents['link.receipt']): Promise<void> {
  if (type !== 'checkin.ask' || state === 'delivered' || state === 'failed') return;
  await ctx.db.transaction(async (tx) => {
    const question = await lockOne(ctx, String(data.checkinId));
    if (!question || question.shownAt) return;
    await tx
      .update(checkins)
      .set({ shownAt: at })
      .where(and(eq(checkins.id, question.id), isNull(checkins.shownAt)));
    changed(ctx, question);
  });
}

async function forWidget(ctx: Ctx, { main }: DeviceOwner) {
  const question = main && (await openTo(ctx, main.id));
  if (!question) return null;
  const { id: checkinId, askedAt, askers } = question;
  const [first] = askers;
  const from =
    first && (await ctx.access.family(main.familyId)).find((member) => member.id === first.memberId);
  return {
    checkinId,
    fromMemberId: from?.id ?? null,
    fromName: from?.displayName ?? 'Fambrella',
    askedAt,
    okToken: ctx.actions.token(main.id, 'checkin.ok', { checkinId }, BUTTONS_LIVE),
    helpToken: ctx.actions.token(main.id, 'checkin.help', { checkinId }, BUTTONS_LIVE),
  };
}

async function exported(ctx: Ctx, userId: string) {
  const { askedAt, state, endedAt, answerNote } = checkins;
  const toMe = await ctx.db
    .select({ askedAt, state, endedAt, answerNote })
    .from(checkins)
    .innerJoin(members, eq(members.id, checkins.toId))
    .where(eq(members.userId, userId))
    .orderBy(asc(askedAt));
  const byMe = await ctx.db
    .select({ askedAt: checkinAsks.at, note: checkinAsks.note })
    .from(checkinAsks)
    .innerJoin(members, eq(members.id, checkinAsks.askerId))
    .where(eq(members.userId, userId))
    .orderBy(asc(checkinAsks.at));
  return { toMe, byMe };
}
