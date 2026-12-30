import { isDeepStrictEqual } from 'node:util';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Notification } from '../../core/notify.ts';
import type { Presence } from '../../core/presence.ts';
import { localDay } from '../../core/time.ts';
import type { PhoneNews } from '../../db/schema/index.ts';
import { whereIs, whereText } from '../sos/where.ts';
import { waitingFor } from './listeners.ts';
import type { SafetySettings } from './settings.ts';

/** Everything people read on their phones from this module. */

export const tags = {
  battery: (id: string) => `battery:${id}`,
  phone: (id: string) => `phone:${id}`,
};

/** A phone that was away may show it hours later, so it says when that was. */
export async function tellLowBattery(ctx: Ctx, person: Member, to: string[], pct: number): Promise<void> {
  await ctx.notify({
    type: 'safety.battery',
    familyId: person.familyId,
    to,
    about: person.id,
    channel: 'safety',
    title: { key: 'safety.battery', params: { name: person.displayName, pct } },
    body: { key: 'safety.notCharging', params: { time: { time: ctx.clock.now() } } },
    tag: tags.battery(person.id),
    link: `/member/${person.id}`,
    pref: 'battery',
    data: { memberId: person.id, pct },
    // By then the phone is charged, or is off and they hear that.
    ttl: '12h',
  });
}

/** It is charging now. Whoever has not got the warning yet does not need it any more. */
export const dropLowBattery = (ctx: Ctx, person: Member): Promise<void> =>
  ctx.db.transaction(async () => {
    const tag = tags.battery(person.id);
    await ctx.link.withdraw(await waitingFor(ctx, await ctx.access.family(person.familyId), tag), tag);
  });

/** The phone is charged again, so nobody needs to read any longer that it was not. */
export const forgetLowBattery = (ctx: Ctx, person: Member, memberIds: string[]) =>
  ctx.link.withdraw(memberIds, tags.battery(person.id));

/** How the phone looks to the reader, and what they had heard before. */
export interface News {
  news: PhoneNews | 'back';
  before: PhoneNews | null;
  seen: Presence;
  /** The last sign of the phone. */
  since: Date;
  isWatched: boolean;
  /** The close contacts, when somebody else hears it because it has reached none of them. */
  notReached: Member[];
}

export async function tellPhoneNews(ctx: Ctx, person: Member, reader: Member, about: News): Promise<void> {
  const { news, isWatched } = about;
  const tag = tags.phone(person.id);
  // Whoever has not heard yet that something was wrong does not need to hear that it is over.
  if (news === 'back' && (await waitingFor(ctx, [reader], tag)).length > 0) {
    return ctx.link.withdraw([reader.id], tag);
  }
  await ctx.alarms.countAnew(tag, [reader.id]);
  const words = await phoneWords(ctx, person, reader, about);
  await ctx.notify({
    type: 'safety.phone',
    familyId: person.familyId,
    to: [reader.id],
    about: person.id,
    // It says what this reader sees in the app too, also when a silent SOS keeps something from them.
    evenFrozen: true,
    // That all is well again is no reason to disturb anybody. That nobody can look after them any more is one.
    priority: news === 'back' ? 'low' : isWatched ? 'high' : 'normal',
    channel: 'safety',
    ...words,
    tag,
    link: `/member/${person.id}`,
    data: { memberId: person.id, news },
  });
}

/** At this level it is the most likely reason. */
const NEARLY_EMPTY_PCT = 10;

