import { and, eq, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { members } from '../../db/schema/index.ts';

/** Who may see the medicines of a person: they themselves, admins, caregivers and their close contacts. */
export async function maySee(ctx: Ctx, me: Member, person: Member): Promise<boolean> {
  if (ctx.access.can(me, 'meds.edit', person)) return true;
  return (await ctx.access.closeContacts(person)).some((contact) => contact.id === me.id);
}

export async function viewersOf(ctx: Ctx, person: Member): Promise<string[]> {
  const close = new Set((await ctx.access.closeContacts(person)).map((contact) => contact.id));
  return (await ctx.access.family(person.familyId))
    .filter((member) => close.has(member.id) || ctx.access.can(member, 'meds.edit', person))
    .map((member) => member.id);
}

/** Who hears of a missed dose or of an empty box: only people whose app is on, because nobody else would read it. */
export interface Hearers {
  ids: string[];
  /** False when nobody is left who may see the medicines. They may hear that something is wrong, but not what. */
  mayKnow: boolean;
}

/** The close contacts, otherwise whoever may look after the medicines, otherwise the rest of the family. */
export async function whoHears(ctx: Ctx, person: Member): Promise<Hearers> {
  const isThere = ({ id, offSince }: Member) => id !== person.id && !offSince;
  const others = (await ctx.access.family(person.familyId)).filter(isThere);
  const close = (await ctx.access.closeContacts(person)).filter(isThere);
  const caring = others.filter((member) => ctx.access.can(member, 'meds.edit', person));
  const knowing = close.length > 0 ? close : caring;
  const hearers = knowing.length > 0 ? knowing : others;
  return { ids: hearers.map(({ id }) => id), mayKnow: hearers === knowing };
}

/** Everybody whose medicines this member may see. */
export async function peopleFor(ctx: Ctx, me: Member): Promise<Member[]> {
  const people: Member[] = [];
  for (const person of await ctx.access.family(me.familyId)) {
    if (await maySee(ctx, me, person)) people.push(person);
  }
  return people;
}

/** Null for somebody who has left. */
export async function activeMember(ctx: Ctx, memberId: string): Promise<Member | null> {
  const [row] = await ctx.db
    .select({ familyId: members.familyId })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.status, 'active')));
  return row ? ctx.access.member(row, memberId) : null;
}

/**
 * One after the other for one person: an answer, a change of the plan and the clock must not cross. What happens inside
 * happens together or not at all.
 */
export const alone = <T>(ctx: Ctx, memberId: string, work: () => Promise<T>): Promise<T> =>
  ctx.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`meds:${memberId}`}, 0))`);
    return work();
  });
