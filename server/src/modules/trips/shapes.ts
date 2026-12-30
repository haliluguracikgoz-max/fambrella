import { z } from 'zod';
import { Id, line, PageQuery, Point, Time } from '../../core/shapes.ts';
import { PLACE_KINDS, TRIP_ENDS, TRIP_STATUSES } from '../../db/schema/index.ts';

export const Trip = z.object({
  id: Id,
  memberId: Id,
  dest: Point.extend({
    /** Null for a point on the map, and when the place was deleted meanwhile. */
    placeId: Id.nullable(),
    /** Of a point without a name: where it lies, in the language of the reader ("Evden 1,2 km"). */
    name: z.string(),
    kind: z.enum(PLACE_KINDS),
    radiusM: z.number().int(),
  }),
  /** Who sees the traveller until the arrival. */
  followerIds: z.array(Id),
  status: z.enum(TRIP_STATUSES),
  startedAt: Time,
  /** Set by the traveller. */
  dueAt: Time.nullable(),
  /** `dueAt`, or without it the `etaAt` of the first ten minutes, which stays. Being late counts from it. */
  awaitedAt: Time.nullable(),
  /** In steps of five minutes. Null until the phone has said where it is, and when the trip is over. */
  etaAt: Time.nullable(),
  /** By road, roughly. Null like `etaAt`, but whoever ended a trip had this far to go. */
  remainingM: z.number().int().nullable(),
  /** The last position, once nothing has been heard for ten minutes. */
  silentSince: Time.nullable(),
  /** The question whether they are OK, once they are late: `GET /checkins/:id`. */
  checkinId: Id.nullable(),
  endedAt: Time.nullable(),
  endedBy: z.enum(TRIP_ENDS).nullable(),
});
export type Trip = z.output<typeof Trip>;

const Dest = z.union([z.strictObject({ placeId: Id }), Point.extend({ name: line(60).optional() }).strict()]);
export type Dest = z.output<typeof Dest>;

export const NewTrip = z.object({
  id: Id.optional(),
  dest: Dest,
  followerIds: z.array(Id).min(1).max(100),
  dueAt: Time.optional(),
});
export type NewTrip = z.output<typeof NewTrip>;

export const TripQuery = PageQuery.extend({
  status: z.literal('active').optional(),
  /** Of this traveller only. */
  memberId: Id.optional(),
});
export type TripQuery = z.output<typeof TripQuery>;

/** Not in the address of the request, because addresses end up in logs. */
export const EstimateQuery = z.object({ dest: Dest });
/** What the trip would say if it began now. Both null when the phone has not said where it is. */
export const Estimate = Trip.pick({ etaAt: true, remainingM: true });
export type Estimate = z.output<typeof Estimate>;

/** `[tSec, lat, lng, accuracy]`, like the history of a day. */
export const Way = z.object({
  points: z.array(z.tuple([z.number().int(), z.number(), z.number(), z.number()])),
});
export type Way = z.output<typeof Way>;
