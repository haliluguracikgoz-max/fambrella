import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Role, ShareMode } from '../db/schema/index.ts';
import { members } from '../db/schema/index.ts';
import { join } from '../modules/families/membership.ts';
import { createClient } from './client.ts';
import type { Kit, TestMember } from './kit.ts';

/** Somebody who joins a family that has been there for a while. With `kit.family` everybody is there from the start. */
export async function joinLater(
  kit: Kit,
  host: TestMember,
  name: string,
  role: Role,
  mode: ShareMode = 'precise',
): Promise<TestMember> {
  const { ctx } = kit;
  const { familyId } = host;
  const user = await kit.user(name);
  const seat = { familyId, userId: user.id, displayName: name, role };
  const { id } = await join(ctx, { ...seat, mode });
  await kit.settle();
  const me = () => ctx.access.membership(user.id, familyId);
  const settle = () => kit.settle();
  return {
    ...createClient(() => kit.app, `/v1/families/${familyId}`, user.bearer, settle),
    id,
    familyId,
    userId: user.id,
    name,
    email: user.email,
    user,
    phone: user.phone,
    screen: user.screen,
    me,
    async share(others, change) {
      const ids = others.map((other) => other.id);
      await ctx.shares.change(await me(), await ctx.access.members({ familyId }, ids), change);
      await settle();
    },
  };
}

/** Somebody leaves, as far as other modules notice it. */
export async function leave(kit: Kit, { id: memberId, familyId, userId }: TestMember): Promise<void> {
  const leftAt = kit.clock.now();
  await kit.ctx.db.update(members).set({ status: 'left', leftAt }).where(eq(members.id, memberId));
  await kit.ctx.bus.emit('member.left', { familyId, memberId, userId });
  await kit.settle();
}

/** The phone of `who` calls for help without a sound, and only `helpers` learn of it. Returns how it ends. */
export async function silentSos(
  kit: Kit,
  who: TestMember,
  helpers: TestMember[],
): Promise<() => Promise<void>> {
  const { emergencies } = kit.ctx;
  await emergencies.choose(await who.me(), { to: helpers.map((one) => one.id), contacts: 'all' });
  const { sosId } = await emergencies.start({
    sosId: randomUUID(),
    userId: who.userId,
    deviceId: who.phone.deviceId,
    kind: 'silent',
    at: kit.clock.now(),
    point: null,
  });
  await kit.settle();
  return async () => {
    await emergencies.end(sosId);
    await kit.settle();
  };
}
