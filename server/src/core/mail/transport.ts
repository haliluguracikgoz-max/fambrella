import { setTimeout as sleep } from 'node:timers/promises';
import type { Env } from '../env.ts';
import type { Clock } from '../time.ts';
import type { MailKind } from './index.ts';
import type { RenderedMail } from './layout.ts';

export interface OutgoingMail extends RenderedMail {
  kind: MailKind;
  to: string;
  key: string;
  /** The code it shows. */
  code: string | null;
}
export interface KeptMail extends OutgoingMail {
  at: Date;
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

const KEPT = 200;

/** Development: mails are kept in memory, where `GET /v1/dev/mail` finds them, and sent only if there is a key. */
export function openMailbox(env: Env, clock: Clock): { transport: MailTransport; mails: () => KeptMail[] } {
  const kept: KeptMail[] = [];
  const send = env.RESEND_API_KEY ? resend(env, env.RESEND_API_KEY) : null;
  return {
    async transport(mail) {
      kept.unshift({ ...mail, at: clock.now() });
      kept.length = Math.min(kept.length, KEPT);
      return send ? send(mail) : null;
    },
    mails: () => [...kept],
  };
}

export function openTransport(env: Env): MailTransport {
  if (!env.RESEND_API_KEY) throw new Error('There is no RESEND_API_KEY');
  return resend(env, env.RESEND_API_KEY);
}
