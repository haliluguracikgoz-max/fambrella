import { and, eq, isNull } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { AlarmRound, AlarmText, Circle } from '../../core/alarms.ts';
import type { Ctx } from '../../core/ctx.ts';
import { later, plus } from '../../core/time.ts';
import { checkins, checkinTold } from '../../db/schema/index.ts';
import { listeners } from '../safety/listeners.ts';
import { settingsOf } from '../safety/settings.ts';
import { takeOver } from './emergency.ts';
import { finish } from './end.ts';
import { helpWanted, sendQuestion, unanswered } from './messages.ts';
import {
  askerIds,
  changed,
  helpKey,
  isReachable,
  kindOf,
  lockOne,
  lockOpen,
  mayRing,
  tags,
  toldIds,
  viewerIds,
  waitingIds,
  type Question,
} from './questions.ts';
import { spare } from './spared.ts';
import { nextStep } from './steps.ts';

/** What happens as long as nobody answers. Every step is a job, so it survives a restart. */
export const scheduleStep = (ctx: Ctx, checkinId: string, runAt: Date) =>
  ctx.jobs.schedule({
    key: `checkin:${checkinId}:step`,
    kind: 'checkin.step',
    runAt,
    payload: { checkinId },
  });

/** A step that is so late was held up by ourselves. The phones first get the time to come back with the answer. */
const HELD_UP = '1m';
const TO_COME_BACK = '2m';

export async function takeStep(ctx: Ctx, checkinId: string): Promise<void> {
  const question = await lockOne(ctx, checkinId);
  if (question?.state !== 'open' || !question.nextStepAt) return;
  const now = ctx.clock.now();
  if (question.nextStepAt > now) return moveStep(ctx, question, question.nextStepAt);
  if (plus(question.nextStepAt, HELD_UP) < now) return moveStep(ctx, question, plus(now, TO_COME_BACK));

  const person = (await ctx.access.family(question.familyId)).find(({ id }) => id === question.toId);
  if (!person) {
    await finish(ctx, question, { state: 'cancelled', endedBy: 'withdrawn' });
    return;
  }
  const sos = await ctx.emergencies.running(person.userId);
  if (sos && sos.kind !== 'silent') return takeOver(ctx, person, { at: sos.startedAt, knownBy: null });

  const step = question.step + 1;
  const nextStepAt = nextStep(step, now, (await settingsOf(ctx, person.id)).escalation);
  const taken = {
    ...(step === 2 && { louderAt: now, loud: await mayRing(ctx, question, person) }),
    ...(step === 3 && { closeAt: now }),
    ...(step === 4 && { familyAt: now }),
  };
  await ctx.db
    .update(checkins)
    .set({ step, nextStepAt, ...taken })
    .where(eq(checkins.id, checkinId));
  if (nextStepAt) await scheduleStep(ctx, checkinId, nextStepAt);

  const next = { ...question, step, nextStepAt, ...taken };
  if (step === 2) await sendQuestion(ctx, next, person);
  if (step === 3) await tellClose(ctx, next, person);
  if (step === 4) await tellFamily(ctx, next, person);
  changed(ctx, next);
}

async function moveStep(ctx: Ctx, question: Question, nextStepAt: Date): Promise<void> {
  await ctx.db.update(checkins).set({ nextStepAt }).where(eq(checkins.id, question.id));
  await scheduleStep(ctx, question.id, nextStepAt);
  changed(ctx, question);
}

/** The way to the next step may be shorter or longer from now on. */
export async function followSettings(ctx: Ctx, memberId: string): Promise<void> {
  const question = await lockOpen(ctx, memberId);
  if (!question?.nextStepAt) return;
  const { step, askedAt, louderAt, closeAt } = question;
  const takenAt = [askedAt, louderAt, closeAt][step - 1] ?? askedAt;
  const planned = nextStep(step, takenAt, (await settingsOf(ctx, memberId)).escalation);
  if (planned) await moveStep(ctx, question, later(planned, ctx.clock.now()));
}

