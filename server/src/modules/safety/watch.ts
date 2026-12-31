import { and, desc, eq, isNotNull, isNull, max, ne, or } from 'drizzle-orm';
import { isCarer, type Member } from '../../core/access.ts';
import { AFTER_CARERS, NEXT_AFTER } from '../../core/alarms.ts';
import type { Ctx } from '../../core/ctx.ts';
import { readPrefs } from '../../core/notify.ts';
import type { Phone } from '../../core/phones.ts';
import { earlier, later, localDay, plus } from '../../core/time.ts';
import {
  checkins,
  devices,
  safetyNotices,
  safetySettings,
  safetyTold,
  type PhoneNews,
  type SafetyToldRow,
} from '../../db/schema/index.ts';
import { askBySystem } from '../checkins/ask.ts';
import { openTo } from '../checkins/questions.ts';
import { afterQuiet, nextHours } from './hours.ts';
import { closest } from './listeners.ts';
import { dropLowBattery, forgetLowBattery, tags, tellLowBattery, tellPhoneNews } from './messages.ts';
import { GRACE, nextNews, type PassedOn } from './phoneNews.ts';
import { settingsOf, watchedSince, type SafetySettings } from './settings.ts';

const jobKey = (memberId: string) => `safety:${memberId}`;

/**
 * Looks after one member. A single job does it and moves itself forward as long as inactivity is watched, so a lost
 * event or a restart can delay it by minutes but never end it. Events only make it look earlier, and every look
 * decides anew from what is known at that moment. While the app of the person is off there is nothing to look after,
 * and nobody hears anything about their phone except that.
 */
export const lookSoon = (ctx: Ctx, { id: memberId, familyId }: Member, runAt = ctx.clock.now()) =>
  ctx.jobs.schedule({ key: jobKey(memberId), kind: 'safety.look', runAt, payload: { memberId, familyId } });

export async function lookAtAll(ctx: Ctx, userId: string): Promise<void> {
  for (const person of await ctx.access.memberships(userId)) await lookSoon(ctx, person);
}

/** Somebody has left the family: nobody looks after them here any more, and they hear nothing more about anybody. */
export async function forget(ctx: Ctx, memberId: string): Promise<void> {
  await ctx.jobs.cancel(jobKey(memberId));
  await ctx.db
    .delete(safetyTold)
    .where(or(eq(safetyTold.memberId, memberId), eq(safetyTold.receiverId, memberId)));
}

export async function look(
  ctx: Ctx,
  { memberId, familyId }: { memberId: string; familyId: string },
): Promise<void> {
  const person = (await ctx.access.family(familyId)).find(({ id }) => id === memberId);
  if (!person) return;
  if (person.offSince) {
    await startAnew(ctx, person);
    return lookSoon(ctx, person, plus(ctx.clock.now(), MEANWHILE));
  }
  const settings = await settingsOf(ctx, memberId);
  const phone = (await ctx.phones.main([person.userId])).get(person.userId);
  const moments = [
    await tellAboutPhone(ctx, person, settings),
    await writeFeed(ctx, person, phone),
    settings.inactivity.enabled ? await askIfQuiet(ctx, person, phone, settings) : null,
  ].filter((moment) => moment !== null);
  if (moments.length > 0) await lookSoon(ctx, person, moments.reduce(earlier));
}

/** Nobody looks before this day, for example during a stay in hospital. */
const isResting = (ctx: Ctx, { timezone }: Member, { inactivity }: SafetySettings) =>
  inactivity.pausedUntil !== null && localDay(ctx.clock.now(), timezone) < inactivity.pausedUntil;

/** Whoever is to hear something about the phone, or that it is back, hears it. Returns when the next one is to. */
async function tellAboutPhone(ctx: Ctx, person: Member, settings: SafetySettings): Promise<Date | null> {
  const now = ctx.clock.now();
  const rows = await ctx.db.select().from(safetyTold).where(eq(safetyTold.memberId, person.id));
  const close = await closest(ctx, person);
  const family = await ctx.access.family(person.familyId);
  const others = family.filter((reader) => reader.id !== person.id && !reader.offSince);
  const turnOf = await passOn(ctx, person, { others, close, rows });
  const isWatched = settings.inactivity.enabled && !isResting(ctx, person, settings);
  const moments: Date[] = [];
  for (const reader of others) {
    const told = rows.find((row) => row.receiverId === reader.id) ?? null;
    const isClose = close.includes(reader.id);
    const passedOn = isClose ? null : turnOf(reader);
    const looksAfterChild = person.role === 'child' && ctx.access.can(reader, 'family.manage');
    if (!(told || isClose || passedOn || looksAfterChild)) continue;
    // Not how the phone is, but how it looks to them: during a silent SOS some do not know everything.
    const seen = (await ctx.presence.of(reader, [person])).get(person.id);
    if (!seen) continue;
    const since = seen.lastSeenAt ?? (await signedOutAt(ctx, person)) ?? person.joinedAt;
    const next = nextNews({
      now,
      timezone: person.timezone,
      state: seen.state,
      since,
      hasDevice: seen.lastSeenAt !== null,
      told,
      isClose,
      passedOn,
      looksAfterChild,
      isInterested: (await readPrefs(ctx, reader.id)).battery,
      tellClose: settings.unreachable.tellClose,
      hours: isWatched ? settings.inactivity : null,
    });
    if (!next) continue;
    // After a start of the server a phone can be on again without our knowing.
    const at = next.news === 'back' || next.news === 'paused' ? next.at : ctx.phones.judgeAt(next.at);
    if (at > now) {
      moments.push(at);
      continue;
    }
    await tellPhoneNews(ctx, person, reader, {
      news: next.news,
      before: told?.news ?? null,
      seen,
      since,
      isWatched,
      notReached: passedOn ? family.filter(({ id }) => close.includes(id)) : [],
    });
    await remember(ctx, person, reader, next.news);
    // Whether it reaches them decides whether others are to hear it.
    if (next.news === 'off' || next.news === 'unreachable') moments.push(now);
  }
  return moments.length > 0 ? moments.reduce(earlier) : null;
}

