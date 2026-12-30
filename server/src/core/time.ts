/** Moments, days and wall-clock times. A day is `YYYY-MM-DD`, a time of day `HH:mm`, both in some time zone. */

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** A clock that can be set, for trying things in development. */
export interface MovableClock extends Clock {
  set(at: Date): void;
}

/** Goes on from wherever it was set. */
export function createMovableClock(): MovableClock {
  let ahead = 0;
  return {
    now: () => new Date(Date.now() + ahead),
    set(at) {
      ahead = at.getTime() - Date.now();
    },
  };
}

const UNIT = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
export type Duration = `${number}${keyof typeof UNIT}`;

export function ms(duration: Duration): number {
  const match = /^(\d+(?:\.\d+)?)([smhd])$/.exec(duration);
  if (!match) throw new RangeError(`Not a duration: ${duration}`);
  return Number(match[1]) * UNIT[match[2] as keyof typeof UNIT];
}

/** `plus(now, '30m')`, `plus(now, '-48h')`. */
export function plus(at: Date, duration: Duration | `-${Duration}`): Date {
  const back = duration.startsWith('-');
  const amount = ms((back ? duration.slice(1) : duration) as Duration);
  return new Date(at.getTime() + (back ? -amount : amount));
}

/** A time from a phone. One whose clock runs ahead must not pin its person to the future. */
export const phoneTime = (at: Date, now: Date) => (at > plus(now, '2m') ? now : at);

export const earlier = (a: Date, b: Date) => (a <= b ? a : b);
export const later = (a: Date, b: Date) => (a >= b ? a : b);

const formats = new Map<string, Intl.DateTimeFormat>();

function wallClock(timezone: string): Intl.DateTimeFormat {
  let format = formats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formats.set(timezone, format);
  }
  return format;
}

export function isTimezone(name: string): boolean {
  try {
    wallClock(name);
    return true;
  } catch {
    return false;
  }
}

function parts(at: Date, timezone: string) {
  const found = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const { type, value } of wallClock(timezone).formatToParts(at)) {
    if (type in found) found[type as keyof typeof found] = Number(value);
  }
  return found;
}

const two = (n: number) => String(n).padStart(2, '0');

export function localDay(at: Date, timezone: string): string {
  const p = parts(at, timezone);
  return `${String(p.year).padStart(4, '0')}-${two(p.month)}-${two(p.day)}`;
}

export function localTime(at: Date, timezone: string): string {
  const p = parts(at, timezone);
  return `${two(p.hour)}:${two(p.minute)}`;
}

function offsetMs(at: number, timezone: string): number {
  const p = parts(new Date(at), timezone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}

/**
 * The moment when the wall clock in `timezone` shows this day and time. A time that is skipped when the clocks go
 * forward becomes the same distance after the jump; a time that happens twice is the first one.
 */
export function momentOf(day: string, time: string, timezone: string): Date {
  const wall = Date.parse(`${day}T${time}:00.000Z`);
  if (Number.isNaN(wall)) throw new RangeError(`Not a day and time: ${day} ${time}`);
  const before = offsetMs(wall - UNIT.d, timezone);
  const after = offsetMs(wall + UNIT.d, timezone);
  const candidates = [wall - before, wall - after].sort((a, b) => a - b);
  const exact = candidates.find((t) => t + offsetMs(t, timezone) === wall);
  return new Date(exact ?? wall - before);
}

export const startOfDay = (day: string, timezone: string) => momentOf(day, '00:00', timezone);

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + count * UNIT.d).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`, negative when `b` is earlier. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / UNIT.d);

/** 1 is Monday, 7 is Sunday. */
export const weekday = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay() || 7;