async function phoneWords(
  ctx: Ctx,
  person: Member,
  reader: Member,
  { news, before, seen, since, isWatched, notReached }: News,
): Promise<Pick<Notification, 'title' | 'body'>> {
  const { state, battery, lastSeenAt } = seen;
  const params = { name: person.displayName, pct: battery?.pct ?? 0 };
  const say = (title: 'off' | 'stillOff' | 'unreachable' | 'back' | 'paused' | 'resumed', body: Text) => ({
    title: { key: `safety.${title}`, params } as const,
    body,
  });
  const isToday = localDay(since, reader.timezone) === localDay(ctx.clock.now(), reader.timezone);
  const at = isToday ? { time: since } : { dateTime: since };
  if (notReached.length > 0 && (news === 'off' || news === 'unreachable')) {
    const names = { row: notReached.map((contact) => contact.displayName) };
    const title = news === 'off' ? 'off' : state === 'off' ? 'stillOff' : 'unreachable';
    return say(title, { key: 'safety.closeNotReached', params: { at, count: notReached.length, names } });
  }

  switch (news) {
    case 'off':
      return say('off', await lastWords(ctx, person, reader, battery));
    case 'unreachable':
      if (state === 'off') return say('stillOff', { key: 'safety.lastSign', params: { at } });
      if (!lastSeenAt) return say('unreachable', { key: 'safety.signedOut' });
      return battery && !battery.charging && battery.pct <= NEARLY_EMPTY_PCT
        ? say('unreachable', { key: 'safety.perhapsEmpty', params: { ...params, at } })
        : say('unreachable', { key: 'safety.perhapsOff', params: { at } });
    case 'paused':
      return say('paused', { key: isWatched ? 'safety.pausedWatch' : 'safety.pausedPhone' });
    case 'back':
      if (before === 'paused') {
        return say('resumed', { key: isWatched ? 'safety.resumedWatch' : 'safety.connected' });
      }
      return battery
        ? say('back', { key: 'safety.pctAt', params: { ...params, time: { time: ctx.clock.now() } } })
        : say('back', { key: 'safety.connected' });
  }
}

/** "Pil %8 · Okul": what the phone said last, and the place only if this reader may see it. */
async function lastWords(
  ctx: Ctx,
  person: Member,
  reader: Member,
  battery: Presence['battery'],
): Promise<Text> {
  const { items } = await ctx.positions.current(reader, [person]);
  const point = items.find((item) => !item.approximate)?.point ?? null;
  const place = whereText(await whereIs(ctx, person.familyId, point));
  const level: Text | null = battery && { key: 'safety.pct', params: { pct: battery.pct } };
  if (level && place) return { key: 'safety.both', params: { first: level, second: place } };
  return level ?? place ?? { key: 'safety.tellWhenBack' };
}

/** What an admin changes for somebody is told to that person, with the admin's name. */
export async function tellChange(
  ctx: Ctx,
  person: Member,
  by: Member,
  { before, now }: { before: SafetySettings; now: SafetySettings },
): Promise<void> {
  const changes = whatChanged(before, now);
  const [first] = changes;
  if (!first) return;
  await ctx.notify({
    type: 'safety.settings',
    familyId: person.familyId,
    to: [person.id],
    about: by.id,
    channel: 'safety',
    title: { key: 'safety.changed', params: { name: by.displayName } },
    body: changes.length === 1 ? first : { key: 'safety.changedMore' },
    tag: `safety:${person.id}`,
    link: `/member/${person.id}`,
    data: { memberId: person.id },
  });
}

/** In whole sentences. The times of the steps are too small for one of their own. */
function whatChanged(before: SafetySettings, now: SafetySettings): Text[] {
  const { inactivity: was } = before;
  const { inactivity: is, siren, battery, crash, unreachable } = now;
  const isOther = (a: unknown, b: unknown) => !isDeepStrictEqual(a, b);
  const texts: Text[] = [];
  if (isOther(was, is)) {
    if (!is.enabled) texts.push({ key: 'safety.watchOff' });
    else if (is.pausedUntil) {
      texts.push({ key: 'safety.watchRests', params: { day: { day: is.pausedUntil } } });
    } else texts.push({ key: 'safety.watchOn', params: { hours: is.hours } });
  }
  if (isOther(before.siren, siren)) texts.push({ key: `safety.siren_${siren.allow}` });
  if (before.crash.enabled !== crash.enabled) {
    texts.push({ key: crash.enabled ? 'safety.crashOn' : 'safety.crashOff' });
  }
  if (isOther(before.battery, battery)) {
    texts.push({ key: 'safety.batteryAt', params: { pct: battery.alertPct } });
  }
  if (isOther(before.unreachable, unreachable)) {
    texts.push({ key: unreachable.tellClose ? 'safety.tellsUnreachable' : 'safety.keepsUnreachable' });
  }
  const isRest = isOther(before.escalation, now.escalation) || before.crash.sensitivity !== crash.sensitivity;
  return isRest ? [...texts, { key: 'safety.changedMore' }] : texts;
}

/** To oneself, from "Koruma durumu". */
export async function sendTest(ctx: Ctx, me: Member): Promise<void> {
  await ctx.notify({
    type: 'safety.test',
    familyId: me.familyId,
    to: [me.id],
    priority: 'high',
    channel: 'safety',
    title: { key: 'safety.test' },
    body: { key: 'safety.testBody' },
    tag: 'safety:test',
    link: '/protection',
    listed: false,
    ttl: '10m',
    data: {},
  });
}
