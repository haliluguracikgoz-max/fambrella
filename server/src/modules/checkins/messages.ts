import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import type { AlarmText } from '../../core/alarms.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Button } from '../../core/notify.ts';
import { localDay, plus } from '../../core/time.ts';
import { waitingFor } from '../safety/listeners.ts';
import { BUTTONS_LIVE, isReachable, lastWords, LIFE, mayRing, tags, type Question } from './questions.ts';

/** Everything people read on their phones about a question. */

const link = ({ id }: Question) => `/checkins/${id}`;
/** "Nasılsın?" is what somebody asks. "İyi misin?" is asked when there is reason to worry. */
const wording = ({ askers }: Question): Text => ({
  key: askers.length > 0 ? 'checkins.howAreYou' : 'checkins.areYouOk',
});
/** A button that was pressed without internet can arrive hours later. Then the time says so. */
const isLate = (at: Date, now: Date) => at < plus(now, '-5m');

/** Puts the question on the devices of the person, or puts it there again. */
export async function sendQuestion(ctx: Ctx, question: Question, person: Member): Promise<void> {
  const [first] = question.askers;
  const loud = question.step >= 2 && (await mayRing(ctx, question, person));
  const payload = { checkinId: question.id };
  await ctx.notify({
    type: 'checkin.ask',
    familyId: question.familyId,
    to: [person.id],
    // Without a face it is the umbrella that asks. Whoever asks does it on purpose, also from a silent SOS.
    ...(first && { about: first.memberId, evenFrozen: true }),
    priority: loud ? 'critical' : 'high',
    channel: 'checkin',
    title: question.step === 1 ? wording(question) : { key: 'checkins.areYouOk' },
    body: await whoAsks(ctx, question, person),
    tag: tags.ask(question.id),
    link: link(question),
    buttons: [
      { id: 'ok', label: { key: 'checkins.ok' }, action: 'checkin.ok', payload },
      { id: 'help', label: { key: 'checkins.help' }, action: 'checkin.help', payload },
    ],
    data: (receiver) => ({
      ...payload,
      level: loud ? 2 : 1,
      okToken: ctx.actions.token(receiver.id, 'checkin.ok', payload, BUTTONS_LIVE),
      helpToken: ctx.actions.token(receiver.id, 'checkin.help', payload, BUTTONS_LIVE),
    }),
    ttl: BUTTONS_LIVE,
    listed: question.step === 1,
  });
}

async function whoAsks(ctx: Ctx, question: Question, person: Member): Promise<Text> {
  const now = ctx.clock.now();
  const [first, second] = question.askers;
  if (!first) return why(question, person, now, 'you');

  const family = await ctx.access.family(question.familyId);
  const nameOf = (id?: string) => family.find((member) => member.id === id)?.displayName ?? '';
  const names = { name: nameOf(first.memberId), other: nameOf(second?.memberId) };
  const count = question.askers.length - 1;
  const how = count === 0 ? 'One' : count === 1 ? 'Two' : 'More';
  if (question.step >= 2 && first.at < now) {
    return { key: `checkins.waits${how}`, params: { ...names, count, time: { time: first.at } } };
  }
  const words = how === 'One' ? await lastWords(ctx, question, person.id) : null;
  return words?.note
    ? { key: 'checkins.asksNote', params: { ...names, note: words.note } }
    : { key: `checkins.asks${how}`, params: { ...names, count } };
}

/** Why the server asks by itself, for the person or for the others. */
function why({ cause, quietSince }: Question, person: Member, now: Date, to: 'you' | 'them'): Text {
  if (cause === 'trip_late') return { key: to === 'you' ? 'checkins.lateYou' : 'checkins.lateThem' };
  const isToday = quietSince && localDay(quietSince, person.timezone) === localDay(now, person.timezone);
  return isToday
    ? { key: 'checkins.quietSince', params: { time: { time: quietSince } } }
    : { key: 'checkins.quietToday' };
}

