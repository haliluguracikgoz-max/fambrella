import { and, eq, exists, gt, gte, isNull, lt, lte, notExists } from 'drizzle-orm';
import { randomToken, sha256 } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { issueAccessToken } from '../../core/identity.ts';
import { plus } from '../../core/time.ts';
import { devices, refreshTokens, sessions } from '../../db/schema/index.ts';
import type { Tokens } from './shapes.ts';

/** A phone with bad internet asks again and again. */
const OFTEN = { max: 20, per: '10m' } as const;
/** So long a key that was copied is recognized. */
const KEEP = '30d';

export async function issueRefreshToken(ctx: Ctx, sessionId: string, number: number): Promise<string> {
  const token = randomToken();
  const values = { sessionId, number, tokenHash: sha256(token), createdAt: ctx.clock.now() };
  await ctx.db.insert(refreshTokens).values(values);
  return token;
}

/**
 * A refresh token never runs out: somebody who opens the app after a year, in an emergency, must find everything in its
 * place. The phone may not have heard our last answer, so the key that was used last works until one that came after it
 * is used. Nothing else can come from the phone itself, because it forgets a key when it gets the next. So any other we
 * once gave out was copied, and nobody knows who of the two is asking: the session ends, and only a new code helps. The
 * phone keeps its device token, and with it everything that protects the person.
 */
export async function renew(ctx: Ctx, refreshToken: string): Promise<Tokens> {
  const tokens = await ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    const [found] = await tx
      .select({ token: refreshTokens, session: sessions })
      .from(refreshTokens)
      .innerJoin(sessions, eq(sessions.id, refreshTokens.sessionId))
      .where(and(eq(refreshTokens.tokenHash, sha256(refreshToken)), isNull(sessions.revokedAt)))
      .for('update');
    if (!found) return null;
    const { token, session } = found;
    const isNext = token.number > session.renewals;
    const isRepeated = token.number === session.renewals && token.usedAt !== null;
    if (!isNext && !isRepeated) {
      ctx.log.warn({}, 'a sign-in has ended, because an old refresh token was used again');
      await tx.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, session.id));
      ctx.ws.close([session.id]);
      return null;
    }
    ctx.limits.take('auth.refresh', session.id, OFTEN);
    if (isNext) await tx.update(refreshTokens).set({ usedAt: now }).where(eq(refreshTokens.id, token.id));
    const renewed = { renewals: token.number, lastUsedAt: now };
    await tx.update(sessions).set(renewed).where(eq(sessions.id, session.id));
    return {
      ...(await issueAccessToken(ctx, session)),
      refreshToken: await issueRefreshToken(ctx, session.id, token.number + 1),
    };
  });
  if (!tokens) throw new AppError('unauthorized');
  return tokens;
}

/**
 * The person signs out on this phone. Any key it ever had will do, also after its session has ended: somebody who does
 * not want to ask for a new code must still be able to leave. But not one from before the last sign-in there.
 */
export async function signOut(ctx: Ctx, refreshToken: string): Promise<void> {
  const [device] = await ctx.db
    .select({ id: devices.id })
    .from(refreshTokens)
    .innerJoin(sessions, eq(sessions.id, refreshTokens.sessionId))
    .innerJoin(devices, eq(devices.id, sessions.deviceId))
    .where(
      and(eq(refreshTokens.tokenHash, sha256(refreshToken)), gte(sessions.createdAt, devices.signedInAt)),
    );
  if (device) await ctx.accounts.endDevices([device.id], { onItself: true });
}

export async function forgetOldTokens(ctx: Ctx, now: Date): Promise<void> {
  const old = plus(now, `-${KEEP}`);
  // The last one that was used and those after it stay: their phone may have been off for a year.
  const wentOn = ctx.db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.id, refreshTokens.sessionId), gt(sessions.renewals, refreshTokens.number)));
  await ctx.db.delete(refreshTokens).where(and(lt(refreshTokens.createdAt, old), exists(wentOn)));
  // As long as a phone is signed in it can sign out, also with a session that has ended.
  const mayStillSignOut = ctx.db
    .select({ id: devices.id })
    .from(devices)
    .where(
      and(
        eq(devices.id, sessions.deviceId),
        isNull(devices.revokedAt),
        lte(devices.signedInAt, sessions.createdAt),
      ),
    );
  await ctx.db.delete(sessions).where(and(lt(sessions.revokedAt, old), notExists(mayStillSignOut)));
}
