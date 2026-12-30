import { AsyncLocalStorage } from 'node:async_hooks';
import type { Ctx } from './ctx.ts';

/** Something a person does with their own hand, on this device and at this moment. */
export interface Act {
  userId: string;
  deviceId: string;
  at: Date;
}

const running = new AsyncLocalStorage<Act & { told: Set<string> }>();

/** The open screens of these members are told of a change, so it is one that they can see. */
export function noteTold(memberIds: string[]): void {
  const act = running.getStore();
  for (const id of act ? memberIds : []) act?.told.add(id);
}

/** What is being done right now. Whoever is told of it meanwhile hears at once that the phone is there. */
export const actNow = (): Act | undefined => running.getStore();

/**
 * During a silent SOS what a person does with their own hand stays visible to whoever is left out, and then those have
 * to see that the phone was there: see `Emergencies.acted`. The act itself never fails for it.
 */
export async function byHand<T>(ctx: Ctx, act: Act, work: () => Promise<T>): Promise<T> {
  const told = new Set<string>();
  const result = await running.run({ ...act, told }, work);
  if (told.size > 0) {
    await ctx.emergencies.acted(act, told).catch((error: unknown) => {
      ctx.log.error({ err: error }, 'an act during a silent SOS was not noted');
    });
  }
  return result;
}
