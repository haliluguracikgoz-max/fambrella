import { and, eq, inArray, isNull, lt, notExists, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { isAdmin, needsCare, type Member } from '../../core/access.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Alerted } from '../../core/emergencies.ts';
import { AppError } from '../../core/errors.ts';
import type { DeviceCaller } from '../../core/identity.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { samePhone } from '../../core/silentChoices.ts';
import { earlier, later, phoneTime, plus } from '../../core/time.ts';
import {
  sosAlerts,
  sosFamilies,
  sosResponses,
  type SosFamilyRow,
  type SosRow,
} from '../../db/schema/index.ts';
import { claim, find, inTurn, isOpen, keepPoint, load, pointOf, tagOf, type Emergency } from './rows.ts';
import type { HelpCall, Sos } from './shapes.ts';
import {
  alarm,
  familiesOf,
  isUnheard,
  LASTS,
  openFamilies,
  refresh,
  report,
  REPORT_AFTER,
  tellEnd,
  tellPerson,
  tellPosition,
} from './tell.ts';
import { addToTrack, isNews } from './track.ts';
import type { Round } from './types.ts';
import { ownView, seenBy } from './view.ts';
import { whereIs } from './where.ts';
import { endedBy, type Ending } from './words.ts';

/** Nothing older is opened: a phone keeps a call it could not send for a day. */
const OLDEST_CALL = '24h';
/** Whoever has not reacted to the alarm is told twice more, and a last time if a silent one has reached nobody by then. */
const AGAIN_AFTER: Round[] = ['60s', '180s'];
const UNHEARD_AFTER: Round = '10m';
/** "Yanlışlıkla bastım" is often said only after "Güvendeyim". So long it still counts. */
const CORRECTED_WITHIN = '10m';
const KEPT = '90d';

/**
 * Somebody needs help. The call may come twice at the same moment, hours late, from another device of theirs, or
 * when it is all over. In the end everybody who may know has heard of it as often as they should.
 */
export function help(ctx: Ctx, { id: deviceId, userId }: DeviceCaller, heard: HelpCall): Promise<Sos[]> {
  return ctx.db.transaction(async () => {
    await inTurn(ctx, userId);
    // Whoever tests the app for a shop shares the account with others, and the numbers are nobody else's business.
    const isShared = heard.smsSentTo.length > 0 && (await ctx.accounts.isReview(userId));
    const call = isShared ? { ...heard, smsSentTo: [] } : heard;
    const known = await find(ctx, userId, call.id);
    if (known && known.sos.userId !== userId) throw new AppError('conflict');
    if (known && !isOpen(known)) return ownView(ctx, known);

    const running = await ctx.emergencies.running(userId);
    if (running?.kind === 'silent' && call.kind === 'crash') {
      // An impact changes nothing for somebody who is hiding.
      const silent = known ?? (await claim(ctx, running.sosId));
      if (silent) await addAlias(ctx, silent.sos, call.id);
      return silent ? ownView(ctx, silent) : [];
    }

    const now = ctx.clock.now();
    const at = later(phoneTime(call.at ?? now, now), plus(now, `-${OLDEST_CALL}`));
    const point = call.point && {
      ...call.point,
      at: phoneTime(call.point.at ?? at, now),
      source: 'live' as const,
    };
    const { sosId, news, families } = await ctx.emergencies.start({
      sosId: known?.sos.id ?? call.id,
      userId,
      deviceId,
      kind: call.kind,
      at,
      point,
    });
    // Over long ago, or there is no family that could be told.
    if (families.length === 0) return [];

    const before = await claim(ctx, sosId);
    if (before) await add(ctx, before, call, point, news === 'loud');
    else await open(ctx, { ...call, id: sosId, at, point }, userId, families);
    const emergency = await claim(ctx, sosId);
    if (!emergency) throw new Error('An emergency was not stored');
    // The same call again only adds what is new. Any other one is a new cry for help.
    if (known && news === 'again') refresh(ctx, emergency, families);
    else await tellEverybody(ctx, emergency, families, news);
    return ownView(ctx, emergency);
  });
}

async function open(
  ctx: Ctx,
  { id, kind, at, point, note, smsSentTo }: HelpCall & { at: Date; point: LocPoint | null },
  userId: string,
  families: Alerted[],
): Promise<void> {
  await ctx.db.insert(sosAlerts).values({
    id,
    userId,
    kind,
    startedAt: at,
    alertedAt: ctx.clock.now(),
    point: point && keepPoint(point),
    note,
    smsSentTo,
  });
  for (const { person } of families) {
    const { place } = await whereIs(ctx, person.familyId, point);
    await ctx.db
      .insert(sosFamilies)
      .values({ sosId: id, familyId: person.familyId, memberId: person.id, place });
  }
  if (point && point.at >= at) await addToTrack(ctx, id, [point]);
}

const addAlias = (ctx: Ctx, { id, otherIds }: SosRow, alias: string) =>
  alias === id || otherIds.includes(alias)
    ? undefined
    : ctx.db
        .update(sosAlerts)
        .set({ otherIds: [...otherIds, alias] })
        .where(eq(sosAlerts.id, id));

/** What a further call says and we do not know yet. */
async function add(
  ctx: Ctx,
  emergency: Emergency,
  call: HelpCall,
  point: LocPoint | null,
  isLoud: boolean,
): Promise<void> {
  const { sos } = emergency;
  const now = ctx.clock.now();
  const isKnown = call.id === sos.id || sos.otherIds.includes(call.id);
  await addAlias(ctx, sos, call.id);
  const numbers = call.smsSentTo.filter((number) => !sos.smsSentTo.some((known) => samePhone(known, number)));
  // What was said while it was silent is kept apart, also when the phone repeats it in the loud call.
  const noteWhileSilent = isLoud ? sos.note : sos.noteWhileSilent;
  const note = call.note === noteWhileSilent ? null : call.note;
  await ctx.db
    .update(sosAlerts)
    .set({
      smsSentTo: [...sos.smsSentTo, ...numbers],
      note: note ?? (isLoud ? null : sos.note),
      ...((isLoud || !isKnown) && { alertedAt: now }),
      ...(isLoud && { kind: 'sos' as const, loudAt: now, noteWhileSilent, smsWhileSilent: sos.smsSentTo }),
    })
    .where(eq(sosAlerts.id, sos.id));
  if (point) await move(ctx, emergency, [point]);
}

/** Keeps where the person went. True when it is worth telling the others. */
async function move(ctx: Ctx, { sos, families }: Emergency, points: LocPoint[]): Promise<boolean> {
  await addToTrack(
    ctx,
    sos.id,
    points.filter((point) => point.at >= sos.startedAt),
  );
  const newest = points.at(-1);
  if (!newest || !isNews(pointOf(sos), newest)) return false;
  await ctx.db
    .update(sosAlerts)
    .set({ point: keepPoint(newest) })
    .where(eq(sosAlerts.id, sos.id));
  for (const { familyId, endedAt } of families) {
    if (endedAt) continue;
    const { place } = await whereIs(ctx, familyId, newest);
    await ctx.db
      .update(sosFamilies)
      .set({ place })
      .where(and(eq(sosFamilies.sosId, sos.id), eq(sosFamilies.familyId, familyId)));
  }
  return true;
}

const membersOf = (families: Alerted[]) =>
  families.map(({ person }) => ({ familyId: person.familyId, memberId: person.id }));

/** For what is told about a silent one. Null: everybody may know. */
const knownBy = ({ kind }: SosRow, families: Alerted[]) =>
  kind === 'silent' ? families.flatMap(({ receivers }) => receivers.map(({ member }) => member.id)) : null;

async function tellEverybody(
  ctx: Ctx,
  emergency: Emergency,
  families: Alerted[],
  news: 'started' | 'loud' | 'again' | 'over',
): Promise<void> {
  const { sos } = emergency;
  const { id: sosId, userId, kind } = sos;
  const tag = tagOf(sosId);
  const now = ctx.clock.now();
  const payload = { sosId };
  await alarm(ctx, emergency, families);
  refresh(ctx, emergency, families);

  await ctx.jobs.schedule({
    key: `${tag}:report`,
    kind: 'sos.report',
    runAt: plus(now, REPORT_AFTER),
    payload,
  });
  for (const round of kind === 'silent' ? [...AGAIN_AFTER, UNHEARD_AFTER] : AGAIN_AFTER) {
    await ctx.jobs.schedule({
      key: `${tag}:again:${round}`,
      kind: 'sos.again',
      runAt: plus(now, round),
      payload: { sosId, round },
    });
  }
  await ctx.jobs.schedule({ key: `${tag}:expire`, kind: 'sos.expire', runAt: plus(now, LASTS), payload });
  // Another device of the person has asked for the same help: the alarm is new, the rest is known.
  if (news === 'again') return;

  const about = news === 'loud' ? 'loud' : 'start';
  await ctx.jobs.schedule({
    key: `${tag}:mail:${about}`,
    kind: 'sos.mail',
    runAt: now,
    payload: { sosId, about },
  });
  for (const { person, receivers } of families) {
    const place = emergency.families.find((family) => family.familyId === person.familyId)?.place ?? null;
    await ctx.feed.add({
      type: 'sos.started',
      familyId: person.familyId,
      actorId: person.id,
      subjectId: person.id,
      data: { sosId, kind, place },
      visibleTo: kind === 'silent' ? receivers.map(({ member }) => member.id) : 'family',
      once: `${tag}:${about}`,
    });
  }
  await ctx.bus.emit('sos.started', {
    sosId,
    userId,
    members: membersOf(families),
    kind,
    at: sos.loudAt ?? sos.startedAt,
    knownBy: knownBy(sos, families),
  });
}

/** How long an answer may have waited for the internet. The app does not send an older one. */
const STILL_TRUE = '1h';

/** "Geliyorum", or somebody looked at it: in the app, on the notification or on the watch. */
export function respond(
  ctx: Ctx,
  me: Member,
  sosId: string,
  {
    state,
    at: saidAt,
    deviceId,
    isClockRight = true,
  }: {
    state: 'seen' | 'coming';
    at: Date;
    deviceId: string | null | undefined;
    /** Of the phone that says `at`. Only its native code compares its clock with ours. */
    isClockRight?: boolean;
  },
): Promise<Sos> {
  return ctx.db.transaction(async (tx) => {
    const emergency = await claim(ctx, sosId);
    const view = emergency && (await seenBy(ctx, me, emergency));
    if (!view) throw new AppError('not_found');
    if (view.memberId === me.id) throw new AppError('forbidden');
    // Nobody is told off for being late.
    if (view.endedAt) return view;
    const { alertedAt } = emergency.sos;
    const at = isClockRight
      ? saidAt
      : believable(saidAt, { now: ctx.clock.now(), since: view.startedAt, alertedAt });

    // Whoever shares two families with the person answers for both.
    const families = await openFamilies(ctx, emergency);
    const mine = idsOf(families, me.userId);
    await tx
      .insert(sosResponses)
      .values(mine.map((memberId) => ({ sosId, memberId })))
      .onConflictDoNothing();
    /** The first answer to this alarm counts, not the last. */
    const first = (column: AnyPgColumn) =>
      sql`case when ${column} >= ${alertedAt} then ${column} else ${at} end`;
    await tx
      .update(sosResponses)
      .set({
        reachedAt: first(sosResponses.reachedAt),
        seenAt: first(sosResponses.seenAt),
        ...(state === 'coming' && { comingAt: first(sosResponses.comingAt) }),
      })
      .where(and(eq(sosResponses.sosId, sosId), inArray(sosResponses.memberId, mine)));
    await ctx.alarms.answered(me, tagOf(sosId), { except: deviceId ?? undefined });
    await report(ctx, emergency);
    refresh(ctx, emergency, families);
    return (await seenBy(ctx, me, emergency)) ?? view;
  });
}

/**
 * When somebody answered whose phone may have a wrong clock. Nobody can answer before they know of it, `since`: then the
 * clock is slow, and they may be on their way right now. So that counts, as given at the alarm.
 */
function believable(at: Date, { now, since, alertedAt }: { now: Date; since: Date; alertedAt: Date }): Date {
  // Whoever wanted to come so long ago may have been held up since then, and nobody must wait for them.
  if (at >= since && at < plus(now, `-${STILL_TRUE}`)) throw new AppError('gone');
  return later(earlier(at, now), alertedAt);
}

const idsOf = (families: Alerted[], userId: string) =>
  families.flatMap(({ receivers }) =>
    receivers.filter(({ member }) => member.userId === userId).map(({ member }) => member.id),
  );

/** A phone rang for it, or its owner answered. */
export function reached(ctx: Ctx, { type, userId, data }: BusEvents['person.reached']): Promise<void> {
  return ctx.db.transaction(async (tx) => {
    if (type !== 'sos.start') return;
    const emergency = await claim(ctx, String(data['sosId']));
    // It may have rung for an earlier alarm, and that says nothing about this one.
    if (!emergency || data['alertedAt'] !== emergency.sos.alertedAt.toISOString()) return;
    const { id: sosId, alertedAt } = emergency.sos;
    const families = await openFamilies(ctx, emergency);
    const { reachedAt } = sosResponses;
    const { rowCount } = await tx
      .update(sosResponses)
      .set({ reachedAt: ctx.clock.now() })
      .where(
        and(
          eq(sosResponses.sosId, sosId),
          inArray(sosResponses.memberId, idsOf(families, userId)),
          or(isNull(reachedAt), lt(reachedAt, alertedAt)),
        ),
      );
    if (!rowCount) return;
    await report(ctx, emergency);
    refresh(ctx, emergency, families);
  });
}

/** The phone in danger has sent positions. */
export async function moved(ctx: Ctx, { userId, points }: BusEvents['location.received']): Promise<void> {
  const [open] = await ctx.db
    .select({ id: sosAlerts.id })
    .from(sosAlerts)
    .innerJoin(sosFamilies, eq(sosFamilies.sosId, sosAlerts.id))
    .where(and(eq(sosAlerts.userId, userId), isNull(sosFamilies.endedAt)))
    .limit(1);
  if (!open) return;
  await ctx.db.transaction(async () => {
    const before = await claim(ctx, open.id);
    if (!before || !isOpen(before)) return;
    const way = points.map(({ visibleTo: _, ...point }) => point);
    if (!(await move(ctx, before, way))) return;
    const emergency = await load(ctx, open.id);
    if (!emergency) return;
    const families = await openFamilies(ctx, emergency);
    await tellPosition(ctx, emergency, families);
    refresh(ctx, emergency, families);
  });
}

/** Whoever has not reacted is told once more. Who is close by may have changed, and the phone in danger has to know. */
export async function remind(ctx: Ctx, sosId: string, round: Round = '60s'): Promise<void> {
  const emergency = await claim(ctx, sosId);
  if (!emergency) return;
  const families = await openFamilies(ctx, emergency);
  if (round === UNHEARD_AFTER && !(await isUnheard(ctx, emergency, families))) return;
  await alarm(ctx, emergency, families, { again: true, ...(round !== '60s' && { ifUnheard: 'message' }) });
  if (emergency.sos.kind === 'silent') await report(ctx, emergency);
}

export async function reportNow(ctx: Ctx, sosId: string): Promise<void> {
  const emergency = await claim(ctx, sosId);
  if (emergency) await report(ctx, emergency);
}

/** From the app: the person themselves, or for a child or an elder an admin, in their own family only. */
export function end(
  ctx: Ctx,
  me: Member,
  sosId: string,
  reason: 'safe' | 'mistake' | 'helped',
): Promise<Sos> {
  return ctx.db.transaction(async () => {
    const before = await load(ctx, sosId);
    const view = before && (await seenBy(ctx, me, before));
    if (!view) throw new AppError('not_found');
    const isOwn = view.memberId === me.id;
    const person = (await ctx.access.everybody(me.familyId)).find((member) => member.id === view.memberId);
    const mayEnd = isOwn
      ? reason !== 'helped'
      : before.sos.kind !== 'silent' && isAdmin(me) && person !== undefined && needsCare(person);
    if (!mayEnd) throw new AppError('forbidden');
    await close(ctx, before.sos, { reason, admin: isOwn ? null : me });
    const after = await load(ctx, sosId);
    return (after && (await seenBy(ctx, me, after))) ?? view;
  });
}

/** From the phone, which has asked for its own lock. */
export function endFromPhone(
  ctx: Ctx,
  { userId }: Pick<DeviceCaller, 'userId'>,
  id: string,
  reason: 'safe' | 'mistake',
): Promise<void> {
  return ctx.db.transaction(async () => {
    await inTurn(ctx, userId);
    const known = await find(ctx, userId, id);
    if (known && known.sos.userId !== userId) throw new AppError('not_found');
    if (known) return close(ctx, known.sos, { reason, admin: null });
    // It has overtaken its own start. Remembered, so that nobody is alarmed when that arrives.
    const now = ctx.clock.now();
    await ctx.db.insert(sosAlerts).values({ id, userId, kind: 'sos', startedAt: now, alertedAt: now });
  });
}

/** Nobody has ended it for 12 hours. */
export async function expire(ctx: Ctx, sosId: string): Promise<void> {
  const emergency = await load(ctx, sosId);
  if (emergency) await close(ctx, emergency.sos, { reason: 'expired', admin: null });
}

/** Over in every family, or if an admin says so only in theirs. */
async function close(ctx: Ctx, { id: sosId, userId }: SosRow, ending: Ending): Promise<void> {
  const { reason, admin } = ending;
  await inTurn(ctx, userId);
  const emergency = await claim(ctx, sosId);
  if (!emergency) return;
  if (reason === 'mistake' && !admin) await correct(ctx, emergency, ending);
  const { sos } = emergency;
  const open = await openFamilies(ctx, emergency);
  const ended = open.filter(({ person }) => !admin || person.familyId === admin.familyId);
  const goesOn = open.filter((family) => !ended.includes(family));
  if (ended.length === 0) return;

  const at = ctx.clock.now();
  const tag = tagOf(sosId);
  if (goesOn.length === 0) await ctx.jobs.cancel(tag);
  await ctx.jobs.schedule({
    key: `${tag}:mail:end`,
    kind: 'sos.mail',
    runAt: at,
    payload: { sosId, about: 'end' },
  });
  await writeEnd(ctx, sos, ended, ending, { endedAt: at });
  await ctx.emergencies.end(sosId, admin?.familyId);
  await tellEnd(ctx, emergency, { ended, goesOn }, ending);
  await tellPerson(ctx, emergency, { ended, goesOn }, ending);
  refresh(ctx, emergency, ended);
  await ctx.bus.emit('sos.ended', {
    sosId,
    userId,
    members: membersOf(ended),
    reason,
    at,
    knownBy: knownBy(sos, ended),
  });
}

/** Whoever has just heard that the person is safe hears that nothing had happened. No other second end counts. */
async function correct(ctx: Ctx, emergency: Emergency, ending: Ending): Promise<void> {
  const from = plus(ctx.clock.now(), `-${CORRECTED_WITHIN}`);
  const isMeant = ({ reason, endedAt }: SosFamilyRow) =>
    reason === 'safe' && endedAt !== null && endedAt >= from;
  const ended = await familiesOf(ctx, emergency, isMeant);
  if (ended.length === 0) return;
  await writeEnd(ctx, emergency.sos, ended, ending);
  await tellEnd(ctx, emergency, { ended, goesOn: [] }, ending);
  refresh(ctx, emergency, ended);
}

async function writeEnd(
  ctx: Ctx,
  { id: sosId, kind }: SosRow,
  families: Alerted[],
  ending: Ending,
  when: { endedAt?: Date } = {},
): Promise<void> {
  for (const { person, receivers } of families) {
    const { reason } = ending;
    const by = endedBy(person, ending);
    await ctx.db
      .update(sosFamilies)
      .set({ ...when, endedBy: by, reason })
      .where(and(eq(sosFamilies.sosId, sosId), eq(sosFamilies.familyId, person.familyId)));
    await ctx.feed.add({
      type: 'sos.ended',
      familyId: person.familyId,
      ...(by !== null && { actorId: by }),
      subjectId: person.id,
      data: { sosId, kind, reason, endedBy: by },
      visibleTo: kind === 'silent' ? receivers.map(({ member }) => member.id) : 'family',
      once: `${tagOf(sosId)}:end`,
      update: true,
    });
  }
}

/** Kept as long as somebody may want to look it up. */
export async function forgetOld(ctx: Ctx, now: Date): Promise<void> {
  const open = ctx.db
    .select()
    .from(sosFamilies)
    .where(and(eq(sosFamilies.sosId, sosAlerts.id), isNull(sosFamilies.endedAt)));
  await ctx.db.delete(sosAlerts).where(and(lt(sosAlerts.startedAt, plus(now, `-${KEPT}`)), notExists(open)));
}
