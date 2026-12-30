import { z } from 'zod';
import { Id, Time, words } from '../../core/shapes.ts';
import { TIMER_STATUSES } from '../../db/schema/index.ts';

/** Up to half a day. */
const Minutes = z.number().int().min(1).max(720);

export const Timer = z.object({
  id: Id,
  /** Whose it is. */
  memberId: Id,
  note: z.string().nullable(),
  /** Who hears first, in the order the person chose them. */
  alertIds: z.array(Id),
  startedAt: Time,
  endsAt: Time,
  /** So long the phone rings after the end before anybody hears. */
  graceSec: z.number().int(),
  status: z.enum(TIMER_STATUSES),
  alertedAt: Time.nullable(),
  /** Who was told, also in the wider circles. `reachedAt`: their phone rang, or they answered. */
  told: z.array(z.object({ memberId: Id, at: Time, reachedAt: Time.nullable() })),
  /** Still `alerted`: the person never said "İyiyim", and it ended after 12 hours or in an SOS. */
  finishedAt: Time.nullable(),
});
export type Timer = z.output<typeof Timer>;

export const NewTimer = z.object({
  id: Id.optional(),
  minutes: Minutes,
  note: words(200).nullish(),
  alertIds: z.array(Id).min(1).max(50),
});
export type NewTimer = z.output<typeof NewTimer>;

/** `endsAt`: the end the caller sees. If it has changed since, this is the same press again and adds nothing. */
export const More = z.object({ minutes: Minutes, endsAt: Time.optional() });

export const Which = z.object({ status: z.literal('active').default('active') });