/**
 * No news about a phone ends with nobody either. When it has reached none of the close contacts, the admins and
 * caregivers have their turn, and then the others, as with the last step of a question, but as quietly as before:
 * nobody is woken for an empty battery.
 */
async function passOn(
  ctx: Ctx,
  person: Member,
  { others, close, rows }: { others: Member[]; close: string[]; rows: SafetyToldRow[] },
): Promise<(reader: Member) => PassedOn | null> {
  const away = rows.filter(({ news }) => news !== 'paused').sort((a, b) => Number(a.at) - Number(b.at));
  const isReached = async (told: SafetyToldRow[]) => {
    const ids = told.map((row) => row.receiverId);
    return (await ctx.alarms.reached(tags.phone(person.id), ids)).size > 0;
  };
  const first = away.filter((row) => close.includes(row.receiverId));
  const last = first.at(-1);
  if (!last || (await isReached(first))) return () => null;

  const { news } = last;
  const at = plus(last.at, NEXT_AFTER);
  const carers = others.filter((reader) => isCarer(reader) && !close.includes(reader.id));
  if (carers.length === 0) return () => ({ news, at });
  const told = away.filter((row) => row.news === news && carers.some(({ id }) => id === row.receiverId));
  const rest = (await isReached(told)) ? null : { news, at: plus(told.at(-1)?.at ?? at, AFTER_CARERS) };
  return (reader) => (carers.includes(reader) ? { news, at } : rest);
}

async function remember(ctx: Ctx, person: Member, reader: Member, news: PhoneNews | 'back'): Promise<void> {
  const key = { memberId: person.id, receiverId: reader.id };
  if (news === 'back') {
    const here = and(eq(safetyTold.memberId, person.id), eq(safetyTold.receiverId, reader.id));
    await ctx.db.delete(safetyTold).where(here);
    return;
  }
  const values = { news, at: ctx.clock.now() };
  await ctx.db
    .insert(safetyTold)
    .values({ ...key, ...values })
    .onConflictDoUpdate({ target: [safetyTold.memberId, safetyTold.receiverId], set: values });
}

/** When the person was last signed out of a device, by themselves or because it was lost. */
async function signedOutAt(ctx: Ctx, { userId }: Member): Promise<Date | null> {
  const [row] = await ctx.db
    .select({ at: max(devices.revokedAt) })
    .from(devices)
    .where(eq(devices.userId, userId));
  return row?.at ?? null;
}

type Notice = 'lowBatteryAt' | 'offAt';

/** Writes down that something is said now. False when it was said before. */
async function sayOnce(ctx: Ctx, memberId: string, notice: Notice): Promise<boolean> {
  const values = { [notice]: ctx.clock.now() };
  const { rowCount } = await ctx.db
    .insert(safetyNotices)
    .values({ memberId, ...values })
    .onConflictDoUpdate({
      target: safetyNotices.memberId,
      set: values,
      setWhere: isNull(safetyNotices[notice]),
    });
  return Boolean(rowCount);
}

/** It is over and may be said again next time. False when it had not been said. */
async function takeBack(ctx: Ctx, memberId: string, notice: Notice): Promise<boolean> {
  const { rowCount } = await ctx.db
    .update(safetyNotices)
    .set({ [notice]: null })
    .where(and(eq(safetyNotices.memberId, memberId), isNotNull(safetyNotices[notice])));
  return Boolean(rowCount);
}

/** The family reads in the feed that a phone was switched off, and on again. During an SOS nothing of it. */
async function writeFeed(ctx: Ctx, person: Member, phone: Phone | undefined): Promise<Date | null> {
  if (!phone?.state || (await ctx.emergencies.running(person.userId))) return null;
  const { poweredOffAt, unreachableSince, batteryPct: pct } = phone.state;
  const { id, familyId } = person;
  const add = (type: 'phone.off' | 'phone.on') =>
    ctx.feed.add({ type, familyId, subjectId: id, data: { pct }, visibleTo: 'family' });
  if (poweredOffAt) {
    const from = ctx.phones.judgeAt(plus(poweredOffAt, GRACE));
    if (from > ctx.clock.now()) return from;
    if (await sayOnce(ctx, id, 'offAt')) await add('phone.off');
  } else if (!unreachableSince && (await takeBack(ctx, id, 'offAt'))) await add('phone.on');
  return null;
}

