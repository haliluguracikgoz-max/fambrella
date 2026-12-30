import { count, gte, sql } from 'drizzle-orm';
import { mailSends } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import { AppError } from '../errors.ts';
import type { Reader } from '../i18n.ts';
import { renderMail, type MailContent } from './layout.ts';
import type { MailTransport } from './transport.ts';

/**
 * The part of the daily and monthly quota a kind leaves untouched for the more important ones. Without a code nobody
 * gets in, so codes may use everything; an emergency also reaches the phones; a report also waits on the server; an
 * invitation can be sent as a link.
 */
const LEAVES = { code: 0, sos: 0.15, report: 0.3, invite: 0.4 } as const;
export type MailKind = keyof typeof LEAVES;

export interface Mail extends MailContent {
  kind: MailKind;
  to: string;
  reader: Reader;
  /** The same key is sent only once within a day, for example `code:<id>`. */
  key: string;
}

export interface Mailer {
  /** Resolves when the mail was accepted, otherwise throws `mail_unavailable`. Not inside a transaction. */
  send(mail: Mail): Promise<void>;
}

export function createMailer(ctx: Ctx, transport: MailTransport): Mailer {
  const used = async () => {
    const now = ctx.clock.now();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()));
    const [row] = await ctx.db
      .select({
        month: count(),
        day: sql<number>`count(*) filter (where ${gte(mailSends.sentAt, today)})::int`,
      })
      .from(mailSends)
      .where(gte(mailSends.sentAt, month));
    return row ?? { month: 0, day: 0 };
  };

  return {
    async send({ kind, to, reader, key, ...content }) {
      const fail = (reason: string) => {
        ctx.log.error({ kind, reason }, 'an e-mail could not be sent');
        return new AppError('mail_unavailable');
      };
      if (LEAVES[kind] > 0) {
        const { day, month } = await used();
        const share = 1 - LEAVES[kind];
        if (day >= ctx.env.MAIL_DAILY_LIMIT * share || month >= ctx.env.MAIL_MONTHLY_LIMIT * share) {
          throw fail('held back for sign-in codes');
        }
      }
      const problem = await transport({ ...renderMail(ctx.t, reader, content), to, key });
      if (problem) throw fail(problem);
      await ctx.db.insert(mailSends).values({ kind, sentAt: ctx.clock.now() });
    },
  };
}
