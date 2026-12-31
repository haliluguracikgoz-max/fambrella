import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import type { AlarmText } from '../../core/alarms.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Button, Notification } from '../../core/notify.ts';
import { plus } from '../../core/time.ts';
import { whereIs, whereText } from '../sos/where.ts';
import { around, chosenIds, tags, type Timer } from './timers.ts';

/** Everything people read on their phones about a safety timer. */

/** So much more time the button in the notification gives. */
export const MORE_MIN = 15;
/** Longer than a timer and its alert can last, for a phone whose press comes late. */
const BUTTONS_LIVE = '48h';

/** "Mehmet ve Nermin": who hears of it first, in the words of the reader. */
export async function whoHears(ctx: Ctx, timer: Timer, among: { without?: Member } = {}): Promise<Text> {
  const names = (await around(ctx, timer, among)).first.map((member) => member.displayName);
  const [name = '', other = ''] = names;
  if (names.length === 0) return { key: 'timers.family' };
  if (names.length === 1) return { key: 'timers.one', params: { name } };
  if (names.length === 2) return { key: 'timers.two', params: { name, other } };
  return { key: 'timers.more', params: { name, count: names.length - 1 } };
}

/** The same two buttons in the loud reminder, in the warning before it, and without internet. */
export const buttons = ({ id: timerId, endsAt }: Timer) =>
  [
    { id: 'ok', label: { key: 'timers.ok' }, action: 'timer.ok', payload: { timerId } },
    {
      id: 'more',
      label: { key: 'timers.moreTime', params: { minutes: MORE_MIN } },
      action: 'timer.more',
      payload: { timerId, endsAt: endsAt.toISOString() },
    },
  ] as const satisfies Button[];

/** What the person reads when the time is up. A phone that was away meanwhile gets it when others know already. */
export async function due(ctx: Ctx, timer: Timer): Promise<{ title: Text; body: Text }> {
  const params = { who: await whoHears(ctx, timer) };
  const key = timer.status === 'alerted' ? 'timers.toldBody' : 'timers.dueBody';
  return { title: { key: 'timers.dueTitle' }, body: { key, params } };
}

export async function tellDue(ctx: Ctx, timer: Timer): Promise<void> {
  const { id: timerId, graceSec } = timer;
  await ctx.notify({
    type: 'timer.due',
    familyId: timer.familyId,
    to: [timer.memberId],
    priority: 'critical',
    channel: 'safety',
    ...(await due(ctx, timer)),
    evenLeft: true,
    tag: tags.due(timerId),
    link: `/timers/${timerId}`,
    ongoing: true,
    buttons: [...buttons(timer)],
    data: (me) => ({
      timerId,
      okToken: ctx.actions.token(me.id, 'timer.ok', { timerId }, BUTTONS_LIVE),
      graceSec,
      people: chosenIds(timer),
    }),
    ttl: BUTTONS_LIVE,
    listed: false,
  });
}

/** Whoever has left has no page in the family any more. */
const pageOf = (person: Member) => (person.hasLeft ? '/home' : `/member/${person.id}`);

/** To the chosen people: everything that helps to find the person. */
export async function alertText(
  ctx: Ctx,
  timer: Timer,
  person: Member,
  receiver: Member,
): Promise<Extract<AlarmText, { type: 'timer.alert' }>> {
  const { id: timerId, note, startedAt, endsAt } = timer;
  const { displayName: name, phone } = person;
  // The grant is given, so all of them see the same exact point.
  const { items } = await ctx.positions.current(receiver, [person]);
  const point = items.find((item) => !item.approximate)?.point ?? null;
  const place = whereText(await whereIs(ctx, person.familyId, point));
  // Only what is known: that there is no answer, not that something has happened.
  const time = { time: endsAt };
  const what: Text = note
    ? { key: 'timers.ranOutFor', params: { note, time } }
    : { key: 'timers.ranOut', params: { time } };
  return {
    type: 'timer.alert',
    evenLeft: person.hasLeft,
    priority: 'critical',
    channel: 'safety',
    title: { key: 'timers.alertTitle', params: { name } },
    body: place ? { key: 'timers.both', params: { first: what, second: place } } : what,
    tag: tags.alert(timer),
    link: `/timers/${timerId}`,
    buttons: phone ? [{ id: 'call', label: { key: 'timers.call' }, call: phone }] : [],
    data: (reader) => ({
      timerId,
      memberId: person.id,
      name,
      phone,
      point,
      place: place && ctx.t(reader, place.key, place.params),
      startedAt,
    }),
  };
}

/**
 * To everybody else: only whose timer it is, and that nobody could be reached. `isInstead`: they hear first, because
 * none of the chosen people is in the family any more.
 */
export function widerText(
  timer: Timer,
  person: Member,
  { isInstead }: { isInstead: boolean },
): Extract<AlarmText, { type: 'timer.alert' }> {
  const { displayName: name, phone } = person;
  return {
    type: 'timer.alert',
    evenLeft: person.hasLeft,
    priority: 'critical',
    channel: 'safety',
    title: { key: 'timers.alertTitle', params: { name } },
    body: {
      key: isInstead ? 'timers.ranOut' : 'timers.nobodyReached',
      params: { time: { time: timer.endsAt } },
    },
    tag: tags.alert(timer),
    link: pageOf(person),
    buttons: phone ? [{ id: 'call', label: { key: 'timers.call' }, call: phone }] : [],
    data: {
      timerId: timer.id,
      memberId: person.id,
      name,
      phone,
      point: null,
      place: null,
      startedAt: timer.startedAt,
    },
  };
}