/** So often we look whether things have changed: an SOS, an open question, a phone that is away. */
const MEANWHILE = '15m';
/** Also without news, because the hours of the day move with the person. */
const AT_LEAST = '30m';
/** A question would wait for a phone that is perhaps gone for good. */
const UNTIL_CONNECTED = '5m';
/**
 * A phone that comes back says hello first and a moment later what happened while it was away. An ordinary sign of life
 * looks the same from here, so this must be short: the question is to come at the hour that was set.
 */
const A_MOMENT = '20s';

/** What is quiet meanwhile does not count afterwards. */
async function startAnew(ctx: Ctx, { id }: Member): Promise<void> {
  const values = { inactivitySince: ctx.clock.now() };
  await ctx.db.update(safetySettings).set(values).where(eq(safetySettings.memberId, id));
}

/** Asks "İyi misin?" when nothing was seen of the person for too long. Returns when to look again. */
async function askIfQuiet(
  ctx: Ctx,
  person: Member,
  phone: Phone | undefined,
  { inactivity }: SafetySettings,
): Promise<Date> {
  const now = ctx.clock.now();
  const { timezone, userId } = person;
  if (inactivity.pausedUntil && localDay(now, timezone) < inactivity.pausedUntil) {
    return nextHours(now, inactivity, timezone, inactivity.pausedUntil);
  }
  if ((await ctx.emergencies.running(userId)) || phone?.state?.paused) {
    await startAnew(ctx, person);
    return plus(now, MEANWHILE);
  }
  // A phone that says nothing cannot say either whether somebody is quiet.
  if (!phone?.state || phone.state.unreachableSince || phone.state.poweredOffAt) return plus(now, MEANWHILE);
  if (await openTo(ctx, person.id)) return plus(now, MEANWHILE);

  const from = await countsFrom(ctx, person, phone);
  const { lastActivityAt: seenAt, protectionAt: reportedAt } = phone.state;
  const quietSince = seenAt ? later(seenAt, from) : from;
  const quiet = afterQuiet(now, quietSince, `${inactivity.hours}h`, inactivity, timezone);
  const due = quiet && ctx.phones.judgeAt(quiet);
  if (!due || due > now) return due ? earlier(due, plus(now, AT_LEAST)) : plus(now, AT_LEAST);
  if (!(await ctx.link.answers(userId))) return plus(now, UNTIL_CONNECTED);
  if (reportedAt && plus(reportedAt, A_MOMENT) > now) return plus(reportedAt, A_MOMENT);
  await askBySystem(ctx, person, { cause: 'inactivity', quietSince: seenAt ?? from });
  return plus(now, MEANWHILE);
}

/**
 * What was quiet before this does not count: when the watch began, when the phone became the one that counts, and
 * when the last question ended. Somebody who took their question back knows nothing new about the person.
 */
async function countsFrom(ctx: Ctx, person: Member, { device }: Phone): Promise<Date> {
  const [last] = await ctx.db
    .select({ endedAt: checkins.endedAt })
    .from(checkins)
    .where(
      and(
        eq(checkins.toId, person.id),
        ne(checkins.state, 'open'),
        or(isNull(checkins.endedBy), ne(checkins.endedBy, 'withdrawn')),
      ),
    )
    .orderBy(desc(checkins.askedAt))
    .limit(1);
  const moments = [
    await watchedSince(ctx, person.id),
    device.signedInAt,
    device.chosenAt,
    await signedOutAt(ctx, person),
    last?.endedAt ?? null,
  ];
  return moments.filter((moment) => moment !== null).reduce(later);
}

/** So much more than the alert level, and the phone counts as charged. */
const CHARGED_BY = 10;

/**
 * The close contacts hear of a low battery once per discharge. A loose plug starts no new one, but whose phone is away
 * meanwhile does not read later that it was not charging.
 */
export async function onBattery(
  ctx: Ctx,
  userId: string,
  { pct, charging }: { pct: number; charging: boolean },
): Promise<void> {
  for (const person of await ctx.access.memberships(userId)) {
    if (person.offSince) return;
    const { alertPct } = (await settingsOf(ctx, person.id)).battery;
    const isLow = !charging && pct <= alertPct;
    if (!isLow && pct < alertPct + CHARGED_BY) {
      if (charging) await dropLowBattery(ctx, person);
      continue;
    }
    await ctx.db.transaction(async () => {
      const isNews = await (isLow ? sayOnce : takeBack)(ctx, person.id, 'lowBatteryAt');
      if (!isNews) return;
      if (isLow) return tellLowBattery(ctx, person, await closest(ctx, person), pct);
      // Others may have heard it than would hear it now.
      const family = (await ctx.access.family(person.familyId)).map(({ id }) => id);
      await forgetLowBattery(ctx, person, family);
    });
  }
}
