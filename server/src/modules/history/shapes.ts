import { z } from 'zod';
import { Day, Id, Point, Time } from '../../core/shapes.ts';
import { MOTIONS, PLACE_KINDS } from '../../db/schema/index.ts';

/** `GET /members/:mid/history?day=`, see "Sharing and positions" in `docs/api/features.md`. */
export const HistoryDay = z.object({
  day: Day,
  /** The line on the map: Unix seconds, latitude, longitude, accuracy in metres. */
  points: z.array(z.tuple([z.number().int(), z.number(), z.number(), z.number().int()])),
  stays: z.array(
    Point.extend({
      from: Time,
      to: Time,
      place: z.object({ id: Id, name: z.string(), kind: z.enum(PLACE_KINDS) }).nullable(),
    }),
  ),
  moves: z.array(z.object({ from: Time, to: Time, distanceM: z.number().int(), motion: z.enum(MOTIONS) })),
  /** The first day there is. */
  availableFrom: Day,
  limitedByPlan: z.boolean(),
});
export type HistoryDay = z.output<typeof HistoryDay>;
