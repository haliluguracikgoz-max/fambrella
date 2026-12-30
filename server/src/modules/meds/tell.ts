import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { later } from '../../core/time.ts';
import type { MedRow } from '../../db/schema/index.ts';
import { removeFeed } from './feedRemove.ts';
import { viewersOf } from './people.ts';
import { byTime, type MedDose } from './rows.ts';

/** What people are told about medicines. Never more than one message for one time of the day. */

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

/** Once to the close contacts, half an hour after the time. Returns the doses they have heard of now. */
export async function tellMissed(ctx: Ctx, person: Member, rows: MedDose[]): Promise<string[]> {
  const contacts = (await ctx.access.closeContacts(person)).map((contact) => contact.id);
  if (contacts.length === 0) return [];
  const phone = await ctx.link.reachable(person.userId);
  // Those that they already believe to be missed are not told again.
  const fresh = rows.filter(({ dose }) => !dose.missedToldAt);
  for (const group of byTime(fresh)) {
    const [first] = group;
    if (!first) continue;
    const meds = group.map(({ med }) => med);
    const { dueAt } = first.dose;
    await ctx.notify({
      type: 'dose.missed',
      familyId: person.familyId,
      to: contacts,
      about: person.id,
      priority: 'high',
      channel: 'meds',
      title: { key: 'meds.missedTitle', params: { name: person.displayName, count: meds.length } },
      body: {
        key: phone.now ? 'meds.missedBody' : 'meds.missedOfflineBody',
        params: { med: namesOf(meds), time: { time: dueAt } },
      },
      tag: missedTag(person, dueAt),
      link: linkTo(person, meds),
      buttons: person.phone ? [{ id: 'call', label: { key: 'meds.call' }, call: person.phone }] : [],
      data: { memberId: person.id, doseIds: group.map(({ dose }) => dose.id) },
      pref: 'meds',
    });
  }
  return fresh.map(({ dose }) => dose.id);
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
    // Not to somebody who gave the answer themselves.
    to: contacts.filter((id) => rows.some(({ dose }) => dose.byId !== id)),
    about: person.id,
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
    data: { doseId: dose.id, medId: med.id, name: med.name, dueAt: dose.dueAt.toISOString() },
  };
  const once = { missed: `dose.missed:${dose.id}`, late: `dose.late:${dose.id}` };
  if (dose.state === 'missed') {
    const visibleTo = await viewersOf(ctx, person);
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
