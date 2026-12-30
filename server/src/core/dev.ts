import type { JobRunner } from './jobs.ts';
import type { KeptMail } from './mail/transport.ts';

/** What only `modules/dev` uses, to try things by hand. Outside of development there is no such thing. */
export interface Dev {
  /** Sets the clock, also back. Nothing that is due runs by itself then, so stop the jobs before. */
  setTime(at: Date): void;
  jobs: Pick<JobRunner, 'start' | 'stop' | 'nextAt' | 'runDue'>;
  /** Envelopes on the wire that no phone has confirmed yet. */
  unconfirmed(): number;
  /** Everything we would have sent, the newest first. */
  mails(): KeptMail[];
}
