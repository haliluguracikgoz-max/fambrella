import { count, gte, sql } from 'drizzle-orm';
import { mailSends } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import { isReviewAddress } from '../email.ts';
import { AppError } from '../errors.ts';
import type { Reader } from '../i18n.ts';
import { renderMail, type MailContent } from './layout.ts';
import type { MailTransport } from './transport.ts';

/**
 * The part of the daily and monthly quota a kind leaves untouched for the more important ones. Anybody can ask for
 * codes, so they never use up what the copy of an SOS needs; a report also waits on the server; an invitation can be
 * sent as a link; the note about a sign-in was also told to every other device, and waits for the next day. The last
 * two leave as much of a day as codes for people without an account do, see `modules/auth/newcomers.ts`.
 */
const LEAVES = {
  sos: { day: 0, month: 0 },
  otp: { day: 0.2, month: 0.2 },
  report: { day: 0.3, month: 0.3 },
  invite: { day: 0.6, month: 0.4 },
  signIn: { day: 0.6, month: 0.5 },
} as const;
export type MailKind = keyof typeof LEAVES;

export interface Mail extends MailContent {
  kind: MailKind;
  to: string;
  reader: Reader;
  /** The same key is sent only once within a day, for example `otp:<id>`. */
  key: string;
}

export interface Mailer {
  /** Resolves when the mail was accepted, otherwise throws `mail_unavailable`. Not inside a transaction. */
  send(mail: Mail): Promise<void>;
  /** Throws `mail_unavailable` when a mail of this kind would not be sent now, because there are too few left. */
  requireRoom(kind: MailKind): Promise<void>;
  /** How much of what we may send today and this month is used, from 0 to 1. */
  used(): Promise<{ day: number; month: number }>;
  /** When the day began that the quota counts. */
  dayOf(at: Date): Date;
}

export function createMailer(ctx: Ctx, transport: MailTransport): Mailer {
  const dayOf = (at: Date) => new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  const used = async () => {
    const now = ctx.clock.now();
    const today = dayOf(now);
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()));
    const [row] = await ctx.db
      .select({
        month: count(),
        day: sql<number>`count(*) filter (where ${gte(mailSends.sentAt, today)})::int`,
      })
      .from(mailSends)
      .where(gte(mailSends.sentAt, month));
    const { day = 0, month: ofMonth = 0 } = row ?? {};
    return { day: day / ctx.env.MAIL_DAILY_LIMIT, month: ofMonth / ctx.env.MAIL_MONTHLY_LIMIT };
  };
  const fail = (kind: MailKind, reason: string) => {
    ctx.log.error({ kind, reason }, 'an e-mail could not be sent');
    return new AppError('mail_unavailable');
  };
  const requireRoom = async (kind: MailKind) => {
    const leaves = LEAVES[kind];
    if (leaves.day === 0) return;
    const { day, month } = await used();
    if (day >= 1 - leaves.day || month >= 1 - leaves.month) {
      throw fail(kind, 'held back for something more important');
    }
  };

  return {
    used,
    dayOf,
    requireRoom,
    async send({ kind, to, reader, key, ...content }) {
      if (isReviewAddress(to)) return;
      await requireRoom(kind);
      const mail = { ...renderMail(ctx.t, reader, content), code: content.code ?? null };
      const problem = await transport({ ...mail, kind, to, key });
      if (problem) throw fail(kind, problem);
      await ctx.db.insert(mailSends).values({ kind, sentAt: ctx.clock.now() });
    },
  };
}