const idsOf = (people: Member[]) => people.map((member) => member.id);

/** Step 3: the close contacts, further circles until somebody is reached, and whoever asked. */
async function tellClose(ctx: Ctx, question: Question, person: Member): Promise<void> {
  const { id, familyId, followerIds } = question;
  const close = idsOf(await ctx.access.alarmContacts(person));
  await ctx.alarms.raise({
    kind: 'checkin.unanswered',
    key: id,
    payload: { checkinId: id },
    about: person,
    // Of a late trip the followers hear first. If somebody has asked as well, it is no matter of the trip alone.
    ...(followerIds && { first: question.askers.length > 0 ? [...close, ...followerIds] : followerIds }),
    // Whoever is left out of a silent SOS would miss it, and that would be a trace.
    duringSilentSos: 'leftOut',
  });
  const told = toldIds((await lockOne(ctx, id)) ?? question);
  const others = askerIds(question).filter((askerId) => !told.includes(askerId));
  const to = await listeners(ctx, person, others);
  const reachable = await isReachable(ctx, person);
  const text = unanswered(question, person, { now: ctx.clock.now(), reachable });
  await ctx.notify({ ...text, familyId, to, about: person.id, evenFrozen: true });
  await toFeed(ctx, question, 'asked', { reachable, visibleTo: [person.id, ...to] });
}

/** Step 4: everybody. It rings at the close contacts, and at others as long as no phone was heard, see `tellLast`. */
async function tellFamily(ctx: Ctx, question: Question, person: Member): Promise<void> {
  const { id, familyId } = question;
  await ctx.alarms.stop('checkin.unanswered', id);
  const others = idsOf(await ctx.access.family(familyId)).filter((other) => other !== person.id);
  const to = await listeners(ctx, person, others);
  const reachable = await isReachable(ctx, person);
  const woken = await ctx.alarms.raise({
    kind: 'checkin.last',
    key: id,
    payload: { checkinId: id },
    about: person,
    duringSilentSos: 'leftOut',
  });
  const text = unanswered(question, person, { now: ctx.clock.now(), reachable });
  const quietly = to.filter((other) => !woken.includes(other));
  await ctx.notify({ ...text, familyId, to: quietly, about: person.id, evenFrozen: true });

  const before = waitingIds(question);
  await remember(ctx, question, others, to);
  await toFeed(ctx, question, 'all', { reachable, visibleTo: to.filter((other) => !before.includes(other)) });
}

/** One circle of step 3 hears that nobody answers. */
export async function tellCircle(ctx: Ctx, checkinId: string, round: AlarmRound): Promise<AlarmText | null> {
  const question = await lockOne(ctx, checkinId);
  if (question?.state !== 'open') return null;
  const { person, circle } = round;
  const told = idsOf(round.receivers);
  const reachable = await isReachable(ctx, person);
  await remember(ctx, question, await circleOf(ctx, person, circle, question.followerIds), told);
  await toFeed(ctx, question, circle, { reachable, visibleTo: told });
  changed(ctx, question, [...viewerIds(question), ...told]);
  const isWider = question.told.length > 0;
  return unanswered(question, person, { now: ctx.clock.now(), reachable, isWider });
}

/**
 * Who is woken by step 4: the close contacts, then the admins and caregivers, then everybody, until somebody's phone
 * has rung. All of them have been told already, so whoever comes after the close contacts reads why it rings now.
 */
export async function tellLast(
  ctx: Ctx,
  checkinId: string,
  { person, circle }: AlarmRound,
): Promise<AlarmText | null> {
  const question = await lockOne(ctx, checkinId);
  if (question?.state !== 'open') return null;
  const close = await ctx.access.alarmContacts(person);
  const text = unanswered(question, person, {
    now: ctx.clock.now(),
    reachable: await isReachable(ctx, person),
    notReached: circle === 'close' ? [] : close.map((contact) => contact.displayName),
  });
  return { ...text, priority: 'critical' };
}

