import { and, asc, desc, eq, gt, inArray, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Member } from '../../core/access.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { Presence } from '../../core/presence.ts';
import { later, plus, type Duration } from '../../core/time.ts';
import {
  members,
  sirens,
  sirenTargets,
  type SirenRow,
  type SirenState,
  type SirenTargetRow,
} from '../../db/schema/index.ts';
import { blockedBy } from '../chat/blocks.ts';
import { sirenAllow } from '../safety/settings.ts';
import type { NewSiren, Siren, SirenList } from './shapes.ts';

/** So long a phone rings if nobody answers. */
const RING_SEC = 60;
/** From here on "it has not rung" is no longer too early. */
const SETTLED_AFTER = '10s';
/** Whoever has not answered is rung twice more, counted from the first time. */
const AGAIN_AFTER = { 2: '2m', 3: '4m' } as const;
/** So long a phone that comes back still rings. */
const LASTS = '10m';
const MOST = { count: 5, per: '1h' } as const;
const SHOWN = '1d';
const KEPT = '30d';

const tagOf = (sirenId: string) => `siren:${sirenId}`;
const wasRefused = (state: SirenState) => state === 'not_allowed' || state === 'limited';

interface Call {
  siren: SirenRow;
  targets: SirenTargetRow[];
}

const inFamilyOrder = [asc(members.joinedAt), asc(members.id)];
const targetsOf = async (ctx: Ctx, sirenId: string): Promise<SirenTargetRow[]> => {
  const rows = await ctx.db
    .select({ target: sirenTargets })
    .from(sirenTargets)
    .innerJoin(members, eq(members.id, sirenTargets.memberId))
    .where(eq(sirenTargets.sirenId, sirenId))
    .orderBy(...inFamilyOrder);
  return rows.map(({ target }) => target);
};

/** Only one after the other changes anything about it: receipts of several phones arrive at the same moment. */
async function claim(ctx: Ctx, sirenId: string): Promise<Call | null> {
  const [siren] = await ctx.db.select().from(sirens).where(eq(sirens.id, sirenId)).for('update');
  return siren ? { siren, targets: await targetsOf(ctx, sirenId) } : null;
}

async function setState(
  ctx: Ctx,
  { sirenId, memberId }: SirenTargetRow,
  state: SirenState,
  at = ctx.clock.now(),
): Promise<void> {
  await ctx.db
    .update(sirenTargets)
    .set({ state, at })
    .where(and(eq(sirenTargets.sirenId, sirenId), eq(sirenTargets.memberId, memberId)));
}

/** Those of the others who let this member ring them. */
async function willing(ctx: Ctx, me: Member, others: Member[]): Promise<Set<string>> {
  const allowed = await sirenAllow(
    ctx,
    others.map((other) => other.id),
  );
  const found = new Set<string>();
  for (const other of others) {
    if (!ctx.access.can(me, 'siren.send', other)) continue;
    const allow = allowed.get(other.id);
    const isClose = async () => (await ctx.access.closeContacts(other)).some(({ id }) => id === me.id);
    if (allow === 'family' || (allow === 'close' && (await isClose()))) found.add(other.id);
  }
  return found;
}

/** Until when these people cannot be rung by this one again. By user id; in all families they share. */
async function limitedUntil(ctx: Ctx, me: Member, others: Member[]): Promise<Map<string, Date>> {
  const sender = alias(members, 'sender');
  const now = ctx.clock.now();
  const rows = await ctx.db
    .select({ userId: members.userId, at: sirens.at })
    .from(sirenTargets)
    .innerJoin(sirens, eq(sirens.id, sirenTargets.sirenId))
    .innerJoin(sender, eq(sender.id, sirens.fromId))
    .innerJoin(members, eq(members.id, sirenTargets.memberId))
    .where(
      and(
        eq(sender.userId, me.userId),
        inArray(
          members.userId,
          others.map((other) => other.userId),
        ),
        gt(sirens.at, plus(now, `-${MOST.per}`)),
        notInArray(sirenTargets.state, ['not_allowed', 'limited']),
      ),
    )
    .orderBy(desc(sirens.at));
  const until = new Map<string, Date>();
  for (const { userId } of others) {
    const oldest = rows.filter((row) => row.userId === userId)[MOST.count - 1];
    if (oldest) until.set(userId, plus(oldest.at, MOST.per));
  }
  return until;
}

