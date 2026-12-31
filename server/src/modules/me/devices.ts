import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { lastWordIn } from '../../core/emergencies.ts';
import { AppError } from '../../core/errors.ts';
import type { SignedIn } from '../../core/identity.ts';
import { Id, Time } from '../../core/shapes.ts';
import { DEVICE_KINDS, devices, PLATFORMS } from '../../db/schema/index.ts';

/** `Device` in `docs/api/core.md`. */
export const DeviceView = z.object({
  id: Id,
  kind: z.enum(DEVICE_KINDS),
  platform: z.enum(PLATFORMS),
  model: z.string(),
  appVersion: z.string(),
  signedInAt: Time,
  lastSeenAt: Time.nullable(),
  /** The one that asks. */
  current: z.boolean(),
  main: z.boolean(),
});
export type DeviceView = z.output<typeof DeviceView>;

/** What the person is signed in on, the main device first. */
export async function devicesOf(ctx: Ctx, me: SignedIn): Promise<DeviceView[]> {
  const phones = await ctx.phones.all(me.id);
  const hidden = await ctx.emergencies.hiddenHere(me.id);
  return phones.map(({ device, state }, index) => ({
    ...device,
    lastSeenAt: lastWordIn(hidden, device.id, state?.lastSeenAt ?? null),
    current: device.id === me.deviceId,
    main: index === 0,
  }));
}

/**
 * Position, battery and signs of life of the person come from this one, until the next sign-in. Their other devices are
 * told, because somebody else may be holding the one on which it was chosen.
 */
export async function makeMain(ctx: Ctx, me: SignedIn, id: string): Promise<DeviceView> {
  await ctx.db.transaction(async (tx) => {
    if (!(await ctx.phones.all(me.id)).some(({ device }) => device.id === id))
      throw new AppError('not_found');
    const { main } = await ctx.phones.reassign(me.id, async () => {
      await tx.update(devices).set({ chosenAt: null }).where(eq(devices.userId, me.id));
      await tx.update(devices).set({ chosenAt: ctx.clock.now() }).where(eq(devices.id, id));
    });
    if (!main) return;
    const { model, kind } = main;
    await ctx.tellPerson(me.id, {
      type: 'device.main',
      priority: 'high',
      channel: 'safety',
      title: { key: 'me.mainTitle' },
      body: { key: 'me.main', params: { model, kind } },
      tag: 'device.main',
      link: '/devices',
      ttl: '30d',
      data: { deviceId: id },
      exceptDevice: me.deviceId,
    });
  });
  const chosen = (await devicesOf(ctx, me)).find((device) => device.id === id);
  if (!chosen) throw new AppError('not_found');
  return chosen;
}

/** Signs them out everywhere but on the device in the hand. */
export async function endOthers(ctx: Ctx, me: SignedIn): Promise<void> {
  const ids = (await ctx.phones.all(me.id)).map(({ device }) => device.id);
  await ctx.accounts.endDevices(ids.filter((id) => id !== me.deviceId));
}

/** Signs one of them out. Once more does no harm: only the answer to the first call was lost. */
export async function endDevice(ctx: Ctx, me: SignedIn, id: string): Promise<void> {
  const [device] = await ctx.db
    .select({ id: devices.id })
    .from(devices)
    .where(and(eq(devices.id, id), eq(devices.userId, me.id)));
  if (!device) throw new AppError('not_found');
  await ctx.accounts.endDevices([id]);
}
