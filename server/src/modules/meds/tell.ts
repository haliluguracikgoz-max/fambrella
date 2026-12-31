import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { allBut } from '../../core/readers.ts';
import { later } from '../../core/time.ts';
import { doses, type MedRow } from '../../db/schema/index.ts';
import { viewersOf, whoHears } from './people.ts';
import { byTime, type MedDose } from './rows.ts';

/**
 * What people are told about medicines. Never more than one message for one time of the day.
 *
 * All of it is `evenFrozen`: it comes from the clock or from somebody else, and would come as well if the phone of the
 * person had lost its connection. During a silent SOS it looks just like that to whoever was left out, and they would
 * notice if it stayed away. What the phone of the person says meanwhile is held back, see `doses.ts`.
 */

/** "Antibiyotik", "Antibiyotik ve Magnezyum", "Antibiyotik, Magnezyum ve 2 ilaç daha" */
export function namesOf(meds: { name: string }[]): Words {
  const [first = '', second = '', third] = meds.map((med) => med.name);
  switch (meds.length) {
    case 1:
      return first;
    case 2:
      return { key: 'meds.two', params: { first, second } };
    case 3:
      return { key: 'meds.three', params: { first, second, third: third ?? '' } };
    default:
      return { key: 'meds.many', params: { first, second, count: meds.length - 2 } };
  }
}

/**
 * For people who may not see the medicines. That somebody takes some is health data, so nothing in here gives it away:
 * no word, no type, no channel, no time of a dose, and the tap leads to the person.
 */
const silent = (person: Member) => ({
  type: 'member.silent' as const,
  channel: 'safety' as const,
  tag: `silent:${person.id}`,
  link: `/member/${person.id}`,
  data: { memberId: person.id },
});

const missedTag = (person: Member, dueAt: Date) => `dose:${person.id}:${dueAt.getTime()}`;
/** One medicine opens its own page, several the page of the person. */
const linkTo = (person: Member, [first, ...others]: MedRow[]) =>
  first && others.length === 0 ? `/meds/${first.id}` : `/member/${person.id}`;

/** Half an hour after the time, once to the close contacts or to whoever hears it in their place. */
export async function tellMissed(ctx: Ctx, person: Member, rows: MedDose[]): Promise<void> {
  const { ids, mayKnow } = await whoHears(ctx, person);
  const cutOff = await ctx.emergencies.cutOff(person.userId);
  // Whoever knows of a silent SOS must not call now: a phone that rings can give the person away.
  const mayCall = (await ctx.emergencies.knowers(person.userId)) === null;
  const phone = await ctx.link.reachable(person.userId);
  for (const group of byTime(rows)) {
    await tellMissedTo(ctx, person, {
      to: ids.filter((id) => !cutOff.has(id)),
      rows: group.filter(({ dose }) => !dose.held),
      isReachable: phone.now,
      mayKnow,
      mayCall,
    });
    await tellMissedTo(ctx, person, {
      to: ids.filter((id) => cutOff.has(id)),
      rows: group,
      isReachable: false,
      mayKnow,
      mayCall: true,
    });
  }
}

async function tellMissedTo(
  ctx: Ctx,
  person: Member,
  {
    to,
    rows,
    isReachable,
    mayKnow,
    mayCall,
  }: { to: string[]; rows: MedDose[]; isReachable: boolean; mayKnow: boolean; mayCall: boolean },
): Promise<void> {
  // Those that they already believe to be missed are not told again.
  const fresh = rows.filter(({ dose }) => to.some((id) => !dose.missedToldTo.includes(id)));
  const [first] = fresh;
  // Without the medicine all it says is "please call".
  if (!first || (!mayKnow && !mayCall)) return;
  const phone = mayCall ? person.phone : null;
  const message = {
    familyId: person.familyId,
    to,
    about: person.id,
    evenFrozen: true,
    priority: 'high' as const,
    buttons: phone ? [{ id: 'call', label: { key: 'meds.call' as const }, call: phone }] : [],
  };
  if (mayKnow) {
    const meds = fresh.map(({ med }) => med);
    const { dueAt } = first.dose;
    await ctx.notify({
      ...message,
      type: 'dose.missed',
      channel: 'meds',
      title: { key: 'meds.missedTitle', params: { name: person.displayName, count: meds.length } },
      body: {
        key: isReachable ? 'meds.missedBody' : 'meds.missedOfflineBody',
        params: { med: namesOf(meds), time: { time: dueAt } },
      },
      tag: missedTag(person, dueAt),
      link: linkTo(person, meds),
      data: { memberId: person.id, doseIds: fresh.map(({ dose }) => dose.id) },
      pref: 'meds',
    });
  } else {
    await ctx.notify({
      ...message,
      ...silent(person),
      title: {
        key: isReachable ? 'checkins.silent' : 'checkins.unreachable',
        params: { name: person.displayName },
      },
      body: { key: isReachable ? 'meds.silentBody' : 'meds.silentOfflineBody' },
    });
  }
  for (const { dose } of fresh) {
    // Also here, because the next group of contacts adds itself to the same dose.
    dose.missedToldTo = [...new Set([...dose.missedToldTo, ...to])];
    await ctx.db.update(doses).set({ missedToldTo: dose.missedToldTo }).where(eq(doses.id, dose.id));
  }
}