/** Sounds a siren on the phones of these members, for each of them on its own. */
export function sound(ctx: Ctx, me: Member, { id, memberIds, message }: NewSiren): Promise<Siren> {
  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${tagOf(me.userId)}, 0))`);
    const known = await claim(ctx, id);
    if (known) {
      if (known.siren.fromId !== me.id) throw new AppError('conflict');
      return toSiren(known);
    }
    if (memberIds.includes(me.id)) throw new AppError('invalid_request');
    ctx.access.requireNotSuspended(me);
    const others = await ctx.access.members(me, memberIds);
    const allowed = await willing(ctx, me, others);
    const limited = await limitedUntil(ctx, me, others);
    if (others.every((other) => limited.has(other.userId))) {
      const first = [...limited.values()].reduce((a, b) => (a < b ? a : b));
      const retryAfterSec = Math.ceil((first.getTime() - ctx.clock.now().getTime()) / 1000);
      throw new AppError('rate_limited', { text: { key: 'sirens.limited' }, details: { retryAfterSec } });
    }

    const seen = await ctx.presence.of(me, others);
    const now = ctx.clock.now();
    const targets: SirenTargetRow[] = [];
    const toRing: Member[] = [];
    for (const other of others) {
      const refusal = await ctx.emergencies.refusal(me, other);
      const isStopped = cannotHear(ctx, other, seen.get(other.id));
      let state: SirenState = 'sent';
      if (!allowed.has(other.id) || refusal === 'not_allowed') state = 'not_allowed';
      else if (limited.has(other.userId)) state = 'limited';
      else if (isStopped) state = 'unreachable';
      // For the sender the phone of somebody hiding from them says nothing: ten seconds later it is unreachable. On
      // their other devices it arrives as always, see `ring`.
      else toRing.push(other);
      targets.push({ sirenId: id, memberId: other.id, state, at: now, rounds: 0 });
    }
    const siren: SirenRow = {
      id,
      familyId: me.familyId,
      fromId: me.id,
      message: message ?? null,
      at: now,
      stoppedAt: null,
    };
    await tx.insert(sirens).values(siren);
    await tx.insert(sirenTargets).values(targets);
    await ring(ctx, siren, me, toRing, 1);

    const payload = { sirenId: id };
    const key = tagOf(id);
    if (targets.some(({ state }) => !wasRefused(state))) {
      await ctx.jobs.schedule({
        key: `${key}:settle`,
        kind: 'siren.settle',
        runAt: plus(now, SETTLED_AFTER),
        payload,
      });
      for (const round of [2, 3] as const) {
        const runAt = plus(now, AGAIN_AFTER[round]);
        await ctx.jobs.schedule({
          key: `${key}:${round}`,
          kind: 'siren.again',
          runAt,
          payload: { ...payload, round },
        });
      }
      await ctx.jobs.schedule({ key: `${key}:over`, kind: 'siren.over', runAt: plus(now, LASTS), payload });
    }
    const call = { siren, targets: await targetsOf(ctx, id) };
    changed(ctx, call);
    return toSiren(call);
  });
}

async function ring(
  ctx: Ctx,
  { id: sirenId, familyId, message, at }: SirenRow,
  from: Member,
  targets: Member[],
  round: 1 | 2 | 3,
): Promise<void> {
  if (targets.length === 0) return;
  const over = plus(at, LASTS);
  const ttl: Duration = `${Math.ceil((over.getTime() - ctx.clock.now().getTime()) / 1000)}s`;
  for (const target of targets) {
    // The siren itself comes, but nobody has to read words of somebody they have blocked.
    const isBlocked = (await blockedBy(ctx, target.id, [from.id])).has(from.id);
    const words = isBlocked ? null : message;
    await ctx.notify({
      type: 'siren.start',
      familyId,
      to: [target.id],
      about: from.id,
      priority: 'critical',
      channel: 'siren',
      title: { key: 'sirens.title', params: { name: from.displayName } },
      body: words ?? { key: 'sirens.noMessage' },
      tag: tagOf(sirenId),
      link: `/member/${from.id}`,
      buttons: [
        { id: 'answer', label: { key: 'sirens.here' }, action: 'siren.answer', payload: { sirenId } },
      ],
      ttl,
      listed: round === 1,
      // They sound it with their own hand, and the siren itself can be read by whoever is rung.
      evenFrozen: true,
      data: {
        sirenId,
        round,
        fromName: from.displayName,
        message: words,
        ringSec: RING_SEC,
        answerToken: ctx.actions.token(target.id, 'siren.answer', { sirenId }, ttl),
      },
      exceptDevices: await hidingPlaces(ctx, from, target, at),
    });
  }
  await ctx.db
    .update(sirenTargets)
    .set({ rounds: sql`${sirenTargets.rounds} + 1` })
    .where(
      and(
        eq(sirenTargets.sirenId, sirenId),
        inArray(
          sirenTargets.memberId,
          targets.map((target) => target.id),
        ),
      ),
    );
}

/** What a phone says about it. The main one counts, until somebody answers on any of them. */
export function heard(
  ctx: Ctx,
  { type, data, state, main, memberId, familyId, deviceId, at }: BusEvents['link.receipt'],
): Promise<void> {
  return ctx.db.transaction(async () => {
    if (type !== 'siren.start' || !memberId || !familyId || state === 'shown') return;
    const sirenId = String(data['sirenId']);
    if (state === 'answered') {
      const me = await ctx.access.member({ familyId }, memberId);
      await answer(ctx, me, sirenId, { at, deviceId });
      return;
    }
    const call = main ? await claim(ctx, sirenId) : null;
    const target = call?.targets.find((row) => row.memberId === memberId);
    if (!call || !target || target.state === 'answered') return;
    if (state === 'delivered' && target.state !== 'sent' && target.state !== 'unreachable') return;
    const people = await ctx.access.everybody(familyId);
    const from = people.find(({ id }) => id === call.siren.fromId);
    const me = people.find(({ id }) => id === memberId);
    // They are hiding from the sender now, for whom their phone has lost its connection.
    if (!from || !me || (await ctx.emergencies.cutOffSince(from, me))) return;
    await setState(ctx, target, state);
    changed(ctx, call);
  });
}

/** Ten seconds are over: whoever sounded it has to know now whether to call instead. */
export async function settle(ctx: Ctx, sirenId: string): Promise<void> {
  const call = await claim(ctx, sirenId);
  if (!call) return;
  const early = call.targets.filter(({ state }) => state === 'sent' || state === 'delivered');
  for (const target of early) {
    // A phone that has it and does not say that it rings is no help either.
    await setState(ctx, target, target.state === 'sent' ? 'unreachable' : 'failed');
  }
  if (early.length > 0) changed(ctx, call);
}

const waiting = ({ targets }: Call) =>
  targets.filter(({ state }) => state !== 'answered' && !wasRefused(state));

/** Whether a siren still waits for an answer, on their phone or from others. */
export async function isRinging(ctx: Ctx, userId: string): Promise<boolean> {
  const found = await ctx.db
    .select({ id: sirens.id })
    .from(sirens)
    .innerJoin(sirenTargets, eq(sirenTargets.sirenId, sirens.id))
    .innerJoin(members, or(eq(members.id, sirens.fromId), eq(members.id, sirenTargets.memberId)))
    .where(
      and(
        eq(members.userId, userId),
        isNull(sirens.stoppedAt),
        gt(sirens.at, plus(ctx.clock.now(), `-${LASTS}`)),
        notInArray(sirenTargets.state, ['answered', 'not_allowed', 'limited']),
      ),
    )
    .limit(1);
  return found.length > 0;
}

/** They have stopped the protection. Where only the app is off, because the licence has ended, a siren still rings. */
const cannotHear = (ctx: Ctx, other: Member, seen: Presence | undefined) =>
  other.offSince ? !ctx.licence.hearsAlarms(other) : seen?.state === 'paused';

export async function ringAgain(ctx: Ctx, sirenId: string, round: 2 | 3): Promise<void> {
  const call = await claim(ctx, sirenId);
  if (!call || call.siren.stoppedAt) return;
  const { siren } = call;
  const family = await ctx.access.family(siren.familyId);
  const from = family.find(({ id }) => id === siren.fromId);
  if (!from) return;
  const newer = await ctx.db
    .select({ memberId: sirenTargets.memberId })
    .from(sirenTargets)
    .innerJoin(sirens, eq(sirens.id, sirenTargets.sirenId))
    .where(and(eq(sirens.fromId, from.id), gt(sirens.at, siren.at)));
  const others = family.filter(({ id }) => waiting(call).some(({ memberId }) => memberId === id));
  const seen = await ctx.presence.of(from, others);
  const toRing: Member[] = [];
  for (const other of others) {
    // The later siren of the same person rings for both.
    if (newer.some(({ memberId }) => memberId === other.id)) continue;
    if (cannotHear(ctx, other, seen.get(other.id))) continue;
    if ((await ctx.emergencies.refusal(from, other)) === 'not_allowed') continue;
    toRing.push(other);
  }
  await ring(ctx, siren, from, toRing, round);
}

/**
 * The phones from which this person has called for help in silence, if the sender was left out. Such a siren does not
 * ring there later either, although one for a phone that comes back does: they may say that it is over in the place
 * where they are hiding.
 */
async function hidingPlaces(ctx: Ctx, from: Member, { userId }: Member, since: Date): Promise<string[]> {
  const silences = await ctx.emergencies.silences(userId);
  return silences
    .filter(({ until, knowers }) => (until === null || until > since) && !knowers.has(from.id))
    .flatMap(({ callers }) => callers);
}

/** Nobody has answered for ten minutes. */
export async function finish(ctx: Ctx, sirenId: string): Promise<void> {
  const call = await claim(ctx, sirenId);
  if (!call) return;
  for (const { memberId } of waiting(call)) await record(ctx, call.siren, memberId, false);
}

/** One line for each person, for whoever sounded it and for the one it was for. */
async function record(
  ctx: Ctx,
  { id: sirenId, familyId, fromId, message }: SirenRow,
  memberId: string,
  answered: boolean,
): Promise<void> {
  const isBlocked = (await blockedBy(ctx, memberId, [fromId])).has(fromId);
  const readers = isBlocked
    ? [
        { visibleTo: [fromId], message, once: '' },
        { visibleTo: [memberId], message: null, once: ':own' },
      ]
    : [{ visibleTo: [fromId, memberId], message, once: '' }];
  for (const { visibleTo, message: words, once } of readers) {
    await ctx.feed.add({
      type: 'siren.rung',
      familyId,
      actorId: fromId,
      subjectId: memberId,
      data: { sirenId, message: words, answered },
      visibleTo,
      once: `${tagOf(sirenId)}:${memberId}${once}`,
      update: true,
      // Whoever sounded it gets this entry for a phone that is switched off too, so a missing one would say something.
      evenFrozen: true,
    });
  }
}

/**
 * "Buradayım", on any device. It answers everything this person has sounded lately. False when the sender hears nothing
 * of it, because a silent SOS leaves them out: it only becomes quiet on this phone, and stays open on all the others.
 */
export function answer(
  ctx: Ctx,
  me: Member,
  sirenId: string,
  { at, deviceId }: { at: Date; deviceId: string | null },
): Promise<boolean> {
  return ctx.db.transaction(async (tx) => {
    const [asked] = await tx.select().from(sirens).where(eq(sirens.id, sirenId));
    if (!asked) throw new AppError('gone');
    const open = await tx
      .select({ id: sirens.id })
      .from(sirens)
      .innerJoin(sirenTargets, eq(sirenTargets.sirenId, sirens.id))
      .where(
        and(
          eq(sirens.fromId, asked.fromId),
          eq(sirenTargets.memberId, me.id),
          notInArray(sirenTargets.state, ['answered', 'not_allowed', 'limited']),
          or(eq(sirens.id, sirenId), gt(sirens.at, plus(asked.at, `-${LASTS}`))),
        ),
      )
      .orderBy(sirens.id);
    const from = (await ctx.access.everybody(asked.familyId)).find(({ id }) => id === asked.fromId);
    if (from && (await ctx.emergencies.heldFrom(me.userId)).has(from.id)) {
      if (deviceId) await ctx.link.withdraw([me.id], tagOf(sirenId), { onlyDevice: deviceId });
      return false;
    }
    // A phone says it twice at the same moment, with its receipt and with the button.
    let isNew = false;
    for (const { id } of open) {
      await ctx.alarms.answered(me, tagOf(id), { except: deviceId ?? undefined });
      const call = await claim(ctx, id);
      const mine = call?.targets.find((row) => row.memberId === me.id);
      if (!call || !mine || mine.state === 'answered') continue;
      isNew = true;
      await setState(ctx, mine, 'answered', later(at, call.siren.at));
      await record(ctx, call.siren, me.id, true);
      changed(ctx, call);
    }
    if (isNew) {
      await ctx.notify({
        type: 'siren.answered',
        familyId: asked.familyId,
        to: [asked.fromId],
        about: me.id,
        channel: 'siren',
        title: { key: 'sirens.answeredTitle', params: { name: me.displayName } },
        body: { key: 'sirens.answeredBody' },
        tag: `${tagOf(sirenId)}:${me.id}`,
        link: `/member/${me.id}`,
        listed: false,
        data: { sirenId, memberId: me.id },
      });
    }
    return true;
  });
}

/** The one who sounded it ends it for everybody, whoever was rung only for themselves. */
export function stop(ctx: Ctx, me: Member, sirenId: string, deviceId: string | null): Promise<Siren> {
  return ctx.db.transaction(async (tx) => {
    const call = await claim(ctx, sirenId);
    const before = call && (await seenBy(ctx, me, call));
    if (!before) throw new AppError('not_found');
    const { siren } = call;
    const now = ctx.clock.now();
    if (siren.fromId !== me.id) {
      await answer(ctx, me, sirenId, { at: now, deviceId });
    } else if (!siren.stoppedAt) {
      await tx.update(sirens).set({ stoppedAt: now }).where(eq(sirens.id, sirenId));
      await ctx.jobs.cancel(tagOf(sirenId));
      const people = await ctx.access.everybody(siren.familyId);
      for (const { memberId, rounds } of waiting(call)) {
        const target = people.find(({ id }) => id === memberId);
        await record(ctx, siren, memberId, false);
        if (!target || rounds === 0) continue;
        await ctx.link.send([target.userId], {
          type: 'siren.stop',
          familyId: siren.familyId,
          memberId,
          subjectId: me.id,
          priority: 'high',
          // Takes the place of a siren that still waits, and must outlive one that is on its way.
          replaceKey: tagOf(sirenId),
          expiresAt: plus(now, '1h'),
          data: { sirenId },
        });
      }
      changed(ctx, call);
    }
    const after = await claim(ctx, sirenId);
    return (after && (await seenBy(ctx, me, after))) ?? before;
  });
}

/** Whoever sounded it sees everybody. The others see that somebody rang them, and nothing about anybody else. */
async function seenBy(ctx: Ctx, me: Member, { siren, targets }: Call): Promise<Siren | null> {
  if (siren.fromId === me.id) return toSiren({ siren, targets });
  const mine = targets.filter(({ memberId, state }) => memberId === me.id && !wasRefused(state));
  if (mine.length === 0) return null;
  const isBlocked = (await blockedBy(ctx, me.id, [siren.fromId])).has(siren.fromId);
  return toSiren({ siren: { ...siren, message: isBlocked ? null : siren.message }, targets: mine });
}

const toSiren = ({ siren: { id, fromId, message, at, stoppedAt }, targets }: Call): Siren => ({
  id,
  fromId,
  message,
  at,
  stoppedAt,
  targets: targets.map(({ memberId, state, at: since }) => ({ memberId, state, at: since })),
});

/** The sirens of the last day, newest first, and who can be rung at all. */
export async function listOf(ctx: Ctx, me: Member): Promise<SirenList> {
  const isMine = eq(sirens.fromId, me.id);
  const rows = await ctx.db
    .select({ siren: sirens, target: sirenTargets })
    .from(sirens)
    .innerJoin(sirenTargets, eq(sirenTargets.sirenId, sirens.id))
    .innerJoin(members, eq(members.id, sirenTargets.memberId))
    .where(
      and(or(isMine, eq(sirenTargets.memberId, me.id)), gt(sirens.at, plus(ctx.clock.now(), `-${SHOWN}`))),
    )
    .orderBy(desc(sirens.at), desc(sirens.id), ...inFamilyOrder);
  const calls = new Map<string, Call>();
  for (const { siren, target } of rows) {
    const call = calls.get(siren.id) ?? { siren, targets: [] };
    call.targets.push(target);
    calls.set(siren.id, call);
  }
  const items: Siren[] = [];
  for (const call of calls.values()) {
    const siren = await seenBy(ctx, me, call);
    if (siren) items.push(siren);
  }
  const others = (await ctx.access.family(me.familyId)).filter(({ id }) => id !== me.id);
  const allowed = await willing(ctx, me, others);
  return { items, refusedBy: others.filter(({ id }) => !allowed.has(id)).map(({ id }) => id) };
}

/** Whose phone nobody rang does not hear of it: they do not want that, or are hiding. */
function changed(ctx: Ctx, { siren, targets }: Call): void {
  const rung = targets.filter(({ rounds }) => rounds > 0).map(({ memberId }) => memberId);
  ctx.ws.toMembers([siren.fromId, ...rung], {
    type: 'siren.changed',
    familyId: siren.familyId,
    data: { id: siren.id, memberId: siren.fromId },
  });
}

/** What somebody has sounded, and what rang on their own phones. For the file they can download. */
export async function exportOf(ctx: Ctx, userId: string): Promise<unknown> {
  const sender = alias(members, 'sender');
  const rows = await ctx.db
    .select({ siren: sirens, target: sirenTargets, from: sender, to: members })
    .from(sirenTargets)
    .innerJoin(sirens, eq(sirens.id, sirenTargets.sirenId))
    .innerJoin(sender, eq(sender.id, sirens.fromId))
    .innerJoin(members, eq(members.id, sirenTargets.memberId))
    .where(or(eq(sender.userId, userId), eq(members.userId, userId)))
    .orderBy(desc(sirens.at), desc(sirens.id));
  return rows
    .filter(({ target, from }) => from.userId === userId || !wasRefused(target.state))
    .map(({ siren: { at, message }, target: { state }, from, to }) => ({
      at,
      from: from.displayName,
      to: to.displayName,
      message,
      state,
    }));
}

export const forgetOld = (ctx: Ctx, now: Date) =>
  ctx.db.delete(sirens).where(lt(sirens.at, plus(now, `-${KEPT}`)));
