import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { later } from '../../core/time.ts';
import { doses, type MedRow } from '../../db/schema/index.ts';
import { removeFeed } from './feedRemove.ts';
import { viewersOf } from './people.ts';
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

const missedTag = (person: Member, dueAt: Date) => `dose:${person.id}:${dueAt.getTime()}`;
/** One medicine opens its own page, several the page of the person. */
const linkTo = (person: Member, [first, ...others]: MedRow[]) =>
  first && others.length === 0 ? `/meds/${first.id}` : `/member/${person.id}`;

/** Once to the close contacts, half an hour after the time. */
export async function tellMissed(ctx: Ctx, person: Member, rows: MedDose[]): Promise<void> {
  const contacts = (await ctx.access.closeContacts(person)).map((contact) => contact.id);
  const cutOff = await ctx.emergencies.cutOff(person.userId);
  const phone = await ctx.link.reachable(person.userId);
  for (const group of byTime(rows)) {
    await tellMissedTo(ctx, person, {
      to: contacts.filter((id) => !cutOff.has(id)),
      rows: group.filter(({ dose }) => !dose.held),
      isReachable: phone.now,
    });
    await tellMissedTo(ctx, person, {
      to: contacts.filter((id) => cutOff.has(id)),
      rows: group,
      isReachable: false,
    });
  }
}

async function tellMissedTo(
  ctx: Ctx,
  person: Member,
  { to, rows, isReachable }: { to: string[]; rows: MedDose[]; isReachable: boolean },
): Promise<void> {
  // Those that they already believe to be missed are not told again.
  const fresh = rows.filter(({ dose }) => to.some((id) => !dose.missedToldTo.includes(id)));
  const [first] = fresh;
  if (!first) return;
  const meds = fresh.map(({ med }) => med);
  const { dueAt } = first.dose;
  await ctx.notify({
    type: 'dose.missed',
    familyId: person.familyId,
    to,
    about: person.id,
    evenFrozen: true,
    priority: 'high',
    channel: 'meds',
    title: { key: 'meds.missedTitle', params: { name: person.displayName, count: meds.length } },
    body: {
      key: isReachable ? 'meds.missedBody' : 'meds.missedOfflineBody',
      params: { med: namesOf(meds), time: { time: dueAt } },
    },
    tag: missedTag(person, dueAt),
    link: linkTo(person, meds),
    buttons: person.phone ? [{ id: 'call', label: { key: 'meds.call' }, call: person.phone }] : [],
    data: { memberId: person.id, doseIds: fresh.map(({ dose }) => dose.id) },
    pref: 'meds',
  });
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
  const { dueAt } = first.dose;
  const meds = rows.map(({ med }) => med);
  const takenAt = rows.map(({ dose }) => dose.at ?? dueAt).reduce(later);
  const wasOnTime = rows.every(({ dose }) => dose.state === 'taken');
  const contacts = (await ctx.access.closeContacts(person)).map((contact) => contact.id);
  await ctx.notify({
    type: 'dose.taken',
    familyId: person.familyId,
    // Only to those who believe that it was missed, and not to somebody who gave the answer themselves.
    to: contacts.filter((id) => rows.some(({ dose }) => dose.missedToldTo.includes(id) && dose.byId !== id)),
    about: person.id,
    evenFrozen: true,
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
    sound: 'soft',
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
  if (dose.state === 'missed') {
    const viewers = await viewersOf(ctx, person);
    const cutOff = dose.held && (await ctx.emergencies.cutOff(person.userId));
    const visibleTo = cutOff ? viewers.filter((id) => cutOff.has(id)) : viewers;
    await ctx.feed.add({ ...entry, type: 'dose.missed', visibleTo, once: once.missed });
  } else if (dose.state === 'taken' || dose.state === 'open')
    await removeFeed(ctx, person.familyId, once.missed);
  if (dose.state === 'late') {
    const visibleTo = await viewersOf(ctx, person);
    const actor = dose.byId ? { actorId: dose.byId } : {};
    await ctx.feed.add({ ...entry, ...actor, type: 'dose.late', visibleTo, once: once.late });
  } else await removeFeed(ctx, person.familyId, once.late);
}

/** To the person, and to the close contacts with the person's name. */
export async function tellLow(
  ctx: Ctx,
  person: Member,
  low: { med: MedRow; daysLeft: number }[],
): Promise<void> {
  const [first] = low;
  if (!first) return;
  const contacts = (await ctx.access.closeContacts(person)).map((contact) => contact.id);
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
    to: contacts,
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
  const isGone = what === 'removed' || what === 'stopped';
  const body: Text = { key: 'meds.plan', params: { med: med.name, times: med.times.join(', ') } };
  await ctx.notify({
    type: 'med.changed',
    familyId: person.familyId,
    to: [person.id],
    about: me.id,
    channel: 'meds',
    title: { key: `meds.${what}Title`, params: { name: me.displayName } },
    body: isGone ? med.name : body,
    tag: `med:${med.id}`,
    ...(what !== 'removed' && { link: `/meds/${med.id}` }),
    data: { memberId: person.id, medId: med.id },
  });
}
