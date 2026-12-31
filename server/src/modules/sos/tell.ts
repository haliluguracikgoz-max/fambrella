import { and, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { Alerted } from '../../core/emergencies.ts';
import type { Button } from '../../core/notify.ts';
import { plus } from '../../core/time.ts';
import {
  families as familyTable,
  sosResponses,
  type SosFamilyRow,
  type SosRow,
} from '../../db/schema/index.ts';
import { beganAt, pointOf, tagOf, type Emergency } from './rows.ts';
import { whereIs, whereText } from './where.ts';
import { alarmText, endedBy, endText, neutral, type Ending } from './words.ts';

/** What people hear of an emergency, and what the person in danger hears of them. */

/** After this time it ends by itself. */
export const LASTS = '12h';
/** An alarm takes a moment to ring. Before that nobody is reported as not reached. Good news never waits. */
export const REPORT_AFTER = '10s';

/** With whom to tell. The one that the person joined first is in front: their phone knows its people. */
export async function familiesOf(
  ctx: Ctx,
  { sos, families }: Emergency,
  isMeant: (family: SosFamilyRow) => boolean,
): Promise<Alerted[]> {
  const ids = families.filter(isMeant).map((family) => family.familyId);
  return (await ctx.emergencies.viewers(sos.id))
    .filter(({ person }) => ids.includes(person.familyId))
    .sort((a, b) => a.person.joinedAt.getTime() - b.person.joinedAt.getTime());
}

export const openFamilies = (ctx: Ctx, emergency: Emergency) =>
  familiesOf(ctx, emergency, (family) => family.endedAt === null);

/** Somebody who shares two families with the person hears it once. */
export function onceEach(families: Alerted[]): Alerted[] {
  const told = new Set<string>();
  return families.map(({ person, receivers }) => ({
    person,
    receivers: receivers.filter(({ member }) => {
      const isFirst = !told.has(member.userId);
      told.add(member.userId);
      return isFirst;
    }),
  }));
}

export type Reaction = 'told' | 'reached' | 'seen' | 'coming';

/**
 * What the last alarm has done, by member id. An answer to an earlier one does not count: whoever saw it an hour ago
 * may be asleep now, and the phone in danger must not rely on them.
 */
export async function reactions(ctx: Ctx, { id, alertedAt }: SosRow): Promise<Map<string, Reaction>> {
  const rows = await ctx.db.select().from(sosResponses).where(eq(sosResponses.sosId, id));
  const isNew = (at: Date | null) => at !== null && at >= alertedAt;
  return new Map(
    rows.map(({ memberId, reachedAt, seenAt, comingAt }) => [
      memberId,
      isNew(comingAt) ? 'coming' : isNew(seenAt) ? 'seen' : isNew(reachedAt) ? 'reached' : 'told',
    ]),
  );
}

/** When each of them said "Geliyorum". It may have waited for the internet, and is not new then. */
async function pressedAt(ctx: Ctx, { id }: SosRow, memberIds: string[]): Promise<Record<string, Date>> {
  const { sosId, memberId, comingAt } = sosResponses;
  const rows = await ctx.db
    .select({ memberId, comingAt })
    .from(sosResponses)
    .where(and(eq(sosId, id), inArray(memberId, memberIds)));
  return Object.fromEntries(rows.flatMap((row) => (row.comingAt ? [[row.memberId, row.comingAt]] : [])));
}

/** By user id: what they did in any of the families they share with the person. */
function best(families: Alerted[], all: Map<string, Reaction>): Map<string, Reaction> {
  const people = new Map<string, Reaction>();
  for (const { member } of families.flatMap(({ receivers }) => receivers)) {
    const states = [people.get(member.userId), all.get(member.id)];
    const state = (['coming', 'seen', 'reached', 'told'] as const).find((one) => states.includes(one));
    if (state) people.set(member.userId, state);
  }
  return people;
}

/** Whether anybody's phone rang for the last alarm, or anybody has looked. */
const isKnown = (done: Map<string, Reaction>) => [...done.values()].some((state) => state !== 'told');

/**
 * Rings at everybody who may know of it. With `again` only at those who have not reacted to the last alarm; they are
 * told once more, and it does not fill their list of notifications.
 *
 * Whoever is close to a silent one hears nothing. But when it has reached nobody at all, `ifUnheard: 'message'` lets
 * their phone sound as with any message: an ordinary sound gives nobody away, and somebody looks.
 */
export async function alarm(
  ctx: Ctx,
  { sos }: Emergency,
  families: Alerted[],
  { again = false, ifUnheard }: { again?: boolean; ifUnheard?: 'message' } = {},
): Promise<void> {
  const now = ctx.clock.now();
  const sosId = sos.id;
  const point = pointOf(sos);
  const isSilent = sos.kind === 'silent';
  const done = best(families, await reactions(ctx, sos));
  const sound = ifUnheard && !isKnown(done) ? 'default' : 'none';
  const hasReacted = (userId: string) => ['seen', 'coming'].includes(done.get(userId) ?? '');

  const rows = families.flatMap(({ receivers }) =>
    receivers.map(({ member }) => ({ sosId, memberId: member.id })),
  );
  if (rows.length > 0) await ctx.db.insert(sosResponses).values(rows).onConflictDoNothing();

  for (const { person, receivers } of onceEach(families)) {
    const where = whereText(await whereIs(ctx, person.familyId, point));
    const phone = isSilent ? null : person.phone;
    const show: Button = { id: 'show', label: { key: 'sos.show' }, link: `/sos/${sosId}` };
    const coming: Button = {
      id: 'coming',
      label: { key: 'sos.coming' },
      action: 'sos.coming',
      payload: { sosId },
    };
    const call: Button[] = phone ? [{ id: 'call', label: { key: 'sos.call' }, call: phone }] : [];
    for (const quiet of [false, true]) {
      const to = receivers.filter((one) => one.quiet === quiet && !(again && hasReacted(one.member.userId)));
      if (to.length === 0) continue;
      await ctx.notify({
        type: 'sos.start',
        familyId: person.familyId,
        to: to.map(({ member }) => member.id),
        about: person.id,
        priority: 'critical',
        channel: 'sos',
        ...alarmText(sos, person, where, now),
        tag: tagOf(sosId),
        link: `/sos/${sosId}`,
        sound: quiet ? 'none' : 'urgent',
        buttons: isSilent ? [show] : [coming, ...call],
        ttl: LASTS,
        listed: !again,
        data: (receiver) => ({
          sosId,
          name: person.displayName,
          phone,
          kind: sos.kind,
          quiet,
          ...(quiet && { neutral: neutral(ctx, receiver, sound) }),
          point,
          place: where && ctx.t(receiver, where.key, where.params),
          startedAt: beganAt(sos),
          alertedAt: sos.alertedAt,
          comingToken: ctx.actions.token(receiver.id, 'sos.coming', { sosId }, LASTS),
          seenToken: ctx.actions.token(receiver.id, 'sos.seen', { sosId }, LASTS),
        }),
      });
    }
  }
}

/** True as long as a silent one has reached nobody: no phone rang, and nobody has looked. */
export const isUnheard = async (ctx: Ctx, { sos }: Emergency, families: Alerted[]): Promise<boolean> =>
  sos.kind === 'silent' && !isKnown(best(families, await reactions(ctx, sos)));

/**
 * Says to the phone in danger who knows by now: at once when the first phone rings, and on every change. The report that
 * comes after `REPORT_AFTER` in any case is `complete`: it also names those nobody could reach, who get an SMS.
 */
export async function report(ctx: Ctx, emergency: Emergency): Promise<void> {
  const { sos } = emergency;
  const now = ctx.clock.now();
  const running = await ctx.emergencies.running(sos.userId);
  if (running?.sosId !== sos.id || !running.deviceId) return;
  const families = await openFamilies(ctx, emergency);
  const states = best(families, await reactions(ctx, sos));
  const closeBy = onceEach(families).flatMap(({ receivers }) => receivers.filter(({ quiet }) => quiet));
  // Whoever joined the family since then was not told and is not among them; they find it in the app.
  const people = onceEach(families)
    .flatMap(({ receivers }) => receivers.map(({ member }) => member))
    .map((member) => ({ member, state: states.get(member.userId) }));
  const idsOf = (wanted: Reaction) =>
    people.filter(({ state }) => state === wanted).map(({ member }) => member.id);
  const coming = idsOf('coming');
  const complete = now >= plus(sos.alertedAt, REPORT_AFTER);
  if (!complete && people.every(({ state }) => state === 'told')) return;
  await ctx.link.send([sos.userId], {
    type: 'sos.reach',
    priority: 'high',
    onlyDevice: running.deviceId,
    replaceKey: `${tagOf(sos.id)}:reach`,
    expiresAt: plus(now, LASTS),
    data: {
      sosId: sos.id,
      reached: idsOf('reached'),
      seen: idsOf('seen'),
      coming,
      comingAt: await pressedAt(ctx, sos, coming),
      complete,
      // An SMS would do what their phone was kept from: ring and say the name next to the danger.
      quiet: closeBy.map(({ member }) => member.id),
      unreached: people
        .filter(({ state }) => complete && state === 'told')
        .map(({ member }) => ({ memberId: member.id, name: member.displayName, phone: member.phone })),
    },
  });
}

/** The screens of everybody who may know fetch it again. Those of the person in danger only if it is no secret. */
export function refresh(ctx: Ctx, { sos }: Emergency, families: Alerted[]): void {
  for (const { person, receivers } of families) {
    const others = receivers.map(({ member }) => member.id);
    ctx.ws.toMembers(sos.kind === 'silent' ? others : [...others, person.id], {
      type: 'sos.changed',
      familyId: person.familyId,
      data: { id: sos.id, memberId: person.id },
    });
  }
}

/** The person has moved. Only the newest position waits for a phone that is away. */
export async function tellPosition(ctx: Ctx, { sos }: Emergency, families: Alerted[]): Promise<void> {
  const point = pointOf(sos);
  for (const { person, receivers } of onceEach(families)) {
    const where = whereText(await whereIs(ctx, person.familyId, point));
    for (const { member } of receivers) {
      await ctx.link.send([member.userId], {
        type: 'sos.update',
        familyId: person.familyId,
        memberId: member.id,
        subjectId: person.id,
        priority: 'high',
        replaceKey: `${tagOf(sos.id)}:point`,
        expiresAt: plus(ctx.clock.now(), LASTS),
        data: { sosId: sos.id, point, place: where && ctx.t(member, where.key, where.params) },
      });
    }
  }
}

/** It is over in the families of `ended`. Whoever also belongs to one in which it goes on hears nothing yet. */
export async function tellEnd(
  ctx: Ctx,
  { sos }: Emergency,
  { ended, goesOn }: { ended: Alerted[]; goesOn: Alerted[] },
  ending: Ending,
): Promise<void> {
  const stillIn = goesOn.flatMap(({ receivers }) => receivers.map(({ member }) => member.userId));
  for (const { person, receivers } of onceEach(ended)) {
    const over = receivers.filter(({ member }) => !stillIn.includes(member.userId));
    for (const quiet of [false, true]) {
      const to = over.filter((one) => one.quiet === quiet && one.member.id !== ending.admin?.id);
      if (to.length === 0) continue;
      await ctx.notify({
        type: 'sos.end',
        familyId: person.familyId,
        to: to.map(({ member }) => member.id),
        about: person.id,
        priority: 'high',
        channel: 'sos',
        ...endText(sos, person, ending),
        // Takes the place of the alarm, also on a phone that has been away: that one must not ring any more.
        tag: tagOf(sos.id),
        link: `/sos/${sos.id}`,
        ...(quiet && { sound: 'none' as const }),
        ttl: '3d',
        data: (receiver) => ({
          sosId: sos.id,
          reason: ending.reason,
          endedBy: endedBy(person, ending),
          ...(quiet && { quiet, neutral: neutral(ctx, receiver) }),
        }),
      });
    }
  }
  if (ending.admin && !stillIn.includes(ending.admin.userId)) {
    await ctx.link.withdraw([ending.admin.id], tagOf(sos.id));
  }
}

/**
 * Tells the phone in danger that it is over. If somebody else said so, the person has to read it: they may still need
 * help. After a silent SOS nothing appears, because somebody else may be holding the phone.
 */
export async function tellPerson(
  ctx: Ctx,
  { sos }: Emergency,
  { ended, goesOn }: { ended: Alerted[]; goesOn: Alerted[] },
  ending: Ending,
): Promise<void> {
  const { reason, admin } = ending;
  const person = ended[0]?.person;
  if (!person) return;
  const data = { sosId: sos.id, reason, endedBy: endedBy(person, ending) };
  const about = {
    familyId: person.familyId,
    to: [person.id],
    priority: 'high' as const,
    channel: 'sos' as const,
  };
  if (goesOn.length > 0) {
    if (!admin) return;
    const [family] = await ctx.db
      .select({ name: familyTable.name })
      .from(familyTable)
      .where(eq(familyTable.id, person.familyId));
    // Another type, because `sos.end` would end it on the phone.
    await ctx.notify({
      ...about,
      type: 'sos.endedHere',
      title: { key: 'sos.ownEndedHereTitle', params: { family: family?.name ?? '' } },
      body: { key: 'sos.ownEndedHereBody', params: { by: admin.displayName } },
      tag: `${tagOf(sos.id)}:${person.familyId}`,
      data: { sosId: sos.id },
    });
  } else if (sos.kind !== 'silent' && (admin || reason === 'expired')) {
    await ctx.notify({
      ...about,
      type: 'sos.end',
      title: { key: 'sos.ownEndedTitle' },
      body: admin
        ? { key: 'sos.ownEndedBody', params: { by: admin.displayName } }
        : { key: 'sos.ownExpiredBody' },
      tag: tagOf(sos.id),
      link: '/home',
      data,
    });
  } else {
    const end = {
      type: 'sos.end',
      priority: 'high',
      replaceKey: `${tagOf(sos.id)}:reach`,
      expiresAt: plus(ctx.clock.now(), LASTS),
      data,
    } as const;
    if (sos.kind !== 'silent') return ctx.link.send([sos.userId], end);
    // No other device of theirs has heard of it, so none may hear that it is over.
    const silence = (await ctx.emergencies.silences(sos.userId)).find(({ sosId }) => sosId === sos.id);
    for (const onlyDevice of silence?.callers ?? [])
      await ctx.link.send([sos.userId], { ...end, onlyDevice });
  }
}
