import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { later, phoneTime, plus } from '../../core/time.ts';
import { checkinAsks, checkins, checkinTold } from '../../db/schema/index.ts';
import { listeners } from '../safety/listeners.ts';
import { endTimerWithOk } from '../timers/timers.ts';
import { finish } from './end.ts';
import { raiseHelp } from './escalation.ts';
import { tellEnd, tellGone, tellOk } from './messages.ts';
import {
  askerIds,
  changed,
  isReachable,
  kindOf,
  lock,
  lockFor,
  lockOne,
  lockOpen,
  STILL_COUNTS,
  tags,
  waitingIds,
  type Question,
} from './questions.ts';
import type { Answer } from './shapes.ts';

interface Said {
  /** When the person said it. A press without internet arrives later. */
  at: Date;
  note: string | null;
}

/** Ended by a press on "Yardım lazım", and no SOS has taken over. */
const isCallForHelp = ({ state, endedBy }: Question) => state === 'help' && endedBy === 'answer';

/** Whether an answer still changes something. Nobody waits for one that comes a day later. */
function counts(ctx: Ctx, { state, endedBy, endedAt }: Question): boolean {
  if (state === 'open') return true;
  return state !== 'ok' && endedBy !== 'sos' && endedAt! > plus(ctx.clock.now(), `-${STILL_COUNTS}`);
}

/** "İyiyim" to this question. It also takes back an earlier "Yardım lazım". Returns who has heard it by this. */
export async function answerOk(
  ctx: Ctx,
  me: Member,
  question: Question,
  { at, note }: Said,
): Promise<string[]> {
  const heard = await endTimerWithOk(ctx, me, at);
  await ctx.alarms.answered(me, tags.ask(question.id));
  if (!counts(ctx, question)) return heard;
  const ended = await finish(ctx, question, { state: 'ok', endedBy: 'answer', at, note });
  await tellWaiting(ctx, me, ended);
  const { id: checkinId, familyId } = ended;
  await ctx.bus.emit('checkin.answered', { checkinId, familyId, memberId: me.id, answer: 'ok', at });
  return [...heard, ...waitingIds(ended)];
}

/** Everybody who waited hears that the person is OK. */
async function tellWaiting(
  ctx: Ctx,
  me: Member,
  ended: Question,
  { isAddition = false }: { isAddition?: boolean } = {},
): Promise<void> {
  const to = await listeners(ctx, me, waitingIds(ended));
  await tellEnd(ctx, ended, me, to, { isAddition });
  // The line in the feed is one for all, also for those who know of an SOS that has begun since.
  if (isAddition && (await ctx.emergencies.runningHere(me.userId))) return;
  const { id: checkinId, familyId, helps, answerNote: note } = ended;
  await ctx.feed.add({
    type: 'checkin.ok',
    familyId,
    actorId: me.id,
    data: { checkinId, note },
    visibleTo: [me.id, ...to],
    evenFrozen: true,
    once: `ok:${checkinId}:${helps}`,
    update: true,
  });
}

/** Nobody types before they press, so a few words may follow an "İyiyim". */
const mayAddWords = ({ state, endedBy, endedAt }: Question, at: Date) =>
  state === 'ok' && endedBy === 'answer' && endedAt !== null && at <= plus(endedAt, '1h');

/** The answer is as new as its last words, so during an SOS they are no all-clear either, see `asKnown`. */
async function addWords(ctx: Ctx, me: Member, question: Question, { at, note }: Said): Promise<void> {
  if (note === question.answerNote) return;
  const last = later(at, question.endedAt ?? at);
  const ended = await finish(ctx, question, { state: 'ok', endedBy: 'answer', at: last, note });
  await tellWaiting(ctx, me, ended, { isAddition: true });
}

/** "Yardım lazım". Nobody who asks for help hears that it is too late, except a day after the question. */
export async function answerHelp(
  ctx: Ctx,
  me: Member,
  question: Question,
  { at, note, sosId }: Said & { sosId?: string },
): Promise<void> {
  const { endedAt } = question;
  if (endedAt && endedAt < plus(ctx.clock.now(), `-${STILL_COUNTS}`)) {
    throw new AppError('gone', { text: { key: 'checkins.tooOld' } });
  }
  await ctx.alarms.answered(me, tags.ask(question.id));
  // The SOS is the louder one, and the phone may have started it because our answer to this very press got lost.
  if (await ctx.emergencies.runningHere(me.userId)) return;
  if (sosId && (await ctx.emergencies.since(me, sosId))) return;
  // Pressed on the phone and on the watch.
  if (isCallForHelp(question) && endedAt && Math.abs(Number(endedAt) - Number(at)) < SAME_PRESS_MS) return;

  const ended = await finish(ctx, question, { state: 'help', endedBy: 'answer', at, note });
  await raiseHelp(ctx, ended, me);
  const { id: checkinId, familyId } = ended;
  await ctx.bus.emit('checkin.help', { checkinId, familyId, memberId: me.id, note, at });
  await ctx.bus.emit('checkin.answered', { checkinId, familyId, memberId: me.id, answer: 'help', at });
}
const SAME_PRESS_MS = 120_000;

