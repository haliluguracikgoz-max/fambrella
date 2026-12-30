import { z } from 'zod';
import { Id, line, PageQuery, Point, Time } from '../../core/shapes.ts';
import { PLACE_KINDS, TRIP_STATUSES } from '../../db/schema/index.ts';

export const Trip = z.object({
  id: Id,
  memberId: Id,
  dest: Point.extend({
    /** Null for a point on the map, and when the place was deleted meanwhile. */
    placeId: Id.nullable(),
    name: z.string(),
    kind: z.enum(PLACE_KINDS),
    radiusM: z.number().int(),
  }),
  followerIds: z.array(Id),
  status: z.enum(TRIP_STATUSES),
  startedAt: Time,
  dueAt: Time.nullable(),
  /** Both null until the phone has said where it is. */
  etaAt: Time.nullable(),
  remainingM: z.number().int().nullable(),
  endedAt: Time.nullable(),
});
export type Trip = z.output<typeof Trip>;

export const NewTrip = z.object({
  id: Id.optional(),
  dest: z.union([z.strictObject({ placeId: Id }), Point.extend({ name: line(60) }).strict()]),
  followerIds: z.array(Id).min(1).max(100),
  dueAt: Time.optional(),
});
export type NewTrip = z.output<typeof NewTrip>;

export const TripQuery = PageQuery.extend({ status: z.literal('active').optional() });
export type TripQuery = z.output<typeof TripQuery>;
