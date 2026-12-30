import { z } from 'zod';
import { EmailAddress } from '../../core/email.ts';
import { LICENCE_STATES } from '../../core/licence.ts';
import { Time } from '../../core/shapes.ts';

export const MailQuery = z.object({ to: z.string().optional() });

export const Mail = z.object({
  at: Time,
  to: z.string(),
  kind: z.string(),
  subject: z.string(),
  text: z.string(),
  code: z.string().nullable(),
});

export const Now = z.object({ now: Time });

const LONGEST = 400 * 24 * 60 * 60;
export const Move = z.union([
  z.strictObject({ advanceSec: z.number().positive().max(LONGEST), away: z.boolean().default(false) }),
  z.strictObject({ to: Time }),
]);

export const Licensed = z.object({
  /** Also of somebody who has never signed in. */
  email: EmailAddress,
  state: z.enum(LICENCE_STATES),
  /** Of a trial or of what was paid. An `active` licence without it has no end. */
  until: Time.optional(),
  /** What was paid: a subscription unless it says otherwise. */
  kind: z.enum(['subscription', 'year']).default('subscription'),
});
