import { z } from 'zod';
import { Id, LocPoint, Point, Time } from '../../core/shapes.ts';
import { SHARE_MODES } from '../../db/schema/index.ts';

/** See "Sharing and positions" in `docs/api/features.md`. */
export const Locations = z.object({
  items: z.array(
    z.object({
      memberId: Id,
      point: LocPoint,
      approximate: z.boolean(),
      radiusM: z.number().nullable(),
    }),
  ),
  hidden: z.array(z.object({ memberId: Id, reason: z.enum(['me', 'them', 'no_data']) })),
});

const Mode = z.enum(SHARE_MODES);
const Temporary = z.object({ mode: Mode, until: Time });

export const MemberShare = z.object({
  memberId: Id,
  /** What I set: for good, and for a while. `chosen` is false as long as `mode` is only what I joined with. */
  mine: z.object({ mode: Mode, chosen: z.boolean(), temp: Temporary.nullable() }),
  /** What counts right now. */
  theirs: z.object({ mode: Mode }),
  /** Both sides are on, exactly or approximately. */
  visible: z.boolean(),
});
export type MemberShare = z.output<typeof MemberShare>;

export const Shares = z.object({
  items: z.array(MemberShare),
  /** What everybody sees, or would see, with whom I share approximately. */
  myCircle: Point.extend({ radiusM: z.number() }).nullable(),
});

export const Change = z
  .object({ mode: Mode.optional(), temp: Temporary.nullable().optional() })
  .refine(({ mode, temp }) => mode !== undefined || temp !== undefined, 'mode or temp is missing');
