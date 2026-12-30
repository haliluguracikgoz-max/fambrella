import { and, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { deriveKey, hmac, randomCode, safeEqual } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { ReviewAccount } from '../../core/env.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import { otpCodes, type OtpCode } from '../../db/schema/index.ts';
import type { CodeRequest } from './shapes.ts';

/** The only place where a code by e-mail is made and checked. */

const LIFE = '10m';
const PAUSE = '60s';
const TRIES = 5;
/** Otherwise anybody could fill somebody else's mailbox, and use up what we may send in a day. */
const PER_ADDRESS = { max: 10, per: '24h' } as const;
/** For the fixed codes, whose addresses anybody can know: a stranger who guesses must not shut out the testers. */
const PER_CALLER = { max: TRIES, per: LIFE } as const;

const hash = (ctx: Ctx, ...parts: string[]) =>
  hmac(deriveKey(ctx.env.SECRET, 'sign-in code'), parts.join(' '));

/** Somebody who cannot read our mails. Their code never changes, and any number of phones may use it at once. */
export const reviewAccount = (ctx: Ctx, email: string): ReviewAccount | undefined =>
  ctx.env.REVIEW_ACCOUNTS.find((account) => account.email === email);

/** Everything is the same for an address nobody has an account with, so no answer tells which one that is. */
export async function sendCode(ctx: Ctx, { email, lang }: CodeRequest): Promise<void> {
  const emailHash = hash(ctx, email);
  const code = randomCode('0123456789', 6);
  const id = await ctx.db.transaction(async (tx) => {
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
    ctx.limits.take('auth.address', emailHash, PER_ADDRESS);
    const [row] = await tx
      .insert(otpCodes)
      .values({ emailHash, codeHash: hash(ctx, email, code), createdAt: now, expiresAt: plus(now, LIFE) })
      .returning({ id: otpCodes.id });
    if (!row) throw new Error('No code was stored');
    return row.id;
  });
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
}

/**
 * Runs `work` with the code that was typed, and with it in one transaction: whatever fails there leaves the code as it
 * was. `usedAt` is set when this code has done its work before and the answer may have been lost; what that means is
 * for `work` to decide.
 *
 * Mails overtake each other, so every code of the last ten minutes counts, and a wrong try counts against all of them.
 */
export async function withCode<T>(
  ctx: Ctx,
  { email, code, caller }: { email: string; code: string; caller: string },
  work: (found: Pick<OtpCode, 'createdAt' | 'usedAt'>) => Promise<T>,
): Promise<T> {
  const review = reviewAccount(ctx, email);
  if (review) {
    const key = `${email} ${caller}`;
    ctx.limits.check('auth.review', key, PER_CALLER);
    if (!safeEqual(review.code, code)) {
      const triesLeft = ctx.limits.take('auth.review', key, PER_CALLER);
      throw new AppError('code_invalid', { details: { triesLeft } });
    }
    return ctx.db.transaction(() => work({ createdAt: ctx.clock.now(), usedAt: null }));
  }
  const typed = hash(ctx, email, code);
  // The error is thrown outside, because the try has to be stored.
  const outcome = await ctx.db.transaction(async (tx): Promise<{ result: T } | { triesLeft: number }> => {
    const now = ctx.clock.now();
    const alive = await tx
      .select()
      .from(otpCodes)
      .where(
        and(
          eq(otpCodes.emailHash, hash(ctx, email)),
          gt(otpCodes.expiresAt, now),
          lt(otpCodes.attempts, TRIES),
        ),
      )
      .orderBy(desc(otpCodes.createdAt))
      .for('update');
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
    return { triesLeft: TRIES - 1 - Math.min(...waiting.map(({ attempts }) => attempts)) };
  });
  if ('result' in outcome) return outcome.result;
  throw new AppError('code_invalid', { details: outcome });
}
