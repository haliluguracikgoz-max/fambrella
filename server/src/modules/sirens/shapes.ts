import { z } from 'zod';
import { Id, Items, line, Time } from '../../core/shapes.ts';
import { SIREN_STATES } from '../../db/schema/index.ts';

/** Several sirens may be the same call: the app makes the id and sends it again until it has an answer. */
export const NewSiren = z.object({
  id: Id,
  memberIds: z.array(Id).min(1).max(50),
  /** What is wanted, on one line of a full-screen card: "Beni ara". */
  message: line(80).nullish(),
});
export type NewSiren = z.output<typeof NewSiren>;

export const Siren = z.object({
  id: Id,
  fromId: Id,
  message: z.string().nullable(),
  at: Time,
  /** The sender ended it for everybody. */
  stoppedAt: Time.nullable(),
  /** Everybody for the sender, for the others only they themselves. `at` is when the state last changed. */
  targets: z.array(z.object({ memberId: Id, state: z.enum(SIREN_STATES), at: Time })),
});
export type Siren = z.output<typeof Siren>;

export const SirenList = Items(Siren).extend({
  /** Who does not want a siren from the caller, so that nobody has to find out by trying. */
  refusedBy: z.array(Id),
});
export type SirenList = z.output<typeof SirenList>;
