import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { randomToken, sha256 } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import { LANGS } from '../../core/i18n.ts';
import { issueAccessToken } from '../../core/identity.ts';
import { Id, line, Timezone } from '../../core/shapes.ts';
import {
  DEVICE_KINDS,
  devices,
  PLATFORMS,
  refreshTokens,
  sessions,
  users,
  type User,
} from '../../db/schema/index.ts';

export const DeviceInfo = z.object({
  installId: Id,
  kind: z.enum(DEVICE_KINDS),
  platform: z.enum(PLATFORMS),
  model: line(100),
  osVersion: line(50),
  appVersion: line(50),
  lang: z.enum(LANGS),
  timezone: Timezone,
});
export type DeviceInfo = z.output<typeof DeviceInfo>;

/** The person with this address, made now if there was none. */
export async function personBehind(
  ctx: Ctx,
  email: string,
  device: Pick<DeviceInfo, 'lang' | 'timezone'>,
): Promise<{ user: User; isNew: boolean }> {
  const { lang, timezone } = device;
  const values = { email, lang, timezone, gridSecret: randomToken(), createdAt: ctx.clock.now() };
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
    const others = await tx
      .select({ id: devices.id })
      .from(devices)
      .where(and(eq(devices.installId, installId), ne(devices.userId, user.id), isNull(devices.revokedAt)));
    await revokeDevices(
      ctx,
      others.map((device) => device.id),
    );

    const facts = {
      kind,
      platform,
      model,
      osVersion,
      appVersion,
      tokenHash: sha256(deviceToken),
      signedInAt: now,
    };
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
    await endSessions(ctx, [device.id]);
    const [session] = await tx
      .insert(sessions)
      .values({ userId: user.id, deviceId: device.id, createdAt: now, lastUsedAt: now })
      .returning();
    if (!session) throw new Error('No session was stored');
    const refreshToken = await issueRefreshToken(ctx, session.id);
    return {
      ...(await issueAccessToken(ctx, session)),
      refreshToken: refreshToken.token,
      deviceId: device.id,
      deviceToken,
    };
  });
}

export async function issueRefreshToken(ctx: Ctx, sessionId: string): Promise<{ id: string; token: string }> {
  const now = ctx.clock.now();
  const token = randomToken();
  const values = { sessionId, tokenHash: sha256(token), createdAt: now };
  const [row] = await ctx.db.insert(refreshTokens).values(values).returning({ id: refreshTokens.id });
  if (!row) throw new Error('No refresh token was stored');
  return { id: row.id, token };
}

/** Signs these phones out, screens and background alike. */
export async function revokeDevices(ctx: Ctx, deviceIds: string[]): Promise<void> {
  if (deviceIds.length === 0) return;
  await ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    const these = inArray(devices.id, deviceIds);
    const owners = await tx.selectDistinct({ userId: devices.userId }).from(devices).where(these);
    for (const { userId } of owners) {
      await ctx.phones.reassign(userId, () =>
        tx
          .update(devices)
          .set({ revokedAt: now, chosenAt: null })
          .where(and(these, eq(devices.userId, userId))),
      );
    }
    await endSessions(ctx, deviceIds);
    await ctx.link.revoke(deviceIds);
  });
}

async function endSessions(ctx: Ctx, deviceIds: string[]): Promise<void> {
  const ended = await ctx.db
    .update(sessions)
    .set({ revokedAt: ctx.clock.now() })
    .where(and(inArray(sessions.deviceId, deviceIds), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  ctx.ws.close(ended.map((session) => session.id));
}
