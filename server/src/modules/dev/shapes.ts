import { z } from 'zod';
import { PLANS } from '../../db/schema/index.ts';
import { Id, Time } from '../../core/shapes.ts';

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

export const Paid = z.object({ familyId: Id, plan: z.enum(PLANS), until: Time.nullable().default(null) });