const callButton = ({ phone }: Member): Button[] =>
  phone ? [{ id: 'call', label: { key: 'checkins.call' }, call: phone }] : [];

interface Silence {
  now: Date;
  reachable: boolean;
  /** Others were told before, and none of them could be reached. */
  isWider?: boolean;
  /** The names of the close contacts, when it rings at somebody else because none of their phones did. */
  notReached?: string[];
}

/**
 * Nobody answers. A phone that was away may show it hours later, so it says when the question was asked and not how
 * long ago, and when nobody waits for an answer any more it is not shown.
 */
export function unanswered(
  question: Question,
  person: Member,
  { now, reachable, isWider = false, notReached = [] }: Silence,
): Extract<AlarmText, { type: 'checkin.unanswered' }> {
  const isLast = question.step === 4;
  const { askedAt } = question;
  const params = { question: wording(question), time: { time: askedAt } };
  const title = reachable
    ? isLast
      ? 'checkins.stillSilent'
      : 'checkins.silent'
    : isLast
      ? 'checkins.stillUnreachable'
      : 'checkins.unreachable';
  const body = (): Text => {
    if (notReached.length > 0) {
      const names = { row: notReached };
      return { key: 'checkins.closeNotReached', params: { ...params, count: notReached.length, names } };
    }
    if (isWider) return { key: 'checkins.nobodyReached', params };
    if (!reachable) return { key: 'checkins.phoneOff', params };
    // Why the server asked is for those who hear first. A trip, for example, is a matter of its followers.
    if (isLast || question.askers.length > 0) return { key: 'checkins.noAnswer', params };
    return {
      key: 'checkins.noAnswerEither',
      params: { why: why(question, person, now, 'them'), question: params.question },
    };
  };
  return {
    type: 'checkin.unanswered',
    priority: 'high',
    channel: 'checkin',
    title: { key: title, params: { name: person.displayName } },
    body: body(),
    tag: tags.news(question.id),
    link: link(question),
    buttons: [
      ...callButton(person),
      {
        id: 'settle',
        label: { key: 'checkins.settle' },
        action: 'checkin.settle',
        payload: { checkinId: question.id },
      },
    ],
    data: { checkinId: question.id, memberId: person.id },
    ttl: `${Math.max(0, Number(plus(askedAt, LIFE)) - Number(now)) / 1000}s`,
  };
}

/**
 * "Yardım lazım". The wider circle reads only whose alarm it is; the note is on the page of the question. It always says
 * when: it still rings at a phone that was away, and then every minute matters.
 */
export function helpWanted(
  question: Question,
  person: Member,
  { now, isWider }: { now: Date; isWider: boolean },
): Extract<AlarmText, { type: 'checkin.help' }> {
  const { answerNote: note } = question;
  const time = { time: question.endedAt ?? now };
  return {
    type: 'checkin.help',
    priority: 'critical',
    channel: 'checkin',
    title: { key: 'checkins.helpTitle', params: { name: person.displayName } },
    body: isWider
      ? { key: 'checkins.helpWider', params: { time } }
      : note
        ? { key: 'checkins.quoteAt', params: { note, time } }
        : { key: 'checkins.helpAt', params: { time } },
    tag: tags.help(question),
    link: link(question),
    buttons: callButton(person),
    data: { checkinId: question.id, memberId: person.id },
  };
}

/** In the words of the person if there are any. What was said a while ago says when, or old news would sound new. */
function inWords({ note, at, now }: Said): Text {
  const time = { time: at };
  if (note) {
    return isLate(at, now)
      ? { key: 'checkins.quoteAt', params: { note, time } }
      : { key: 'checkins.quote', params: { note } };
  }
  return isLate(at, now) ? { key: 'checkins.okAt', params: { time } } : { key: 'checkins.okNow' };
}
interface Said {
  note: string | null;
  at: Date;
  now: Date;
}

