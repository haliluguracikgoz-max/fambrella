import { and, eq, gte, isNull } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { ReviewAccount } from '../../core/env.ts';
import { AppError } from '../../core/errors.ts';
import { devices, users } from '../../db/schema/index.ts';
import { profileOf } from '../me/profile.ts';
import { openSession, personBehind } from './accounts.ts';
import { reviewAccount, withCode } from './codes.ts';
import { mailSignIn, tellOtherDevices } from './newDevice.ts';
import { tellRestored } from './restored.ts';
import type { AuthResult, SignIn } from './shapes.ts';

export const signIn = (
  ctx: Ctx,
  { email, code, device, terms }: SignIn,
  caller: string,
): Promise<AuthResult> =>
  withCode(ctx, { email, code, caller }, async (found) => {
    if (found.usedAt && !(await hasSignedIn(ctx, email, device.installId, found.usedAt))) {
      throw new AppError('code_expired');
    }
    const review = reviewAccount(ctx, email);
    if (review) await prepareLicence(ctx, review);
    const { user } = await personBehind(ctx, email, device);
    await ctx.consents.set(user.id, 'terms', { version: terms, given: true });
    const { isMain, isAnother, wasOut, ...session } = await openSession(ctx, user, device);
    // They have just read this app in the language it has on the phone they carry.
    if (isMain && user.lang !== device.lang) {
      await ctx.db.update(users).set({ lang: device.lang }).where(eq(users.id, user.id));
      await ctx.deviceConfig.touch([user.id]);
    }
    if (user.restoredAt) await tellRestored(ctx, user.id);
    const isNewUser = user.createdAt >= found.createdAt;
    const { deviceId } = session;
    if (isAnother) await tellOtherDevices(ctx, user.id, { ...device, deviceId, isMain });
    if (wasOut && !isNewUser) {
      const { kind, model } = device;
      await mailSignIn(ctx, { userId: user.id, deviceId, kind, model, isMain });
    }
    if (review) {
      await ctx.db.update(users).set({ review: true }).where(eq(users.id, user.id));
      await ctx.bus.emit('review.signedIn', { userId: user.id });
    }
    return {
      ...session,
      user: await profileOf(ctx, user.id),
      isNewUser,
    };
  });

/** One of the shop's accounts has to show the page that sells, and to buy there. The others see everything. */
async function prepareLicence(ctx: Ctx, { email, ended }: ReviewAccount): Promise<void> {
  if (!ended) await ctx.licence.grant(email);
  else await ctx.licence.begin(email, { used: true });
}

/** This code has signed in this phone, and nobody has signed it out since then: only the answer was lost. */
async function hasSignedIn(ctx: Ctx, email: string, installId: string, since: Date): Promise<boolean> {
  const [device] = await ctx.db
    .select({ id: devices.id })
    .from(devices)
    .innerJoin(users, eq(users.id, devices.userId))
    .where(
      and(
        eq(users.email, email),
        eq(devices.installId, installId),
        gte(devices.signedInAt, since),
        isNull(devices.revokedAt),
        isNull(devices.endingAt),
      ),
    );
  return device !== undefined;
}
