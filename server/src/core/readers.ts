import { namedId } from './crypto.ts';

/**
 * `visibleTo` lists members, and a member reads on all their devices. During a silent SOS that leaves somebody out this
 * is not enough: the tablet at home may be in the hands of the danger, so it shows no more than those left out see, and
 * the phone that called shows everything. Then the list names not the member but a part of their devices, and what was
 * written like this stays like this when it is over: a gap that closes later would be a trace.
 *
 * Which ones to write is said by `ctx.emergencies.readers`, which ones to look for by `ctx.emergencies.eyes`.
 */

/** Any UUID, but never change it: these ids are stored. */
const NAMES = 'c1f3a6de-52b7-4d0e-8f49-7a0f6be2d915';

/** Version 8 of a UUID is for one's own use, so none of them is ever the id of a member. */
const part = (name: string) => `${namedId(NAMES, name).slice(0, 14)}8${namedId(NAMES, name).slice(15)}`;
export const isPart = (id: string) => id.charAt(14) === '8';

/** A member on this device alone. */
export const onlyOn = (memberId: string, deviceId: string) => part(`${memberId} on ${deviceId}`);
/** A member on all their devices but this one. */
export const allBut = (memberId: string, deviceId: string) => part(`${memberId} not on ${deviceId}`);

/** Who still reads the old when `gone` read something newer, and who does not any more. */
export function without(
  readers: string[],
  gone: string[],
  /** The one it is about, with all the devices they ever had. */
  subject: { memberId: string; deviceIds: string[] } | null,
): { left: string[]; lost: string[] } {
  const left: string[] = [];
  const lost: string[] = [];
  const { memberId, deviceIds } = subject ?? { memberId: '', deviceIds: [] };
  const partsOf = (id: string) => [onlyOn(memberId, id), allBut(memberId, id)] as const;
  const isWhole = gone.includes(memberId);
  const split = deviceIds.map(partsOf).find((parts) => parts.some((one) => gone.includes(one)));
  for (const reader of readers) {
    const isTheirs = isWhole && isPart(reader) && deviceIds.some((id) => partsOf(id).includes(reader));
    if (gone.includes(reader) || isTheirs) lost.push(reader);
    else if (reader === memberId && split) {
      const [here, elsewhere] = split;
      left.push(...[here, elsewhere].filter((one) => !gone.includes(one)));
      lost.push(...[here, elsewhere].filter((one) => gone.includes(one)));
    } else left.push(reader);
  }
  return { left, lost };
}