/** The person answers in the app. */
export async function answer(ctx: Ctx, me: Member, id: string, said: Answer): Promise<void> {
  await ctx.db.transaction(async () => {
    const question = await lockFor(ctx, me, id);
    if (question.toId !== me.id) throw new AppError('forbidden');
    const now = ctx.clock.now();
    const at = said.at ? later(phoneTime(said.at, now), question.askedAt) : now;
    const words = { at, note: said.note ?? null };
    if (said.answer === 'help') await answerHelp(ctx, me, question, words);
    else if (words.note !== null && mayAddWords(question, at)) await addWords(ctx, me, question, words);
    else await answerOk(ctx, me, question, words);
  });
}

/** "İyiyim" that is not said to one question: the whole family hears it. `key` is the same if it arrives twice. */
export async function sayOk(ctx: Ctx, me: Member, { at, note, key }: Said & { key: string }): Promise<void> {
  await ctx.db.transaction(async () => {
    const [question] = await lock(
      ctx,
      and(
        eq(checkins.toId, me.id),
        or(
          eq(checkins.state, 'open'),
          and(
            eq(checkins.state, 'help'),
            eq(checkins.endedBy, 'answer'),
            gt(checkins.endedAt, plus(ctx.clock.now(), `-${STILL_COUNTS}`)),
          ),
        ),
      ),
    );
    // Said before they were asked, without internet. That is no answer.
    const isAnswer = question !== undefined && at >= (question.endedAt ?? question.askedAt);
    const knows = isAnswer
      ? await answerOk(ctx, me, question, { at, note })
      : await endTimerWithOk(ctx, me, at);
    const others = (await ctx.access.family(me.familyId)).map((member) => member.id);
    const to = await listeners(
      ctx,
      me,
      others.filter((id) => id !== me.id && !knows.includes(id)),
    );
    const once = `ok:${me.id}:${key}`;
    await tellOk(ctx, me, to, { at, note, once });
    await ctx.feed.add({
      type: 'checkin.ok',
      familyId: me.familyId,
      actorId: me.id,
      data: { checkinId: null, note },
      visibleTo: isAnswer ? to : [me.id, ...to],
      once,
      evenFrozen: true,
    });
  });
}

/** Whoever asked takes it back. When nobody is left who asks, the question ends. */
export async function takeBack(ctx: Ctx, me: Member, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const question = await lockFor(ctx, me, id);
    const askers = askerIds(question);
    if (!askers.includes(me.id)) throw new AppError('forbidden');
    if (question.state !== 'open') return;
    if (askers.length === 1 && !question.cause) {
      const by = { state: 'cancelled', endedBy: 'withdrawn', closedBy: me.id } as const;
      return closeWithout(ctx, me, question, by);
    }
    await tx
      .update(checkinAsks)
      .set({ takenBackAt: ctx.clock.now() })
      .where(and(eq(checkinAsks.checkinId, id), eq(checkinAsks.askerId, me.id)));
    changed(ctx, question);
  });
}

/** "Konuştum, iyi": somebody has talked to the person another way. */
export async function settle(ctx: Ctx, me: Member, id: string): Promise<void> {
  await ctx.db.transaction(async () => {
    const question = await lockFor(ctx, me, id);
    if (question.toId === me.id) throw new AppError('forbidden');
    if (question.state !== 'open') return;
    await closeWithout(ctx, me, question, { state: 'cancelled', endedBy: 'settled', closedBy: me.id });
  });
}

/** The question ends although the person has not answered. Whoever closes it could be the danger, so all hear of it. */
async function closeWithout(
  ctx: Ctx,
  me: Member,
  question: Question,
  end: Parameters<typeof finish>[2],
): Promise<void> {
  const { id: checkinId, familyId, toId } = question;
  const person = await ctx.access.member(me, toId);
  const ended = await finish(ctx, question, end);
  await tellEnd(ctx, ended, person, await listeners(ctx, person, waitingIds(ended)), { by: me });
  if (end.endedBy !== 'settled') return;
  const family = (await ctx.access.family(familyId)).map((member) => member.id);
  await ctx.feed.add({
    type: 'checkin.settled',
    familyId,
    actorId: me.id,
    subjectId: toId,
    data: { checkinId, kind: kindOf(question), reachable: await isReachable(ctx, person) },
    visibleTo: await listeners(ctx, person, family),
    evenFrozen: true,
  });
}

