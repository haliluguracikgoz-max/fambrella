import { z } from 'zod';
import { Id, line, PageQuery, Point, Time } from '../../core/shapes.ts';
import { PLACE_KINDS } from '../../db/schema/index.ts';

const Name = line(40);
const Kind = z.enum(PLACE_KINDS);
/** Smaller circles miss arrivals, because positions are wrong by some 20 m between houses. */
const Radius = z.number().int().min(100).max(1000);

export const Place = Point.extend({
  id: Id,
  name: z.string(),
  kind: Kind,
  radiusM: z.number().int(),
  /** Null when that member is gone. */
  createdBy: Id.nullable(),
});
export type Place = z.output<typeof Place>;

export const NewPlace = Point.extend({
  id: Id.optional(),
  name: Name,
  kind: Kind,
  radiusM: Radius.default(150),
});
export type NewPlace = z.output<typeof NewPlace>;

export const PlaceChange = Point.extend({ name: Name, kind: Kind, radiusM: Radius }).partial();
export type PlaceChange = z.output<typeof PlaceChange>;

const Wish = z.object({ memberId: Id, onArrive: z.boolean(), onLeave: z.boolean() });
/** What the caller wants to hear about one place. Whoever is not in the list is switched off. */
export const Wishes = z.object({ items: z.array(Wish).max(100) });
export type Wishes = z.output<typeof Wishes>;

export const Alerts = z.object({
  items: z.array(Wish.extend({ placeId: Id })),
  /** Who hears when the caller comes and goes. */
  aboutMe: z.array(z.object({ placeId: Id, fromMemberId: Id, onArrive: z.boolean(), onLeave: z.boolean() })),
});
export type Alerts = z.output<typeof Alerts>;

export const PlaceEvent = z.object({
  id: Id,
  placeId: Id,
  memberId: Id,
  kind: z.enum(['enter', 'exit']),
  at: Time,
});
export type PlaceEvent = z.output<typeof PlaceEvent>;

export const EventQuery = PageQuery.extend({ memberId: Id.optional(), placeId: Id.optional() });
export type EventQuery = z.output<typeof EventQuery>;
