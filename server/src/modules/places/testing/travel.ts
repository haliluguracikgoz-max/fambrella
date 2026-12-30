import type { Point } from '../../../core/shapes.ts';
import { plus } from '../../../core/time.ts';
import type { Kit, TestMember } from '../../../testing/kit.ts';
import { lasts, moved, record, type Leg, type Recorder } from './tracks.ts';

/** People on their ways, for stories about places and trips. */

export const HOME: Point = { lat: 40.9821, lng: 29.0258 };
export const SCHOOL: Point = moved(HOME, 1800, 0);

export const walk = (east: number, north: number): Leg => ({
  to: [east, north],
  speed: 1.35,
  motion: 'walking',
});
export const drive = (east: number, north: number, speed = 9): Leg => ({
  to: [east, north],
  speed,
  motion: 'vehicle',
});
export const lie = (wait: number): Leg => ({ wait, motion: 'still' });
/** By bus from home to the school gate, and in. */
export const toSchool: Leg[] = [walk(60, 0), drive(1760, 0), walk(1800, 0)];

/**
 * The person moves, and their phone reports as it goes. Track positions are metres from home. The clock of the phone
 * is `aheadMs` ahead of ours.
 */
export async function travel(
  kit: Kit,
  who: TestMember,
  legs: Leg[],
  { aheadMs = 0, ...more }: Partial<Recorder> & { aheadMs?: number } = {},
): Promise<void> {
  const start = kit.clock.now();
  for (const fix of record(legs, { start: HOME, at: start, ...more })) {
    await kit.clock.to(fix.at);
    const at = new Date(fix.at.getTime() + aheadMs);
    await who.phone.post('/locations', { points: [{ ...fix, at }], battery: null });
  }
  await kit.clock.to(plus(start, `${lasts(legs)}s`));
}

export async function leave(kit: Kit, who: TestMember): Promise<void> {
  await kit.ctx.accounts.leave(await who.me(), { removed: false });
  await kit.settle();
}
