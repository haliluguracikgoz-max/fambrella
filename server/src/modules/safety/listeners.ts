import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';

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
  const leftOut = await ctx.emergencies.cutOff(person.userId);
  return memberIds.filter((id) => leftOut.has(id));
}
