import { and, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { deriveKey, hmac, randomCode, safeEqual } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { ReviewAccount } from '../../core/env.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import { otpCodes, type OtpCode } from '../../db/schema/index.ts';
import { hasAccount, noRoomUntil } from './newcomers.ts';
import type { CodeRequest } from './shapes.ts';

/** The only place where a code by e-mail is made and checked. */

const LIFE = '10m';
const PAUSE = '60s';
/**
 * Everybody can know an address, so whoever asks for codes or guesses first of all shuts out only themselves: somebody
 * who has left a violent partner must be able to sign in on a new phone. All callers together come up against a second
 * limit, or many of them could guess for long and fill the mailbox.
 */
const TRIES = 5;
const TRIES_OF_ALL = 15;
const CODES = { max: 10, per: '24h' } as const;
const CODES_OF_ALL = { max: 30, per: '24h' } as const;
/** For one code, which is over long before a try comes back. */
const PER_CODE = { max: TRIES, per: '24h' } as const;
/** For the fixed codes of the testers. */
const PER_REVIEWER = { max: TRIES, per: LIFE } as const;

const hash = (ctx: Ctx, ...parts: string[]) =>
  hmac(deriveKey(ctx.env.SECRET, 'sign-in code'), parts.join(' '));

/** Somebody who cannot read our mails. Their code never changes, and any number of phones may use it at once. */
export const reviewAccount = (ctx: Ctx, email: string): ReviewAccount | undefined =>
  ctx.env.REVIEW_ACCOUNTS.find((account) => account.email === email);

/**
 * Everything is the same for an address nobody has an account with, so no answer tells which one that is. When too
 * many ask, only people with an account get a code. Then it says to everybody when somebody new will get one.
 */
export async function sendCode(
  ctx: Ctx,
  { email, lang }: CodeRequest,
  caller: string,
): Promise<{ newcomersFrom: Date | null }> {
  await ctx.mailer.requireRoom('otp');
  const emailHash = hash(ctx, email);
  const code = randomCode('0123456789', 6);
  const { id, newcomersFrom } = await ctx.db.transaction(async (tx) => {
    // Two taps at the same moment send one mail.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`otp:${emailHash}`}, 0))`);
    const now = ctx.clock.now();
    const [last] = await tx
      .select({ at: otpCodes.createdAt })
      .from(otpCodes)
      .where(eq(otpCodes.emailHash, emailHash))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);
    const wait = last ? plus(last.at, PAUSE).getTime() - now.getTime() : 0;
    if (wait > 0) throw new AppError('rate_limited', { details: { retryAfterSec: Math.ceil(wait / 1000) } });
    ctx.limits.take('auth.codes', `${emailHash} ${caller}`, CODES);
    ctx.limits.take('auth.address', emailHash, CODES_OF_ALL);
    const newcomersFrom = await noRoomUntil(ctx, caller);
    const [row] = await tx
      .insert(otpCodes)
      .values({ emailHash, codeHash: hash(ctx, email, code), createdAt: now, expiresAt: plus(now, LIFE) })
      .returning({ id: otpCodes.id });
    if (!row) throw new Error('No code was stored');
    return { id: row.id, newcomersFrom };
  });
  const send = async () => {
    try {
      await ctx.mailer.send({
        kind: 'otp',
        to: email,
        reader: { lang, timezone: 'UTC' },
        key: `otp:${id}`,
        subject: { key: 'auth.codeSubject', params: { code } },
        preview: { key: 'auth.codePreview' },
        title: { key: 'auth.codeTitle' },
        paragraphs: [{ key: 'auth.codeBody' }],
        code,
        notes: [{ key: 'auth.codeNote' }],
      });
    } catch (error) {
      // Nobody has to wait for the pause after a mail that never left.
      await ctx.db.delete(otpCodes).where(eq(otpCodes.id, id));
      throw error;
    }
  };
  if (!newcomersFrom) await send();
  // Not waited for: how long the answer takes would tell who has an account.
  // Why a mail did not leave the mailer has already logged.
  else if (await hasAccount(ctx, email)) {
    ctx.background.add(
      send().catch((error: unknown) => {
        if (!(error instanceof AppError)) throw error;
      }),
    );
  }
  return { newcomersFrom };
}

/**
 * Runs `work` with the code that was typed, and with it in one transaction: whatever fails there leaves the code as it
 * was. `usedAt` is set when this code has done its work before and the answer may have been lost; what that means is
 * for `work` to decide.
 *
 * Mails overtake each other, so every code of the last ten minutes counts, and a wrong try counts against all of them:
 * for this caller, and more slowly for everybody.
 */
export async function withCode<T>(
  ctx: Ctx,
  { email, code, caller }: { email: string; code: string; caller: string },
  work: (found: Pick<OtpCode, 'createdAt' | 'usedAt'>) => Promise<T>,
): Promise<T> {
  const review = reviewAccount(ctx, email);
  if (review) {
    const key = `${email} ${caller}`;
    ctx.limits.check('auth.review', key, PER_REVIEWER);
    if (!safeEqual(review.code, code)) {
      const triesLeft = ctx.limits.take('auth.review', key, PER_REVIEWER);
      throw new AppError('code_invalid', { details: { triesLeft } });
    }
    return ctx.db.transaction(() => work({ createdAt: ctx.clock.now(), usedAt: null }));
  }
  const typed = hash(ctx, email, code);
  // The error is thrown outside, because the try has to be stored.
  const outcome = await ctx.db.transaction(async (tx): Promise<{ result: T } | { triesLeft: number }> => {
    const now = ctx.clock.now();
    const rows = await tx
      .select()
      .from(otpCodes)
      .where(
        and(
          eq(otpCodes.emailHash, hash(ctx, email)),
          gt(otpCodes.expiresAt, now),
          lt(otpCodes.attempts, TRIES_OF_ALL),
        ),
      )
      .orderBy(desc(otpCodes.createdAt))
      .for('update');
    const keyOf = ({ id }: OtpCode) => `${id} ${caller}`;
    const alive = rows.filter((row) => ctx.limits.allows('auth.tries', keyOf(row), PER_CODE));
    const found = alive.find(({ codeHash }) => safeEqual(codeHash, typed));
    if (found) {
      if (!found.usedAt) await tx.update(otpCodes).set({ usedAt: now }).where(eq(otpCodes.id, found.id));
      return { result: await work(found) };
    }
    const waiting = alive.filter(({ usedAt }) => usedAt === null);
    if (waiting.length === 0) throw new AppError('code_expired');
    const ids = alive.map(({ id }) => id);
    await tx
      .update(otpCodes)
      .set({ attempts: sql`${otpCodes.attempts} + 1` })
      .where(inArray(otpCodes.id, ids));
    const left = new Map(alive.map((row) => [row, ctx.limits.take('auth.tries', keyOf(row), PER_CODE)]));
    const ofAll = ({ attempts }: OtpCode) => TRIES_OF_ALL - 1 - attempts;
    return { triesLeft: Math.max(...waiting.map((row) => Math.min(left.get(row) ?? 0, ofAll(row)))) };
  });
  if ('result' in outcome) return outcome.result;
  throw new AppError('code_invalid', { details: outcome });
}
