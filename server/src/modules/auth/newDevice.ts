import { and, eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { devices } from '../../db/schema/index.ts';
import type { DeviceInfo } from './shapes.ts';

/** Nobody signs in unnoticed: every device that was signed in already is told, and one tap ends it. */
export async function tellOtherDevices(
  ctx: Ctx,
  userId: string,
  {
    deviceId,
    kind,
    model,
    isMain,
  }: Pick<DeviceInfo, 'kind' | 'model'> & { deviceId: string; isMain: boolean },
): Promise<void> {
  const now = ctx.clock.now();
  await ctx.tellPerson(userId, {
    type: 'device.added',
    priority: 'high',
    channel: 'safety',
    title: { key: 'auth.newDeviceTitle' },
    body: {
      key: 'auth.newDevice',
      params: { model, kind, time: { dateTime: now }, main: isMain ? 'yes' : 'no' },
    },
    tag: `device:${deviceId}`,
    link: '/devices',
    // Also for a phone that was switched off, perhaps for this very reason.
    ttl: '30d',
    buttons: [
      {
        id: 'signOut',
        label: { key: 'auth.signItOut' },
        action: 'device.signOut',
        payload: { deviceId, signedInAt: now.toISOString() },
      },
    ],
    data: { deviceId },
    exceptDevice: deviceId,
  });
}

export function handleSignOut(ctx: Ctx): void {
  ctx.actions.handleForPerson('device.signOut', async ({ userId, payload, at }) => {
    const { deviceId, signedInAt } = payload;
    const [device] = await ctx.db
      .select()
      .from(devices)
      .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)));
    // A press that comes late must not end a sign-in the person has made since then. Only in that case does the time
    // of the press matter, because the clock of a phone can be wrong.
    const isLater = device && device.signedInAt > new Date(signedInAt);
    if (!device || (isLater && device.signedInAt > at)) {
      throw new AppError('gone', { text: { key: 'common.buttonExpired' } });
    }
    await ctx.accounts.endDevices([deviceId]);
    return { message: { key: 'auth.signedItOut' } };
  });
}
