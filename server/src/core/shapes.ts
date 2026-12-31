import { z } from 'zod';
import { MOTIONS, SOURCES } from '../db/schema/positions.ts';
import { AppError } from './errors.ts';
import { isTimezone } from './time.ts';

/**
 * Shapes that several modules use. Request bodies are decoded and responses encoded with the same schema, so handlers
 * see `Date` while the wire has ISO text. Use codecs, not `transform`, in anything that is also a response.
 */

export const Id = z.uuid();

/** A moment: ISO 8601 text on the wire, `Date` in the code. */
export const Time = z.codec(z.iso.datetime({ offset: true }), z.date(), {
  decode: (text) => new Date(text),
  encode: (date) => date.toISOString(),
});

/** `YYYY-MM-DD`. The calendar of the database has no year 0. */
export const Day = z.iso.date().refine((day) => !day.startsWith('0000'));
/** `HH:mm` */
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const Timezone = z.string().max(64).refine(isTimezone, 'unknown time zone');

/**
 * Text a person types: trimmed and limited, and it may be empty. The database takes no NUL. No keyboard writes one, but
 * an SOS must not be refused over it.
 */
export const text = (max: number) =>
  z
    .string()
    .overwrite((typed) => typed.replaceAll('\0', '').trim())
    .max(max);
/** The same, not empty. */
export const words = (max: number) => text(max).min(1);
/** The same on one line, for names and titles. */
export const line = (max: number) =>
  z
    .string()
    .overwrite((text) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim())
    .min(1)
    .max(max);

/** An Arabic or Persian keyboard writes digits of its own. */
export const westernDigits = (text: string) =>
  text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) % 16));

/** International form, `+905550000001`. Spaces and punctuation are only for the eye and are dropped. */
export const Phone = z
  .string()
  .overwrite((text) => westernDigits(text).replace(/[\s().-]/g, ''))
  .regex(/^\+[1-9]\d{6,14}$/);

export const Point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export type Point = z.output<typeof Point>;

/**
 * What a sensor says besides the position. An absurd value is cut, never refused: the phone sends many points at once,
 * and all of them would be lost over one of them.
 */
const Reading = z
  .number()
  .overwrite((value) => Math.min(Math.max(value, -1_000_000), 1_000_000))
  .nullable();

export const LocPoint = Point.extend({
  at: Time,
  accuracy: z.number().min(0).max(1_000_000),
  speed: Reading,
  heading: Reading,
  altitude: Reading,
  motion: z.enum(MOTIONS),
  source: z.enum(SOURCES),
  mock: z.boolean(),
});
export type LocPoint = z.output<typeof LocPoint>;

export const Avatar = z.object({ photoUrl: z.string().nullable() });

export const Battery = z.object({ pct: z.number().int().min(0).max(100), charging: z.boolean() });
export type Battery = z.output<typeof Battery>;

/** Answer without a body. The status 204 is set for you. */
export const Nothing = z.undefined();
/** Several things are always answered as `{ items: [...] }`: `response: { 200: Items(Mood) }`. */
export const Items = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });

/** `?limit=50&before=<cursor>` */
export const PageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().max(200).optional(),
});

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextBefore: z.string().nullable() });

/** A place in a list ordered by time and id, newest first. */
export interface Cursor {
  at: Date;
  id: string;
}

export const writeCursor = (cursor: Cursor) =>
  Buffer.from(`${cursor.at.getTime()}.${cursor.id}`).toString('base64url');

export function readCursor(text: string | undefined): Cursor | null {
  if (text === undefined) return null;
  const [time = '', id = ''] = Buffer.from(text, 'base64url').toString().split('.');
  const at = new Date(Number(time));
  if (!/^\d+$/.test(time) || Number.isNaN(at.getTime()) || !Id.safeParse(id).success) {
    throw new AppError('invalid_request', { details: { before: 'not a cursor' } });
  }
  return { at, id };
}

/** Pass one row more than the limit, so we know whether there is a next page. */
export function page<Row, Item>(
  rows: Row[],
  limit: number,
  cursorOf: (row: Row) => Cursor,
  toItem: (row: Row) => Item,
) {
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return {
    items: shown.map(toItem),
    nextBefore: rows.length > limit && last !== undefined ? writeCursor(cursorOf(last)) : null,
  };
}
