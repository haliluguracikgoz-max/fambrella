import { setTimeout as sleep } from 'node:timers/promises';
import type { Env } from '../env.ts';
import type { Logger } from '../log.ts';
import type { RenderedMail } from './layout.ts';

export interface OutgoingMail extends RenderedMail {
  to: string;
  key: string;
}

/** Hands a mail over. Resolves with the reason when that failed. */
export type MailTransport = (mail: OutgoingMail) => Promise<string | null>;

const ADDRESS = 'https://api.resend.com/emails';
const TRIES = 3;

/** Resend over its HTTP API. Tried again when they are busy; the key keeps that from sending twice. */
export function resend(env: Env, apiKey: string, post: typeof fetch = fetch): MailTransport {
  const attempt = async (mail: OutgoingMail): Promise<{ problem: string | null; again: boolean }> => {
    try {
      const response = await post(ADDRESS, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          'user-agent': 'fambrella/1.0',
          'idempotency-key': mail.key,
        },
        body: JSON.stringify({
          from: env.MAIL_FROM,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          ...(env.MAIL_REPLY_TO && { reply_to: env.MAIL_REPLY_TO }),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) return { problem: null, again: false };
      const { name = '' } = (await response.json().catch(() => ({}))) as { name?: string };
      const again = response.status >= 500 || name === 'rate_limit_exceeded';
      return { problem: `${response.status} ${name}`.trim(), again };
    } catch (error) {
      return { problem: error instanceof Error ? error.name : 'unknown', again: true };
    }
  };

  return async (mail) => {
    for (let tried = 1; ; tried += 1) {
      const { problem, again } = await attempt(mail);
      if (!problem || !again || tried === TRIES) return problem;
      await sleep(tried * 500);
    }
  };
}

/** Development without a key: the mail goes to the log, so that the code can be read there. */
export const toLog =
  (log: Logger): MailTransport =>
  async ({ to, subject, text }) => {
    log.info({ to, subject, text }, 'mail (not sent, there is no RESEND_API_KEY)');
    return null;
  };

export function openTransport(env: Env, log: Logger): MailTransport {
  if (env.RESEND_API_KEY) return resend(env, env.RESEND_API_KEY);
  if (env.APP_ENV === 'production') throw new Error('Production needs RESEND_API_KEY');
  return toLog(log);
}
