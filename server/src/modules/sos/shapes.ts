import { z } from 'zod';
import { Id, Items, LocPoint, Time } from '../../core/shapes.ts';
import { SOS_KINDS, SOS_REASONS } from '../../db/schema/index.ts';

/**
 * Who is in danger. It is here and not only in the family, because somebody who left the family meanwhile is still in
 * danger and has to have a face.
 */
const Person = z.object({
  name: z.string(),
  colorIndex: z.number().int(),
  photoUrl: z.string().nullable(),
  /** Null for a silent SOS: nobody should call. */
  phone: z.string().nullable(),
});

const Response = z.object({
  memberId: Id,
  /** Whoever was removed from the family meanwhile can still be on their way. */
  name: z.string(),
  /** Their phone rang, or they answered. */
  reached: z.boolean(),
  /** The phone in danger sent them an SMS. */
  sms: z.boolean(),
  seenAt: Time.nullable(),
  comingAt: Time.nullable(),
});

/** Seconds since 1970, latitude, longitude, accuracy in metres. */
const TrackPoint = z.tuple([z.number().int(), z.number(), z.number(), z.number()]);

export const Sos = z.object({
  id: Id,
  familyId: Id,
  memberId: Id,
  person: Person,
  kind: z.enum(SOS_KINDS),
  startedAt: Time,
  endedAt: Time.nullable(),
  /** Null while it runs, and when it ran out after 12 hours. */
  endedBy: Id.nullable(),
  reason: z.enum(SOS_REASONS).nullable(),
  point: LocPoint.nullable(),
  /** The name of the family's place where the person is. */
  place: z.string().nullable(),
  note: z.string().nullable(),
  responses: z.array(Response),
  /** The way since the start. Only for a single SOS; empty in lists and for the phone in danger. */
  track: z.array(TrackPoint),
});
export type Sos = z.output<typeof Sos>;
export const SosList = Items(Sos);

const nothingIfBroken = <T extends z.ZodType>(shape: T) => shape.nullable().catch(null);

/** Two numbers are enough. The rest only makes a position better. */
const HelpPoint = z.object({
  lat: LocPoint.shape.lat,
  lng: LocPoint.shape.lng,
  at: nothingIfBroken(Time),
  accuracy: LocPoint.shape.accuracy.catch(1000),
  speed: nothingIfBroken(z.number()),
  heading: nothingIfBroken(z.number()),
  altitude: nothingIfBroken(z.number()),
  motion: LocPoint.shape.motion.catch('unknown'),
  mock: z.boolean().catch(false),
});

/**
 * What the phone of somebody in danger says. A call for help is never refused because of a detail: whatever is broken
 * counts as missing.
 */
export const HelpCall = z.object({
  id: Id,
  kind: z.enum(SOS_KINDS),
  at: nothingIfBroken(Time),
  point: nothingIfBroken(HelpPoint),
  note: z
    .string()
    .transform((text) => text.replaceAll('\0', '').trim().slice(0, 500) || null)
    .nullable()
    .catch(null),
  smsSentTo: z
    .array(z.string().max(40).catch(''))
    .transform((numbers) => numbers.filter((number) => number !== '').slice(0, 200))
    .catch([]),
});
export type HelpCall = z.output<typeof HelpCall>;

export const OwnEnd = z.object({ reason: z.enum(['safe', 'mistake']) });
export const End = z.object({ reason: z.enum(['safe', 'mistake', 'helped']) });
export const Answer = z.object({
  state: z.enum(['seen', 'coming']),
  /** When it was pressed, if the phone could say so only later. */
  at: nothingIfBroken(Time).optional(),
});

/** Who gets a silent SOS of mine. */
export const Choice = z.object({
  to: z.union([z.literal('family'), z.array(Id).max(100)]),
  /** Emergency contacts from outside the family, by SMS. */
  contacts: z.union([z.literal('all'), z.array(Id).max(100)]),
  /** Those of them with a phone number of somebody left out whom the person wants all the same. */
  sameNumber: z.array(Id).max(100).optional(),
});
export const CurrentChoice = Choice.extend({
  /** Contacts, on or off, with a phone number of somebody left out. */
  sameNumber: z.array(Id),
  /** Chosen people and contacts who are no longer there. They still get the SMS. */
  gone: z.array(z.object({ name: z.string() })),
});