type News = Pick<Notification, 'title' | 'body'>;

/** To everybody who was alerted: something has changed. It replaces the alert. */
async function tellNews(
  ctx: Ctx,
  timer: Timer,
  person: Member,
  to: string[],
  news: News,
  { isErased = false } = {},
): Promise<void> {
  const chosen = chosenIds(timer);
  for (const isChosen of [true, false]) {
    await ctx.notify({
      type: 'timer.over',
      familyId: timer.familyId,
      to: to.filter((id) => chosen.includes(id) === isChosen),
      // What was said about somebody goes with their account, and this would never arrive.
      ...(isErased ? { listed: false } : { about: person.id }),
      evenFrozen: true,
      evenLeft: person.hasLeft,
      priority: 'high',
      channel: 'safety',
      ...news,
      tag: tags.alert(timer),
      link: isChosen && !isErased ? `/timers/${timer.id}` : pageOf(person),
      data: { timerId: timer.id, memberId: person.id },
    });
    if (timer.status !== 'done') continue;
    await ctx.feed.add({
      type: 'timer.done',
      familyId: timer.familyId,
      actorId: person.id,
      data: { timerId: timer.id, note: isChosen ? timer.note : null },
      visibleTo: [...(isChosen ? [person.id] : []), ...to.filter((id) => chosen.includes(id) === isChosen)],
      evenFrozen: true,
    });
  }
}

export async function tellEnd(ctx: Ctx, timer: Timer, person: Member, to: string[], at: Date): Promise<void> {
  const isLate = at < plus(ctx.clock.now(), '-5m');
  await tellNews(ctx, timer, person, to, {
    title: { key: 'timers.endTitle', params: { name: person.displayName } },
    body: isLate ? { key: 'timers.endAt', params: { time: { time: at } } } : { key: 'timers.endNow' },
  });
}

export const tellExtended = (ctx: Ctx, timer: Timer, person: Member, to: string[]): Promise<void> =>
  tellNews(ctx, timer, person, to, {
    title: { key: 'timers.endTitle', params: { name: person.displayName } },
    body: { key: 'timers.extended', params: { time: { time: timer.endsAt } } },
  });

export const tellOver = (ctx: Ctx, timer: Timer, person: Member, to: string[]): Promise<void> =>
  tellNews(ctx, timer, person, to, {
    title: { key: 'timers.alertTitle', params: { name: person.displayName } },
    body: { key: 'timers.overBody' },
  });

/** The person has left by themselves and never said "İyiyim". Whoever was alerted must not go on looking for them. */
export async function tellLeft(
  ctx: Ctx,
  timer: Timer,
  person: Member,
  to: string[],
  { account }: Departure,
): Promise<void> {
  const title: Text = { key: 'timers.leftTitle', params: { name: person.displayName } };
  const news = { title, body: { key: 'timers.leftBody' } } as const;
  await tellNews(ctx, timer, person, to, news, { isErased: account });
}

/** To the person: something about who hears of it is not as they have chosen. */
async function tellWho(ctx: Ctx, timer: Timer, title: Text, body: Text): Promise<void> {
  await ctx.notify({
    type: 'timer.who',
    familyId: timer.familyId,
    to: [timer.memberId],
    evenLeft: true,
    priority: 'high',
    channel: 'safety',
    title,
    body,
    tag: tags.who(timer.id),
    link: `/timers/${timer.id}`,
    data: { timerId: timer.id },
    // It holds the names of others, also of somebody whose account goes, and the page of the timer says the same.
    listed: false,
  });
}

/** Somebody else has taken them out of the family. Nobody can switch their timer off by that. */
export async function tellGoesOn(ctx: Ctx, timer: Timer): Promise<void> {
  const params = { who: await whoHears(ctx, timer) };
  const isAlerted = timer.status === 'alerted';
  const title = { key: isAlerted ? 'timers.alertGoesOn' : 'timers.goesOn' } as const;
  await tellWho(ctx, timer, title, {
    key: isAlerted ? 'timers.alertGoesOnBody' : 'timers.goesOnBody',
    params,
  });
}

/** `gone`, the last of those they could count on, is not there any more. Others hear of it instead. */
export async function tellOthersHear(ctx: Ctx, timer: Timer, gone: Member): Promise<void> {
  const params = { name: gone.displayName, who: await whoHears(ctx, timer, { without: gone }) };
  const key = timer.status === 'alerted' ? 'timers.othersTold' : 'timers.othersHear';
  await tellWho(ctx, timer, { key: 'timers.othersTitle' }, { key, params });
}

/** The timer is over because nobody would hear of it. They have left by themselves, or everybody else is gone. */
export async function tellStopped(
  ctx: Ctx,
  timer: Timer,
  person: Member,
  why: 'left' | 'nobody',
): Promise<void> {
  // To the person and not to the member: the family may be deleted in this very moment.
  await ctx.tellPerson(person.userId, {
    type: 'timer.over',
    priority: 'high',
    channel: 'safety',
    title: { key: 'timers.stoppedTitle' },
    body: { key: why === 'left' ? 'timers.stoppedLeft' : 'timers.stoppedNobody' },
    tag: tags.who(timer.id),
    link: '/home',
    data: { timerId: timer.id, memberId: person.id },
  });
}
