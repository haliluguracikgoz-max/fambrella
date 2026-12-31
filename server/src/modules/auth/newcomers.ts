import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { neighboursOf } from '../../core/limits.ts';
import { plus } from '../../core/time.ts';
import { users } from '../../db/schema/index.ts';

/**
 * We can send only so many mails in a day, and anybody can ask for a code for any address. So that a stranger who does
 * so again and again cannot keep people from signing in, addresses without an account get a code only out of the first
 * part of the day, spread over its hours; what comes after that is for those who have one.
 *
 * Whether there is room never depends on the address, and a code counts the same whoever it is for. Otherwise one
 * could count one's way to who has an account.
 */

/** As a share of all mails of a day, so it grows with what we may send. */
const NEWCOMERS_UNTIL = 0.4;
/** So much at once, and as much again over the next 24 hours. */
const AT_ONCE = 0.2;
const OF_NEIGHBOURS = 0.15;
const OF_CALLER = 0.1;
/** Of what is kept for those with an account, for one caller. */
const KEPT_OF_CALLER = 0.08;

/**
 * Null: there is room, and everybody gets a code. Otherwise when there will be again for somebody new. Throws
 * `rate_limited` for a caller who has had too many of those that are kept for people with an account.
 */
export async function noRoomUntil(ctx: Ctx, caller: string): Promise<Date | null> {
  const rule = (share: number) =>
    ({ max: Math.max(1, Math.floor(ctx.env.MAIL_DAILY_LIMIT * share)), per: '24h' }) as const;
  const counted: Parameters<Ctx['limits']['take']>[] = [
    ['auth.newcomers', 'all', rule(AT_ONCE)],
    ['auth.newcomers.near', neighboursOf(caller), rule(OF_NEIGHBOURS)],
    ['auth.newcomers.caller', caller, rule(OF_CALLER)],
  ];
  const now = ctx.clock.now();
  const { day } = await ctx.mailer.used();
  const waits = counted.map((one) => ctx.limits.wait(...one));
  if (day >= NEWCOMERS_UNTIL) waits.push(plus(ctx.mailer.dayOf(now), '24h').getTime() - now.getTime());
  const wait = Math.max(...waits);
  if (wait > 0) {
    const isForAll = (waits[0] ?? 0) > 0 || day >= NEWCOMERS_UNTIL;
    if (isForAll && ctx.limits.allows('auth.newcomers.log', 'all', { max: 1, per: '1h' })) {
      ctx.limits.take('auth.newcomers.log', 'all', { max: 1, per: '1h' });
      ctx.log.warn({ waitSec: Math.ceil(wait / 1000) }, 'nobody new can get a code for now');
    }
    ctx.limits.take('auth.kept', caller, rule(KEPT_OF_CALLER));
    return new Date(Math.ceil((now.getTime() + wait) / 60_000) * 60_000);
  }
  for (const one of counted) ctx.limits.take(...one);
  return null;
}

export async function hasAccount(ctx: Ctx, email: string): Promise<boolean> {
  const rows = await ctx.db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return rows.length > 0;
}
