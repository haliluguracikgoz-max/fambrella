import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import { checkinAsks, checkins, members } from '../../db/schema/index.ts';
import { settingsOf } from '../safety/settings.ts';
import { scheduleStep } from './escalation.ts';
import { sendQuestion } from './messages.ts';
import { changed, LIFE, lockOne, lockOpen, present, questionsByRequest, type Question } from './questions.ts';
import type { Checkin, NewCheckin } from './shapes.ts';
import { nextStep } from './steps.ts';

/** "Nasılsın?" is no way to keep somebody's phone ringing. */
const PER_HOUR = 3;

/** Two who ask the same person at the same moment get one question, and a request that arrives twice asks once. */
const oneAfterTheOther = (ctx: Ctx, people: Member[]) =>
  ctx.db
    .select({ id: members.id })
    .from(members)
    .where(
      inArray(
        members.id,
        people.map((person) => person.id),
      ),
    )
    .orderBy(asc(members.id))
    .for('no key update');

/** One question per person. Whoever cannot be asked now is left out, and only if nobody is left it says why. */
export async function ask(
  ctx: Ctx,
  me: Member,
  { id: requestId = randomUUID(), memberIds, note }: NewCheckin,
): Promise<Checkin[]> {
  ctx.access.requireNotSuspended(me);
  if (memberIds.includes(me.id)) {
    throw new AppError('invalid_request', { text: { key: 'checkins.notYourself' } });
  }
  const people = await ctx.access.members(me, memberIds);
  const questions = await ctx.db.transaction(async () => {
    await oneAfterTheOther(ctx, people);
    const before = await questionsByRequest(ctx, me, requestId);
    if (before.length > 0) return before;

    const asked: Question[] = [];
    const refusals: AppError[] = [];
    for (const person of people) {
      const refusal = await refuse(ctx, me, person);
      if (refusal) refusals.push(refusal);
      else asked.push(await askOne(ctx, person, { askerId: me.id, requestId, note: note ?? null }));
    }
    if (asked.length === 0 && refusals[0]) throw refusals[0];
    return asked;
  });
  return present(ctx, me, questions);
}

async function refuse(ctx: Ctx, me: Member, person: Member): Promise<AppError | null> {
  const name = person.displayName;
  const sos = (await ctx.emergencies.known(me, [person])).get(person.id);
  if (sos) {
    const key = sos.kind === 'silent' ? 'checkins.hides' : 'checkins.needsHelp';
    return new AppError('conflict', { text: { key, params: { name } }, details: { sosId: sos.sosId } });
  }
  if (person.offSince) return new AppError('conflict', { text: { key: 'checkins.off', params: { name } } });
  const now = ctx.clock.now();
  const lately = await ctx.db
    .select({ at: checkinAsks.at })
    .from(checkinAsks)
    .where(
      and(
        eq(checkinAsks.askerId, me.id),
        eq(checkinAsks.toId, person.id),
        gt(checkinAsks.at, plus(now, '-1h')),
      ),
    )
    .orderBy(asc(checkinAsks.at));
  const [oldest] = lately;
  if (!oldest || lately.length < PER_HOUR) return null;
  const retryAfterSec = Math.ceil((plus(oldest.at, '1h').getTime() - now.getTime()) / 1000);
  return new AppError('rate_limited', {
    text: { key: 'checkins.tooOften', params: { name } },
    details: { retryAfterSec },
  });
}

/** Joins the question that is open already, or asks a new one. */
async function askOne(
  ctx: Ctx,
  person: Member,
  asking: { askerId: string; requestId: string; note: string | null },
): Promise<Question> {
  const checkinId = (await lockOpen(ctx, person.id))?.id ?? (await create(ctx, person));
  await ctx.db.insert(checkinAsks).values({ ...asking, toId: person.id, checkinId, at: ctx.clock.now() });
  return send(ctx, person, checkinId);
}

export type Cause =
  { cause: 'inactivity'; quietSince: Date } | { cause: 'trip_late'; tripId: string; followerIds: string[] };

/** The server asks by itself. */
export async function askBySystem(ctx: Ctx, person: Member, why: Cause): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await oneAfterTheOther(ctx, [person]);
    // An SOS says it louder. Of a silent one nothing may be noticed, so then everything goes on as it always does.
    const sos = await ctx.emergencies.running(person.userId);
    if (person.offSince || (sos && sos.kind !== 'silent')) return;
    const open = await lockOpen(ctx, person.id);
    if (!open) {
      const { id } = await send(ctx, person, await create(ctx, person, why));
      return announce(ctx, person, id, why);
    }
    // Somebody is asking already. Now it also ends when they arrive, and the followers hear of it.
    if (why.cause === 'inactivity') return;
    await tx.update(checkins).set(why).where(eq(checkins.id, open.id));
    changed(ctx, { ...open, ...why });
    await announce(ctx, person, open.id, why);
  });
}

const announce = (ctx: Ctx, { id: memberId, familyId }: Member, checkinId: string, why: Cause) =>
  ctx.bus.emit('checkin.asked', {
    checkinId,
    familyId,
    memberId,
    tripId: why.cause === 'trip_late' ? why.tripId : null,
  });

async function create(ctx: Ctx, person: Member, why?: Cause): Promise<string> {
  const now = ctx.clock.now();
  const nextStepAt = nextStep(1, now, (await settingsOf(ctx, person.id)).escalation);
  const id = randomUUID();
  await ctx.db
    .insert(checkins)
    .values({ id, familyId: person.familyId, toId: person.id, askedAt: now, nextStepAt, ...why });
  if (nextStepAt) await scheduleStep(ctx, id, nextStepAt);
  await ctx.jobs.schedule({
    key: `checkin:${id}:expire`,
    kind: 'checkin.expire',
    runAt: plus(now, LIFE),
    payload: { checkinId: id },
  });
  return id;
}

async function send(ctx: Ctx, person: Member, checkinId: string): Promise<Question> {
  const question = await lockOne(ctx, checkinId);
  if (!question) throw new Error('The question that was just asked is gone');
  await sendQuestion(ctx, question, person);
  // The widget and the watch show who asked first.
  if (question.askers.length <= 1) await ctx.deviceConfig.touch([person.userId]);
  changed(ctx, question);
  return question;
}
