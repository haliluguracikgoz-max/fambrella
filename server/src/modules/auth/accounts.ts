import { and, eq, isNull, ne } from 'drizzle-orm';
import { randomToken, sha256 } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import { issueAccessToken } from '../../core/identity.ts';
import { devices, sessions, users, type User } from '../../db/schema/index.ts';
import type { DeviceInfo } from './shapes.ts';
import { issueRefreshToken } from './tokens.ts';

/** The person with this address, made now if there was none. */
export async function personBehind(
  ctx: Ctx,
  email: string,
  device: Pick<DeviceInfo, 'lang' | 'timezone'>,
): Promise<{ user: User; isNew: boolean }> {
  const { lang, timezone } = device;
  const licenceId = await ctx.licence.begin(email);
  const createdAt = ctx.clock.now();
  const values = { email, licenceId, lang, timezone, gridSecret: randomToken(), createdAt };
  const [made] = await ctx.db
    .insert(users)
    .values(values)
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (made) return { user: made, isNew: true };
  const [user] = await ctx.db.select().from(users).where(eq(users.email, email));
  if (!user) throw new Error('A person vanished while signing in');
  return { user, isNew: false };
}

/** Signs a person in on a phone. Earlier sessions there end, also those of somebody else who used it before. */
export async function openSession(ctx: Ctx, user: User, info: DeviceInfo) {
  return ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    const deviceToken = randomToken();
    const { installId, kind, platform, model, osVersion, appVersion } = info;
    const ofOthers = await tx
      .select({ id: devices.id })
      .from(devices)
      .where(and(eq(devices.installId, installId), ne(devices.userId, user.id), isNull(devices.revokedAt)));
    await ctx.accounts.endDevices(
      ofOthers.map(({ id }) => id),
      { takenOver: true },
    );

    const before = await ctx.phones.all(user.id);
    const facts = {
      kind,
      platform,
      model,
      osVersion,
      appVersion,
      tokenHash: sha256(deviceToken),
      signedInAt: now,
    };
    const wasOut = !before.some((phone) => phone.device.installId === installId);
    const signIn = async () => {
      // Whichever device was chosen before, the one somebody signs in on is the one they carry.
      await tx.update(devices).set({ chosenAt: null }).where(eq(devices.userId, user.id));
      const [device] = await tx
        .insert(devices)
        .values({ userId: user.id, installId, createdAt: now, ...facts })
        .onConflictDoUpdate({
          target: [devices.userId, devices.installId],
          set: { ...facts, revokedAt: null },
        })
        .returning();
      if (!device) throw new Error('No device was stored');
      await ctx.phones.startAfresh(device.id);
      return device;
    };
    const { result: device } = await ctx.phones.reassign(user.id, signIn);

    const ended = await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.deviceId, device.id), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    ctx.ws.close(ended.map(({ id }) => id));
    const [session] = await tx
      .insert(sessions)
      .values({ userId: user.id, deviceId: device.id, createdAt: now, lastUsedAt: now })
      .returning();
    if (!session) throw new Error('No session was stored');
    return {
      ...(await issueAccessToken(ctx, session)),
      refreshToken: await issueRefreshToken(ctx, session.id, 1),
      deviceId: device.id,
      deviceToken,
      isMain: await ctx.phones.isMain(device),
      /** They were signed in somewhere else already, and here they were not. */
      isAnother: before.length > 0 && wasOut,
      /** They were not signed in here, and perhaps nowhere. */
      wasOut,
    };
  });
}