/** "İyiyim". */
export const saysOk = (person: Member, said: Said): { title: Text; body: Text } => ({
  title: { key: 'checkins.okTitle', params: { name: person.displayName } },
  body: inWords(said),
});

/**
 * How it ended, for those who waited. `by` closed it although the person has not answered. `isAddition`: only the
 * words of the person are new, so it makes no sound where the answer itself has been heard.
 */
export async function tellEnd(
  ctx: Ctx,
  question: Question,
  person: Member,
  to: string[],
  { by, isAddition = false }: { by?: Member; isAddition?: boolean } = {},
): Promise<void> {
  const { endedBy, endedAt, answerNote } = question;
  const now = ctx.clock.now();
  const params = { name: person.displayName, by: by?.displayName ?? '' };
  const words = async (): Promise<{ title: Text; body: Text }> => {
    switch (endedBy) {
      case 'activity':
        return { title: { key: 'checkins.usedPhone', params }, body: { key: 'checkins.closed' } };
      case 'arrival':
        return { title: { key: 'checkins.arrived', params }, body: { key: 'checkins.closed' } };
      case 'withdrawn':
      case 'settled':
        // Whoever closes it could be the danger, so it always says what is still open.
        return {
          title: { key: `checkins.${endedBy}`, params },
          body: {
            key: (await isReachable(ctx, person)) ? 'checkins.notAnswered' : 'checkins.notReached',
            params,
          },
        };
      default:
        return saysOk(person, { note: answerNote, at: endedAt ?? now, now });
    }
  };
  const message = {
    type: 'checkin.over',
    familyId: question.familyId,
    about: person.id,
    evenFrozen: true,
    priority: 'high',
    channel: 'checkin',
    ...(await words()),
    tag: tags.news(question.id),
    link: link(question),
    listed: !isAddition,
    data: { checkinId: question.id, memberId: person.id },
  } as const;
  const receivers = to.filter((id) => id !== person.id && id !== by?.id);
  // Where the answer itself still waits a quiet one would take its place, and the person would hear neither.
  const family = await ctx.access.family(question.familyId);
  const unheard = isAddition ? await waitingFor(ctx, family, message.tag) : receivers;
  await ctx.notify({ ...message, to: receivers.filter((id) => unheard.includes(id)) });
  await ctx.notify({ ...message, to: receivers.filter((id) => !unheard.includes(id)), sound: 'none' });
}

/** The person is no longer in the family, so nobody will answer, and nobody is asked any more. */
export const tellGone = (
  ctx: Ctx,
  question: Question,
  person: Member,
  to: string[],
  { account }: Departure,
): Promise<void> =>
  ctx.notify({
    type: 'checkin.over',
    familyId: question.familyId,
    to,
    // What was said about somebody goes with their account, and this would never arrive.
    ...(account ? { listed: false } : { about: person.id }),
    evenFrozen: true,
    priority: 'high',
    channel: 'checkin',
    title: { key: 'checkins.gone', params: { name: person.displayName } },
    body: { key: 'checkins.goneBody', params: { question: wording(question) } },
    tag: tags.news(question.id),
    link: '/home',
    data: { checkinId: question.id, memberId: person.id },
  });

/** An "İyiyim" nobody asked for. `once` is the same for a press that arrives twice. */
export async function tellOk(
  ctx: Ctx,
  person: Member,
  to: string[],
  said: { note: string | null; at: Date; once: string },
): Promise<void> {
  await ctx.notify({
    type: 'checkin.ok',
    familyId: person.familyId,
    to,
    about: person.id,
    evenFrozen: true,
    channel: 'checkin',
    ...saysOk(person, { ...said, now: ctx.clock.now() }),
    tag: `ok:${person.id}`,
    link: `/member/${person.id}`,
    pref: 'family',
    once: said.once,
    data: { memberId: person.id },
  });
}
