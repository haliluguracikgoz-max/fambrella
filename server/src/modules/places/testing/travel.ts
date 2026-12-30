import { eq } from 'drizzle-orm';
import type { Point } from '../../../core/shapes.ts';
import { plus } from '../../../core/time.ts';
import { members } from '../../../db/schema/index.ts';
import type { Kit, TestMember } from '../../../testing/kit.ts';
import { moved } from '../geo.ts';
import { lasts, record, type Leg, type Recorder } from './tracks.ts';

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

/** The person moves, and their phone reports as it goes. Track positions are metres from home. */
export async function travel(
  kit: Kit,
  who: TestMember,
  legs: Leg[],
  more: Partial<Recorder> = {},
): Promise<void> {
  const start = kit.clock.now();
  for (const fix of record(legs, { start: HOME, at: start, ...more })) {
    await kit.clock.to(fix.at);
    await who.phone.post('/locations', { points: [fix], battery: null });
  }
  await kit.clock.to(plus(start, `${lasts(legs)}s`));
}

/** What the family slice does when somebody leaves or is removed. */
export async function leave(kit: Kit, { id, familyId, userId }: TestMember): Promise<void> {
  await kit.ctx.db.transaction(async (tx) => {
    await tx.update(members).set({ status: 'left' }).where(eq(members.id, id));
    await kit.ctx.bus.emit('member.left', { familyId, memberId: id, userId });
  });
  await kit.settle();
}
