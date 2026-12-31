import { AsyncLocalStorage } from 'node:async_hooks';
import type { Ctx } from './ctx.ts';

/** The device in somebody's hand: on it they look at something at this moment, or do something. */
export interface Asking {
  userId: string;
  deviceId: string;
}
/** Something a person does with their own hand, on this device and at this moment. */
export interface Act extends Asking {
  at: Date;
}

/** No device has this id. */
const NOWHERE = '00000000-0000-8000-8000-000000000000';

const asking = new AsyncLocalStorage<(Asking & { act?: Act & { told: Set<string> } }) | null>();

/** Null: the server does it by itself. */
export const askedBy = (): Asking | null => asking.getStore() ?? null;
export const askedOn = <T>(from: Asking, work: () => T): T => asking.run(from, work);
/**
 * As if this person looked on a device of theirs that knows no more than it did before: to find out what to tell all
 * the others than the one that has called for help in silence.
 */
export const askedElsewhere = <T>(userId: string, work: () => T): T =>
  askedOn({ userId, deviceId: NOWHERE }, work);
/** What begins in somebody's request and goes on without them, such as a job. */
export const byItself = <T>(work: () => T): T => asking.run(null, work);

/** The open screens of these members are told of a change, so it is one that they can see. */
export function noteTold(memberIds: string[]): void {
  const act = asking.getStore()?.act;
  for (const id of act ? memberIds : []) act?.told.add(id);
}

/** What is being done right now. Whoever is told of it meanwhile hears at once that the phone is there. */
export const actNow = (): Act | undefined => asking.getStore()?.act;

/**
 * During a silent SOS what a person does with their own hand stays visible to whoever is left out, and then those have
 * to see that the phone was there: see `Emergencies.acted`. The act itself never fails for it.
 */
export async function byHand<T>(ctx: Ctx, act: Act, work: () => Promise<T>): Promise<T> {
  const told = new Set<string>();
  const result = await asking.run({ ...act, act: { ...act, told } }, work);
  if (told.size > 0) {
    await ctx.emergencies.acted(act, told).catch((error: unknown) => {
      ctx.log.error({ err: error }, 'an act during a silent SOS was not noted');
    });
  }
  return result;
}
