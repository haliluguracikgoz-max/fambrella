// Durations, days and the one clock that all virtual phones of a run share.

const UNIT = { ms: 1, s: 1000, min: 60_000, h: 3_600_000, d: 86_400_000 };

/** `ms('10 min')`, `ms('4 h')`, `ms('1.5 s')`. A number stays what it is. */
export function ms(duration) {
  if (typeof duration === 'number') return duration;
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|min|h|d)$/.exec(duration);
  if (!match) throw new RangeError(`Not a duration: ${duration}`);
  return Number(match[1]) * UNIT[match[2]];
}

export const sleep = (duration) => new Promise((done) => setTimeout(done, ms(duration)));
export const iso = (at) => new Date(at).toISOString();

const formats = new Map();

function wallClock(at, zone) {
  if (!formats.has(zone)) {
    const two = '2-digit';
    formats.set(zone, new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: two, day: two, hour: two, minute: two, second: two,
    }));
  }
  return Object.fromEntries(formats.get(zone).formatToParts(at).map(({ type, value }) => [type, value]));
}

/** `2026-12-30` */
export function dayOf(at, zone) {
  const { year, month, day } = wallClock(at, zone);
  return `${year}-${month}-${day}`;
}

/** `09:05` */
export function timeOf(at, zone) {
  const { hour, minute } = wallClock(at, zone);
  return `${hour}:${minute}`;
}

/** The moment at which the clocks in this zone show this day and time. */
export function momentOf(day, time, zone) {
  const wanted = Date.parse(`${day}T${time.length === 5 ? `${time}:00` : time}.000Z`);
  let at = wanted;
  for (let round = 0; round < 2; round++) { // twice, because the first guess may lie on the other side of a clock change
    const { year, month, day: d, hour, minute, second } = wallClock(at, zone);
    at += wanted - Date.parse(`${year}-${month}-${d}T${hour}:${minute}:${second}.000Z`);
  }
  return at;
}

export const addDays = (day, count) => iso(Date.parse(`${day}T12:00:00.000Z`) + count * UNIT.d).slice(0, 10);

/** 1 Monday to 7 Sunday. */
export const weekday = (day) => new Date(`${day}T12:00:00.000Z`).getUTCDay() || 7;

/** The time of the server. When a test moves its clock, all phones move along. */
export class World {
  phones = new Set();
  #ahead = 0;
  #dev;

  /** `movable`: whether the clock of this server may be moved, or time has to go by. */
  constructor({ dev = null, zone = 'Europe/Istanbul', movable = dev !== null } = {}) {
    this.#dev = dev;
    this.zone = zone;
    this.movable = movable;
  }

  now() {
    return Date.now() + this.#ahead;
  }

  /** `iso('10 min')` is ten minutes ago. */
  iso(ago = 0) {
    return iso(this.now() - ms(ago));
  }

  /** `later('10 min')` is ten minutes from now. */
  later(duration) {
    return iso(this.now() + ms(duration));
  }

  today(days = 0) {
    return addDays(dayOf(this.now(), this.zone), days);
  }

  /** Takes over the clock of the server. */
  async meet() {
    this.#ahead = (await this.#dev.clock()) - Date.now();
  }

  /** Begins at another moment, for an empty database. */
  async start(at) {
    this.#ahead = (await this.#dev.setClock(at)) - Date.now();
  }

  /** Time goes by, and the phones live on meanwhile: a sign of life every 15 minutes, reminders on time. */
  async pass(duration, { step = '15 min' } = {}) {
    for (let left = ms(duration); left > 0;) {
      const part = Math.min(left, ms(step));
      this.#ahead = (await this.#dev.advance(part)) - Date.now();
      left -= part;
      await Promise.all([...this.phones].map((phone) => phone.tick()));
    }
  }

  /** Something takes this long, and nobody minds how it goes by. */
  wait(duration) {
    return this.movable ? this.pass(duration) : sleep(duration);
  }

  /** On to the next moment at which the clocks on the wall show this time. */
  async until(time, options) {
    let at = momentOf(this.today(), time, this.zone);
    if (at <= this.now()) at = momentOf(this.today(1), time, this.zone);
    await this.pass(at - this.now(), options);
  }
}
