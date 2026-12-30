import { and, eq, isNull, sql } from 'drizzle-orm';
import { jwtVerify, SignJWT } from 'jose';
import { devices, sessions, users } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { deriveKey, sha256 } from './crypto.ts';
import { AppError } from './errors.ts';
import type { Reader } from './i18n.ts';
import { plus } from './time.ts';

export interface SignedIn extends Reader {
  id: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  sessionId: string;
  deviceId: string;
}

export interface DeviceCaller extends Reader {
  id: string;
  userId: string;
  /** Signed out from elsewhere while an SOS reports from it: it gets what that still needs and nothing else. */
  isEnding: boolean;
}

const ACCESS_TTL = '30m';

const accessKey = (ctx: Ctx) => deriveKey(ctx.env.SECRET, 'access token');

export async function issueAccessToken(ctx: Ctx, session: { id: string; userId: string }) {
  const now = ctx.clock.now();
  const expiresAt = plus(now, ACCESS_TTL);
  const token = await new SignJWT({ sid: session.id })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(session.userId)
    .setIssuedAt(now)
    .setExpirationTime(expiresAt)
    .sign(accessKey(ctx));
  return { accessToken: token, accessExpiresAt: expiresAt };
}

const credentials = (header: string | undefined, scheme: string) =>
  header?.startsWith(`${scheme} `) ? header.slice(scheme.length + 1).trim() : '';

/** `Authorization: Bearer <accessToken>`. A session that was ended stops working at once, not after 30 minutes. */
export async function identifyUser(ctx: Ctx, header: string | undefined): Promise<SignedIn> {
  const token = credentials(header, 'Bearer');
  let sessionId: string | undefined;
  try {
    const { payload } = await jwtVerify<{ sid: string }>(token, accessKey(ctx), {
      algorithms: ['HS256'],
      currentDate: ctx.clock.now(),
    });
    sessionId = payload.sid;
  } catch {
    throw new AppError('unauthorized');
  }
  const [found] = await ctx.db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      phone: users.phone,
      lang: users.lang,
      timezone: users.timezone,
      sessionId: sessions.id,
      deviceId: sessions.deviceId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  if (!found) throw new AppError('unauthorized');
  return found;
}

/** `Authorization: Device <deviceToken>` */
export async function identifyDevice(ctx: Ctx, header: string | undefined): Promise<DeviceCaller> {
  const token = credentials(header, 'Device');
  if (!token) throw new AppError('unauthorized');
  const [found] = await ctx.db
    .select({
      id: devices.id,
      userId: devices.userId,
      isEnding: sql<boolean>`${devices.endingAt} is not null`,
      lang: users.lang,
      timezone: users.timezone,
    })
    .from(devices)
    .innerJoin(users, eq(users.id, devices.userId))
    .where(and(eq(devices.tokenHash, sha256(token)), isNull(devices.revokedAt)));
  if (!found) throw new AppError('unauthorized');
  return found;
}