/** Nobody answered for twelve hours. */
export async function expire(ctx: Ctx, checkinId: string): Promise<void> {
  const question = await lockOne(ctx, checkinId);
  if (question?.state === 'open') await finish(ctx, question, { state: 'expired', endedBy: null });
}

/** The person used their phone. That is all an inactivity question wants to know. */
export async function noticed(ctx: Ctx, userId: string, at: Date): Promise<void> {
  const me = await ctx.access.memberships(userId);
  await ctx.db.transaction(async (tx) => {
    const questions = await lock(
      ctx,
      and(
        inArray(
          checkins.toId,
          me.map((member) => member.id),
        ),
        eq(checkins.state, 'open'),
        eq(checkins.cause, 'inactivity'),
      ),
    );
    for (const question of questions) {
      if (at <= (question.quietSince ?? question.askedAt)) continue;
      // Whoever is left out of a silent SOS learns nothing from this phone.
      if ((await ctx.emergencies.runningHere(userId))?.kind === 'silent') return;
      if (question.askers.length > 0) {
        await tx.update(checkins).set({ cause: null }).where(eq(checkins.id, question.id));
        changed(ctx, { ...question, cause: null });
        continue;
      }
      const person = me.find((member) => member.id === question.toId);
      const ended = await finish(ctx, question, { state: 'ok', endedBy: 'activity', at });
      if (person) await tellEnd(ctx, ended, person, waitingIds(ended));
    }
  });
}

/** Got to where they were going. */
export async function arrived(ctx: Ctx, tripId: string, at: Date): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const [question] = await lock(ctx, and(eq(checkins.tripId, tripId), eq(checkins.state, 'open')));
    if (question?.cause !== 'trip_late') return;
    const person = (await ctx.access.family(question.familyId)).find(({ id }) => id === question.toId);
    if (!person) return;
    if ((await ctx.emergencies.running(person.userId))?.kind === 'silent') {
      // Nobody who is left out may learn it now. It is said when the SOS is over.
      const runAt = plus(ctx.clock.now(), '5m');
      const key = `checkin:${question.id}:arrived`;
      return ctx.jobs.schedule({
        key,
        kind: 'checkin.arrived',
        runAt,
        payload: { tripId, at: at.toISOString() },
      });
    }
    if (question.askers.length > 0) {
      await tx.update(checkins).set({ cause: null, followerIds: null }).where(eq(checkins.id, question.id));
      return changed(ctx, { ...question, cause: null });
    }
    const ended = await finish(ctx, question, { state: 'ok', endedBy: 'arrival', at });
    await tellEnd(ctx, ended, person, waitingIds(ended));
  });
}

/** Somebody leaves the family: nobody looks for them here any more, and they wait for no answer. */
export async function forget(ctx: Ctx, member: Member, how: Departure): Promise<void> {
  const { id: memberId } = member;
  const withdrawn = { state: 'cancelled', endedBy: 'withdrawn' } as const;
  await ctx.db.transaction(async (tx) => {
    const toThem = await lockOpen(ctx, memberId);
    if (toThem) {
      const ended = await finish(ctx, toThem, withdrawn);
      // They have read that nobody answers, and would go on waiting.
      const waiting = toThem.told.length > 0 ? waitingIds(ended) : [];
      await tellGone(ctx, ended, member, await listeners(ctx, member, waiting), how);
    }

    const told = tx
      .select({ id: checkinTold.checkinId })
      .from(checkinTold)
      .where(eq(checkinTold.memberId, memberId));
    const known = await lock(ctx, and(eq(checkins.state, 'open'), inArray(checkins.id, told)));
    for (const { id } of known) await ctx.link.withdraw([memberId], tags.news(id));

    const theirs = and(eq(checkinAsks.askerId, memberId), isNull(checkinAsks.takenBackAt));
    const asked = tx.select({ id: checkinAsks.checkinId }).from(checkinAsks).where(theirs);
    const open = await lock(ctx, and(eq(checkins.state, 'open'), inArray(checkins.id, asked)));
    await tx.update(checkinAsks).set({ takenBackAt: ctx.clock.now() }).where(theirs);
    for (const question of open) {
      const { askers, cause, told } = question;
      // Once others have been told, it is about the person and no longer about whoever asked.
      const goesOn = askers.length > 1 || cause !== null || told.length > 0;
      if (goesOn) changed(ctx, question);
      else await finish(ctx, question, withdrawn);
    }
  });
}