/** "Yardım lazım" goes to the close contacts, and to everybody who asked or heard that nobody answers. */
export async function raiseHelp(ctx: Ctx, question: Question, person: Member): Promise<void> {
  const first = [...idsOf(await ctx.access.alarmContacts(person)), ...waitingIds(question)];
  await ctx.db.delete(checkinTold).where(eq(checkinTold.checkinId, question.id));
  await ctx.alarms.raise({
    kind: 'checkin.help',
    key: helpKey(question),
    payload: { checkinId: question.id, first },
    about: person,
    first,
    // Pressed on another device than the one that called: whoever knows of the SOS has the louder alarm already.
    duringSilentSos: 'leftOut',
  });
}

/** One circle hears "Yardım lazım". */
export async function tellHelp(
  ctx: Ctx,
  { checkinId, first }: { checkinId: string; first: string[] },
  round: AlarmRound,
): Promise<AlarmText | null> {
  const question = await lockOne(ctx, checkinId);
  if (question?.state !== 'help') return null;
  const { person, circle } = round;
  const told = idsOf(round.receivers);
  await remember(ctx, question, await circleOf(ctx, person, circle, first), told);
  await ctx.feed.add({
    type: 'checkin.help',
    familyId: question.familyId,
    actorId: person.id,
    data: { checkinId, note: question.answerNote },
    visibleTo: circle === 'first' ? [person.id, ...told] : told,
    once: `${tags.help(question)}:${circle}`,
    evenFrozen: true,
  });
  changed(ctx, question, [...viewerIds(question), ...told]);
  return helpWanted(question, person, { now: ctx.clock.now(), isWider: circle !== 'first' });
}

async function circleOf(ctx: Ctx, person: Member, circle: Circle, first: string[] | null): Promise<string[]> {
  if (circle === 'first') return first ?? [];
  if (circle === 'close') return idsOf(await ctx.access.alarmContacts(person));
  return idsOf(await ctx.access.family(person.familyId));
}

/** Writes down who is told, because from now on they may see the question. For whoever is spared see `spare`. */
async function remember(ctx: Ctx, question: Question, circle: string[], told: string[]): Promise<void> {
  const { id: checkinId, familyId, toId } = question;
  const at = ctx.clock.now();
  const rows = circle
    .filter((memberId) => memberId !== toId)
    .map((memberId) => ({ checkinId, memberId, at }));
  if (rows.length === 0) return;
  // Without those who were told in an earlier round.
  const added = await ctx.db.insert(checkinTold).values(rows).onConflictDoNothing().returning();
  const spared = added.map((one) => one.memberId).filter((memberId) => !told.includes(memberId));
  const people = (await ctx.access.family(familyId)).filter(({ id }) => spared.includes(id));
  await spare(ctx, tags.newest(question), people);
}

/** Everybody who hears of it finds it in the feed once. */
const toFeed = (
  ctx: Ctx,
  question: Question,
  round: 'asked' | 'all' | Circle,
  { reachable, visibleTo }: { reachable: boolean; visibleTo: string[] },
) =>
  ctx.feed.add({
    type: 'checkin.unanswered',
    familyId: question.familyId,
    subjectId: question.toId,
    data: { checkinId: question.id, kind: kindOf(question), reachable },
    visibleTo,
    once: `${tags.news(question.id)}:${round}`,
    evenFrozen: true,
  });

/** Somebody's phone made itself heard, or they answered. */
export async function noteReached(
  ctx: Ctx,
  { tag, memberId, at }: { tag: string; memberId: string; at: Date },
): Promise<void> {
  const checkinId = tags.read(tag);
  if (!checkinId) return;
  await ctx.db.transaction(async (tx) => {
    const question = await lockOne(ctx, checkinId);
    if (!question || tag !== tags.newest(question)) return;
    const { rowCount } = await tx
      .update(checkinTold)
      .set({ reachedAt: at })
      .where(
        and(
          eq(checkinTold.checkinId, checkinId),
          eq(checkinTold.memberId, memberId),
          isNull(checkinTold.reachedAt),
        ),
      );
    if (rowCount) changed(ctx, question);
  });
}
