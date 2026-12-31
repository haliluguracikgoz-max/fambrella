import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { envelopes } from '../../db/schema/index.ts';

/**
 * Who hears that a phone is empty or silent: the close contacts. When Fambrella is off on the phones of all of them
 * nobody would hear it, so then everybody else does.
 */
export async function closest(ctx: Ctx, person: Member): Promise<string[]> {
  const close = await ctx.access.alarmContacts(person);
  const people = close.some(({ offSince }) => !offSince)
    ? close
    : (await ctx.access.family(person.familyId)).filter(({ id }) => id !== person.id);
  return people.map(({ id }) => id);
}

/**
 * Whom something new about a person may reach while an SOS of theirs is running. Nobody who knows of it: the SOS is
 * the louder one, and whoever holds the phone could give the all-clear with an "İyiyim", which needs the phone's own
 * lock. Those who were left out of a silent one hear everything as always, because its absence would be a trace.
 *
 * What goes to the ones named here needs `evenFrozen: true`.
 */
export async function listeners(ctx: Ctx, person: Member, memberIds: string[]): Promise<string[]> {
  const sos = await ctx.emergencies.running(person.userId);
  if (!sos) return memberIds;
  if (sos.kind !== 'silent') return [];
  // Also in a family they were taken out of, where a timer of theirs may still run: nobody there knows of the SOS.
  const knowers = await ctx.emergencies.knowers(person.userId);
  return memberIds.filter((id) => !knowers?.has(id));
}

/** Whose main phone, among these people of one family, has not got the last message with this tag yet. */
export async function waitingFor(ctx: Ctx, people: Member[], tag: string): Promise<string[]> {
  const phones = await ctx.phones.main(people.map((member) => member.userId));
  const mainOnes = [...phones.values()].map(({ device }) => device.id);
  const rows = await ctx.db
    .select({ memberId: envelopes.memberId })
    .from(envelopes)
    .where(
      and(
        inArray(envelopes.deviceId, mainOnes),
        inArray(
          envelopes.memberId,
          people.map((member) => member.id),
        ),
        eq(envelopes.replaceKey, tag),
        isNull(envelopes.deliveredAt),
      ),
    );
  return rows.flatMap(({ memberId }) => memberId ?? []);
}
