import { z } from 'zod';
import { Id, LocPoint, Time, words } from '../../core/shapes.ts';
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

/** The same by person: whoever was taken out of the family has no list of its members any more. */
export const PersonalTimer = Timer.extend({
  /** Who the caller is in the family of the timer. Theirs when it is `memberId`. */
  me: Id,
  person: z.object({
    name: z.string(),
    colorIndex: z.number().int(),
    photoUrl: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  /**
   * Everybody named in `alertIds` and `told` who is still there, and who hears of it now (`first`): the chosen people,
   * or the close contacts when none of them is left.
   */
  people: z.array(
    z.object({ memberId: Id, name: z.string(), colorIndex: z.number().int(), first: z.boolean() }),
  ),
  /** Only for the chosen people, from the alert until it is over. */
  point: LocPoint.nullable(),
  place: z.string().nullable(),
});
export type PersonalTimer = z.output<typeof PersonalTimer>;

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
