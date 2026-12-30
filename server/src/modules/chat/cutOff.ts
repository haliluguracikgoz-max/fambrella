import type { Ctx } from '../../core/ctx.ts';

/** `ctx.emergencies` comes with the next commit of core. Without it nobody is in a silent SOS. */
interface Emergencies {
  cutOff(userId: string): Promise<Set<string>>;
}

/**
 * The members, in all families of this person, who were left out of their silent SOS. For them the phone of the person
 * has lost its connection: no message arrives there or is read, and nobody types.
 */
export async function cutOff(ctx: Ctx, userId: string | null): Promise<ReadonlySet<string>> {
  const { emergencies } = ctx as Ctx & { emergencies?: Emergencies };
  return userId && emergencies ? emergencies.cutOff(userId) : new Set();
}