/** One more line: it was taken after all, or even on time and only the phone could not say so. */
export async function tellTaken(ctx: Ctx, person: Member, rows: MedDose[]): Promise<void> {
  const [first] = rows;
  if (!first) return;
  // Only those who believe that it was missed, and not somebody who gave the answer themselves.
  const told = (await ctx.access.family(person.familyId))
    .map(({ id }) => id)
    .filter((id) => rows.some(({ dose }) => dose.missedToldTo.includes(id) && dose.byId !== id));
  const viewers = await viewersOf(ctx, person);
  const message = { familyId: person.familyId, about: person.id, evenFrozen: true, sound: 'soft' as const };
  await ctx.notify({
    ...message,
    ...silent(person),
    to: told.filter((id) => !viewers.includes(id)),
    title: { key: 'meds.silentOverTitle', params: { name: person.displayName } },
    body: { key: 'meds.silentOverBody' },
  });
  const { dueAt } = first.dose;
  const meds = rows.map(({ med }) => med);
  const takenAt = rows.map(({ dose }) => dose.at ?? dueAt).reduce(later);
  const wasOnTime = rows.every(({ dose }) => dose.state === 'taken');
  await ctx.notify({
    ...message,
    type: 'dose.taken',
    to: told.filter((id) => viewers.includes(id)),
    channel: 'meds',
    title: {
      key: wasOnTime ? 'meds.onTimeTitle' : 'meds.lateTitle',
      params: { name: person.displayName, count: meds.length },
    },
    body: {
      key: wasOnTime ? 'meds.onTimeBody' : 'meds.lateBody',
      params: { med: namesOf(meds), time: { time: takenAt } },
    },
    tag: missedTag(person, dueAt),
    link: linkTo(person, meds),
    data: { memberId: person.id, doseIds: rows.map(({ dose }) => dose.id) },
    pref: 'meds',
  });
}

/** Keeps "Akış" true, also when an answer arrives late or is taken back. */
export async function writeFeed(ctx: Ctx, person: Member, { dose, med }: MedDose): Promise<void> {
  const entry = {
    familyId: person.familyId,
    subjectId: person.id,
    evenFrozen: true,
    data: { doseId: dose.id, medId: med.id, name: med.name, dueAt: dose.dueAt.toISOString() },
  };
  const once = { missed: `dose.missed:${dose.id}`, late: `dose.late:${dose.id}` };
  const remove = (key: string) => ctx.feed.remove(person.familyId, key, { evenFrozen: true });
  if (dose.state === 'missed') {
    const viewers = await viewersOf(ctx, person);
    const cutOff = dose.held && (await ctx.emergencies.cutOff(person.userId));
    const caller = await ctx.emergencies.caller(person.userId);
    // Their own answer waits on the phone that called, so all their others know no more than whoever is left out.
    const elsewhere = caller?.isSilent ? [allBut(person.id, caller.deviceId)] : [];
    const visibleTo = cutOff ? [...viewers.filter((id) => cutOff.has(id)), ...elsewhere] : viewers;
    await ctx.feed.add({ ...entry, type: 'dose.missed', visibleTo, once: once.missed });
  } else if (dose.state === 'taken' || dose.state === 'open') await remove(once.missed);
  if (dose.state === 'late') {
    const visibleTo = await viewersOf(ctx, person);
    const actor = dose.byId ? { actorId: dose.byId } : {};
    await ctx.feed.add({ ...entry, ...actor, type: 'dose.late', visibleTo, once: once.late });
  } else await remove(once.late);
}

/** To the person, and with the person's name to the close contacts or to whoever looks after the medicines then. */
export async function tellLow(
  ctx: Ctx,
  person: Member,
  low: { med: MedRow; daysLeft: number }[],
): Promise<void> {
  const [first] = low;
  if (!first) return;
  const { ids, mayKnow } = await whoHears(ctx, person);
  const viewers = await viewersOf(ctx, person);
  const meds = low.map(({ med }) => med);
  const params = { count: low.length, days: Math.min(...low.map(({ daysLeft }) => daysLeft)) };
  const message = {
    type: 'med.low' as const,
    familyId: person.familyId,
    channel: 'meds' as const,
    tag: `stock:${person.id}`,
    link: linkTo(person, meds),
    data: { memberId: person.id, medIds: meds.map((med) => med.id) },
    pref: 'meds' as const,
    about: person.id,
    evenFrozen: true,
  };
  const med = namesOf(meds);
  await ctx.notify({
    ...message,
    to: [person.id],
    title: { key: 'meds.lowTitle', params: { med } },
    body: { key: 'meds.lowBody', params },
  });
  await ctx.notify({
    ...message,
    to: mayKnow ? ids : [],
    title: { key: 'meds.lowTitleOther', params: { name: person.displayName, med } },
    body: { key: 'meds.lowBodyOther', params },
  });
  for (const { med, daysLeft } of low) {
    await ctx.feed.add({
      type: 'med.low',
      familyId: person.familyId,
      subjectId: person.id,
      data: { medId: med.id, name: med.name, daysLeft },
      visibleTo: viewers,
      evenFrozen: true,
    });
  }
}

export type Edit = 'added' | 'changed' | 'stopped' | 'resumed' | 'removed';

/** What somebody else changes is told to the person, with the name of who did it. */
export async function tellEdited(
  ctx: Ctx,
  me: Member,
  person: Member,
  med: MedRow,
  what: Edit,
): Promise<void> {
  const plan: Text = { key: 'meds.plan', params: { med: med.name, times: { row: med.times } } };
  const ended: Text = { key: 'meds.stoppedBody', params: { med: med.name } };
  await ctx.notify({
    type: 'med.changed',
    familyId: person.familyId,
    to: [person.id],
    about: me.id,
    channel: 'meds',
    title: { key: `meds.${what}Title`, params: { name: me.displayName } },
    body: what === 'removed' ? med.name : what === 'stopped' ? ended : plan,
    tag: `med:${med.id}`,
    ...(what !== 'removed' && { link: `/meds/${med.id}` }),
    data: { memberId: person.id, medId: med.id },
  });
}
