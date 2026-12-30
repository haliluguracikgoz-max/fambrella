// What everybody does, minute by minute. The same date always gives the same day, so a family that is started again
// simply goes on where it was.

import { shift } from '../lib/geo.mjs';
import { addDays, dayOf, momentOf, ms, weekday } from '../lib/time.mjs';
import { journey, Ride, spot } from './tracks.mjs';

export const ZONE = 'Europe/Istanbul';

const NIGHT = ['23:15', 'sleep'];

/**
 * A line with four words says when somebody leaves, where to, by what means and what for. A line with two words says what
 * comes next in the same place. `week` names the page for each day from Monday to Sunday; a page with the name of an
 * occasion, or with a date, takes its place.
 */
export const DIARIES = {
  ayse: {
    lives: 'home',
    pace: 1,
    week: ['shopping', 'office', 'kuzguncuk', 'office', 'shopping', 'saturday', 'sunday'],
    office: [
      ['06:45', 'breakfast'], ['08:34', 'office', 'walk', 'work'], ['12:30', 'market', 'walk', 'lunch'],
      ['13:15', 'office', 'walk', 'work'], ['17:50', 'home', 'walk', 'cooking'], ['19:15', 'dinner'],
      ['20:15', 'evening'], NIGHT,
    ],
    shopping: [
      ['06:45', 'breakfast'], ['08:34', 'office', 'walk', 'work'], ['12:30', 'market', 'walk', 'lunch'],
      ['13:15', 'office', 'walk', 'work'], ['17:45', 'market', 'walk', 'shopping'], ['18:25', 'home', 'walk', 'cooking'],
      ['19:30', 'dinner'], ['20:30', 'evening'], NIGHT,
    ],
    kuzguncuk: [
      ['06:45', 'breakfast'], ['08:34', 'office', 'walk', 'work'], ['12:30', 'market', 'walk', 'lunch'],
      ['13:15', 'office', 'walk', 'work'], ['17:20', 'home', 'walk', 'rest'], ['18:20', 'kuzguncuk', 'car', 'dinner'],
      ['22:05', 'home', 'car', 'evening'], ['23:20', 'sleep'],
    ],
    dentist: [
      ['06:45', 'breakfast'], ['08:34', 'office', 'walk', 'work'], ['12:30', 'market', 'walk', 'lunch'],
      ['13:15', 'office', 'walk', 'work'], ['15:00', 'primary', 'walk', 'waiting'],
      ['15:20', 'bahariye', 'walk', 'dentist'], ['16:25', 'home', 'walk', 'rest'],
      ['18:20', 'kuzguncuk', 'car', 'dinner'], ['22:05', 'home', 'car', 'evening'], ['23:20', 'sleep'],
    ],
    match: [
      ['08:30', 'breakfast'], ['10:20', 'court', 'walk', 'match'], ['12:20', 'home', 'walk', 'lunch'], ['14:30', 'rest'],
      ['19:30', 'dinner'], ['20:30', 'evening'], ['23:45', 'sleep'],
    ],
    saturday: [
      ['08:45', 'breakfast'], ['11:00', 'market', 'walk', 'shopping'], ['12:45', 'home', 'walk', 'lunch'],
      ['14:30', 'rest'], ['19:30', 'dinner'], ['20:30', 'evening'], ['23:45', 'sleep'],
    ],
    sunday: [
      ['09:15', 'breakfast'], ['11:30', 'housework'], ['15:00', 'shore', 'walk', 'walk'],
      ['16:10', 'home', 'walk', 'rest'], ['19:00', 'dinner'], ['20:00', 'evening'], NIGHT,
    ],
    '12-31': [
      ['06:45', 'breakfast'], ['08:34', 'office', 'walk', 'work'], ['12:30', 'market', 'walk', 'lunch'],
      ['13:15', 'office', 'walk', 'work'], ['16:30', 'market', 'walk', 'shopping'], ['17:20', 'home', 'walk', 'cooking'],
      ['20:00', 'party'],
    ],
    '01-01': [
      ['00:45', 'sleep'], ['10:00', 'breakfast'], ['12:00', 'rest'], ['16:15', 'shore', 'walk', 'walk'],
      ['17:10', 'home', 'walk', 'rest'], ['19:00', 'dinner'], ['20:00', 'evening'], NIGHT,
    ],
  },

  mehmet: {
    lives: 'home',
    pace: 1.1,
    week: ['late', 'work', 'kuzguncuk', 'work', 'late', 'saturday', 'sunday'],
    work: [
      ['06:50', 'breakfast'], ['07:40', 'work', 'ferry', 'work'], ['12:30', 'karakoy', 'walk', 'lunch'],
      ['13:15', 'work', 'walk', 'work'], ['17:20', 'home', 'ferry', 'rest'], ['19:15', 'dinner'], ['20:15', 'evening'],
      ['23:30', 'sleep'],
    ],
    late: [
      ['06:50', 'breakfast'], ['07:40', 'work', 'ferry', 'work'], ['12:30', 'karakoy', 'walk', 'lunch'],
      ['13:15', 'work', 'walk', 'work'], ['17:55', 'home', 'ferry', 'rest'], ['19:30', 'dinner'], ['20:30', 'evening'],
      ['23:30', 'sleep'],
    ],
    kuzguncuk: [
      ['06:50', 'breakfast'], ['07:40', 'work', 'ferry', 'work'], ['12:30', 'karakoy', 'walk', 'lunch'],
      ['13:15', 'work', 'walk', 'work'], ['18:15', 'kuzguncuk', 'ferry', 'dinner'], ['22:05', 'home', 'car', 'evening'],
      ['23:30', 'sleep'],
    ],
    match: [
      ['08:30', 'breakfast'], ['10:20', 'court', 'walk', 'match'], ['12:20', 'home', 'walk', 'lunch'], ['14:00', 'rest'],
      ['16:00', 'market', 'walk', 'shopping'], ['17:15', 'home', 'walk', 'rest'], ['19:30', 'dinner'],
      ['20:30', 'evening'], ['23:45', 'sleep'],
    ],
    saturday: [
      ['08:45', 'breakfast'], ['11:00', 'market', 'walk', 'shopping'], ['12:45', 'home', 'walk', 'lunch'],
      ['14:30', 'housework'], ['17:00', 'rest'], ['19:30', 'dinner'], ['20:30', 'evening'], ['23:45', 'sleep'],
    ],
    sunday: [
      ['09:15', 'breakfast'], ['11:30', 'rest'], ['15:00', 'shore', 'walk', 'walk'], ['16:10', 'home', 'walk', 'rest'],
      ['19:00', 'dinner'], ['20:00', 'evening'], NIGHT,
    ],
    '12-31': [
      ['06:50', 'breakfast'], ['07:40', 'work', 'ferry', 'work'], ['12:30', 'karakoy', 'walk', 'lunch'],
      ['13:15', 'work', 'walk', 'work'], ['16:40', 'home', 'ferry', 'rest'], ['18:20', 'kuzguncuk', 'car', 'rest'],
      ['19:00', 'home', 'car', 'party'],
    ],
    '01-01': [
      ['01:00', 'sleep'], ['10:00', 'breakfast'], ['14:00', 'kuzguncuk', 'car', 'tea'], ['15:15', 'home', 'car', 'rest'],
      ['19:00', 'dinner'], ['20:00', 'evening'], NIGHT,
    ],
  },

  zeynep: {
    lives: 'home',
    pace: 1.05,
    pupil: true,
    week: ['library', 'volleyball', 'kuzguncuk', 'volleyball', 'library', 'saturday', 'sunday'],
    library: [
      ['07:10', 'breakfast'], ['08:18', 'school', 'walk', 'class'], ['10:20', 'break'], ['10:35', 'class'],
      ['12:15', 'lunch'], ['13:05', 'class'], ['15:40', 'library', 'walk', 'homework'], ['17:40', 'home', 'walk', 'rest'],
      ['19:30', 'dinner'], ['20:30', 'homework'], ['22:00', 'evening'], ['23:20', 'sleep'],
    ],
    volleyball: [
      ['07:10', 'breakfast'], ['08:18', 'school', 'walk', 'class'], ['10:20', 'break'], ['10:35', 'class'],
      ['12:15', 'lunch'], ['13:05', 'class'], ['15:40', 'home', 'walk', 'rest'], ['16:12', 'court', 'walk', 'volleyball'],
      ['18:05', 'home', 'walk', 'rest'], ['19:15', 'dinner'], ['20:15', 'homework'], ['22:00', 'evening'],
      ['23:20', 'sleep'],
    ],
    kuzguncuk: [
      ['07:10', 'breakfast'], ['08:18', 'school', 'walk', 'class'], ['10:20', 'break'], ['10:35', 'class'],
      ['12:15', 'lunch'], ['13:05', 'class'], ['15:40', 'home', 'walk', 'homework'],
      ['18:20', 'kuzguncuk', 'car', 'dinner'], ['22:05', 'home', 'car', 'evening'], ['23:20', 'sleep'],
    ],
    saturday: [
      ['10:00', 'breakfast'], ['11:00', 'rest'], ['13:30', 'bahariye', 'walk', 'friends'],
      ['18:30', 'home', 'walk', 'rest'], ['19:30', 'dinner'], ['20:30', 'evening'], ['23:50', 'sleep'],
    ],
    sunday: [
      ['10:15', 'breakfast'], ['13:00', 'library', 'walk', 'homework'], ['17:00', 'home', 'walk', 'rest'],
      ['19:00', 'dinner'], ['20:00', 'homework'], ['23:00', 'sleep'],
    ],
    '12-31': [
      ['07:10', 'breakfast'], ['08:18', 'school', 'walk', 'class'], ['10:20', 'break'], ['10:35', 'class'],
      ['12:15', 'lunch'], ['13:05', 'class'], ['15:40', 'bahariye', 'walk', 'friends'], ['17:45', 'home', 'walk', 'rest'],
      ['20:00', 'party'],
    ],
    '01-01': [
      ['01:30', 'sleep'], ['11:00', 'breakfast'], ['12:30', 'rest'], ['19:00', 'dinner'], ['20:00', 'homework'],
      ['23:00', 'sleep'],
    ],
  },

  can: {
    lives: 'home',
    pace: 1,
    pupil: true,
    week: ['basketball', 'homework', 'kuzguncuk', 'homework', 'basketball', 'saturday', 'sunday'],
    basketball: [
      ['07:15', 'breakfast'], ['08:20', 'primary', 'walk', 'class'], ['12:00', 'lunch'], ['12:45', 'class'],
      ['15:00', 'park', 'walk', 'basketball'], ['17:00', 'home', 'walk', 'homework'], ['19:30', 'dinner'],
      ['20:30', 'games'], ['22:20', 'sleep'],
    ],
    homework: [
      ['07:15', 'breakfast'], ['08:20', 'primary', 'walk', 'class'], ['12:00', 'lunch'], ['12:45', 'class'],
      ['15:00', 'home', 'walk', 'games'], ['17:00', 'homework'], ['19:15', 'dinner'], ['20:15', 'games'],
      ['22:20', 'sleep'],
    ],
    kuzguncuk: [
      ['07:15', 'breakfast'], ['08:20', 'primary', 'walk', 'class'], ['12:00', 'lunch'], ['12:45', 'class'],
      ['15:00', 'home', 'walk', 'homework'], ['18:20', 'kuzguncuk', 'car', 'dinner'], ['22:05', 'home', 'car', 'rest'],
      ['22:50', 'sleep'],
    ],
    dentist: [
      ['07:15', 'breakfast'], ['08:20', 'primary', 'walk', 'class'], ['12:00', 'lunch'], ['12:45', 'class'],
      ['15:00', 'waiting'], ['15:20', 'bahariye', 'walk', 'dentist'], ['16:25', 'home', 'walk', 'rest'],
      ['18:20', 'kuzguncuk', 'car', 'dinner'], ['22:05', 'home', 'car', 'rest'], ['22:50', 'sleep'],
    ],
    match: [
      ['08:30', 'breakfast'], ['10:20', 'court', 'walk', 'match'], ['12:20', 'home', 'walk', 'lunch'], ['14:30', 'games'],
      ['19:30', 'dinner'], ['20:30', 'games'], ['22:45', 'sleep'],
    ],
    saturday: [
      ['09:15', 'breakfast'], ['11:00', 'park', 'walk', 'basketball'], ['13:00', 'home', 'walk', 'lunch'],
      ['15:00', 'games'], ['19:30', 'dinner'], ['20:30', 'games'], ['22:45', 'sleep'],
    ],
    sunday: [
      ['09:30', 'breakfast'], ['11:30', 'games'], ['15:00', 'shore', 'walk', 'walk'],
      ['16:10', 'home', 'walk', 'homework'], ['19:00', 'dinner'], ['20:00', 'games'], ['22:15', 'sleep'],
    ],
    '12-31': [
      ['07:15', 'breakfast'], ['08:20', 'primary', 'walk', 'class'], ['12:00', 'lunch'], ['12:45', 'class'],
      ['15:00', 'home', 'walk', 'games'], ['20:00', 'party'],
    ],
    '01-01': [
      ['01:00', 'sleep'], ['10:30', 'breakfast'], ['12:00', 'games'], ['16:15', 'shore', 'walk', 'walk'],
      ['17:10', 'home', 'walk', 'homework'], ['19:00', 'dinner'], ['20:00', 'games'], ['22:15', 'sleep'],
    ],
  },

  nermin: {
    lives: 'kuzguncuk',
    pace: 0.78,
    week: ['grove', 'bazaar', 'dinner', 'grove', 'bazaar', 'saturday', 'sunday'],
    grove: [
      ['07:30', 'breakfast'], ['09:30', 'housework'], ['10:30', 'grove', 'walk', 'walk'],
      ['11:40', 'kuzguncuk', 'walk', 'rest'], ['13:00', 'lunch'], ['14:00', 'rest'], ['16:00', 'housework'],
      ['17:45', 'cooking'], ['19:00', 'dinner'], ['20:00', 'television'], ['22:30', 'sleep'],
    ],
    bazaar: [
      ['07:30', 'breakfast'], ['10:10', 'bazaar', 'bus', 'shopping'], ['11:45', 'kuzguncuk', 'bus', 'rest'],
      ['13:00', 'lunch'], ['14:00', 'rest'], ['16:00', 'housework'], ['17:45', 'cooking'], ['19:00', 'dinner'],
      ['20:00', 'television'], ['22:30', 'sleep'],
    ],
    dinner: [
      ['07:30', 'breakfast'], ['09:30', 'housework'], ['13:00', 'lunch'], ['14:00', 'cooking'], ['18:45', 'dinner'],
      ['22:10', 'television'], ['22:50', 'sleep'],
    ],
    doctor: [
      ['07:30', 'breakfast'], ['10:00', 'doctor', 'bus', 'doctor'], ['11:15', 'bazaar', 'walk', 'shopping'],
      ['12:00', 'kuzguncuk', 'bus', 'rest'], ['13:15', 'lunch'], ['14:15', 'rest'], ['16:00', 'housework'],
      ['17:45', 'cooking'], ['19:00', 'dinner'], ['20:00', 'television'], ['22:30', 'sleep'],
    ],
    saturday: [
      ['07:45', 'breakfast'], ['10:00', 'housework'], ['13:00', 'lunch'], ['14:00', 'rest'], ['15:30', 'guests'],
      ['17:45', 'cooking'], ['19:00', 'dinner'], ['20:00', 'television'], ['22:30', 'sleep'],
    ],
    sunday: [
      ['08:00', 'breakfast'], ['10:45', 'grove', 'walk', 'walk'], ['12:00', 'kuzguncuk', 'walk', 'lunch'],
      ['14:00', 'rest'], ['16:00', 'housework'], ['17:45', 'cooking'], ['19:00', 'dinner'], ['20:00', 'television'],
      ['22:30', 'sleep'],
    ],
    '12-31': [
      ['07:30', 'breakfast'], ['10:00', 'cooking'], ['13:00', 'lunch'], ['14:00', 'cooking'], ['17:30', 'rest'],
      ['19:00', 'home', 'car', 'party'],
    ],
    '01-01': [
      ['00:30', 'sleep'], ['09:30', 'breakfast'], ['14:00', 'kuzguncuk', 'car', 'tea'], ['17:45', 'cooking'],
      ['19:00', 'dinner'], ['20:00', 'television'], ['22:30', 'sleep'],
    ],
  },

  kemal: {
    lives: 'kuzguncuk',
    pace: 0.78,
    week: ['tea', 'backgammon', 'dinner', 'karakoy', 'backgammon', 'tea', 'sunday'],
    tea: [
      ['07:00', 'breakfast'], ['08:00', 'newspaper'], ['09:45', 'tea', 'walk', 'tea'],
      ['12:00', 'kuzguncuk', 'walk', 'lunch'], ['14:00', 'rest'], ['16:00', 'newspaper'], ['19:00', 'dinner'],
      ['20:00', 'television'], ['22:45', 'sleep'],
    ],
    backgammon: [
      ['07:00', 'breakfast'], ['08:00', 'newspaper'], ['09:45', 'tea', 'walk', 'tea'],
      ['12:00', 'kuzguncuk', 'walk', 'lunch'], ['14:00', 'rest'], ['16:00', 'tea', 'walk', 'backgammon'],
      ['17:45', 'kuzguncuk', 'walk', 'rest'], ['19:00', 'dinner'], ['20:00', 'television'], ['22:45', 'sleep'],
    ],
    dinner: [
      ['07:00', 'breakfast'], ['08:00', 'newspaper'], ['09:45', 'tea', 'walk', 'tea'],
      ['12:00', 'kuzguncuk', 'walk', 'lunch'], ['14:00', 'rest'], ['16:00', 'newspaper'], ['18:45', 'dinner'],
      ['22:10', 'television'], ['22:50', 'sleep'],
    ],
    karakoy: [
      ['07:00', 'breakfast'], ['08:00', 'newspaper'], ['11:15', 'karakoy', 'ferry', 'lunch'],
      ['13:15', 'kuzguncuk', 'ferry', 'rest'], ['16:00', 'newspaper'], ['19:00', 'dinner'], ['20:00', 'television'],
      ['22:45', 'sleep'],
    ],
    sunday: [
      ['08:00', 'breakfast'], ['09:00', 'newspaper'], ['10:45', 'grove', 'walk', 'walk'],
      ['12:00', 'kuzguncuk', 'walk', 'lunch'], ['14:00', 'rest'], ['16:00', 'newspaper'], ['19:00', 'dinner'],
      ['20:00', 'television'], ['22:45', 'sleep'],
    ],
    '12-31': [
      ['07:15', 'rest'], ['08:00', 'doctor', 'bus', 'blood test'], ['09:10', 'kuzguncuk', 'bus', 'breakfast'],
      ['10:30', 'newspaper'], ['13:00', 'lunch'], ['14:00', 'rest'], ['19:00', 'home', 'car', 'party'],
    ],
    '01-01': [
      ['00:30', 'sleep'], ['09:30', 'breakfast'], ['14:00', 'kuzguncuk', 'car', 'tea'], ['16:00', 'newspaper'],
      ['19:00', 'dinner'], ['20:00', 'television'], ['22:45', 'sleep'],
    ],
  },
};

export const NAMES = Object.keys(DIARIES);

/** What does not come round every week. The calendar of the family knows the same days. */
const OCCASIONS = {
  dentist: { weekday: 3, every: 4, turn: 2 },
  doctor: { weekday: 1, every: 4, turn: 3 },
  match: { weekday: 6, every: 2, turn: 0 },
};

const HOLIDAYS = ['01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-29'];
const NO_SCHOOL = [['01-18', '01-31'], ['06-20', '09-06']];

const FERRY = { every: 20, at: 10 }; // minutes: at 10, 30 and 50 past the hour
const BUS = { every: 8, at: 0 };

const dates = new Map();

/** The day in Istanbul. It is asked for so often that every hour is worth remembering. */
function dateOf(at) {
  const hour = Math.floor(at / ms('1 h'));
  if (dates.size > 2000) dates.clear();
  if (!dates.has(hour)) dates.set(hour, dayOf(at, ZONE));
  return dates.get(hour);
}

/** Between 0 and 1, always the same for the same words. */
export function chance(...words) {
  let hash = 0x811c9dc5;
  for (const letter of words.join('|')) hash = Math.imul(hash ^ letter.codePointAt(0), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32;
}

/** Weeks since a Monday long ago. */
export const week = (day) => Math.floor((Date.parse(`${day}T12:00:00.000Z`) / ms('1 d') + 3) / 7);
const between = (date, [from, to]) => date >= from && date <= to;

/** Whether this occasion falls on this day. */
export function happens(occasion, day) {
  const { weekday: wanted, every, turn } = OCCASIONS[occasion];
  const date = day.slice(5);
  return weekday(day) === wanted && week(day) % every === turn && !HOLIDAYS.includes(date) && date !== '12-31';
}

/** What the page of this day is called. */
export function pageOf(who, day) {
  const diary = DIARIES[who];
  const date = day.slice(5);
  if (diary[date]) return date;
  const occasion = Object.keys(OCCASIONS).find((name) => diary[name] && happens(name, day));
  if (occasion) return occasion;
  const free = HOLIDAYS.includes(date) || (diary.pupil && NO_SCHOOL.some((time) => between(date, time)));
  return free ? 'sunday' : diary.week[weekday(day) - 1];
}

const page = (who, day) => DIARIES[who][pageOf(who, day)];
const moves = (line) => line.length > 2;

/** Where somebody lies down on this day. */
function bed(who, day) {
  for (let back = 0; back < 7; back++) {
    const last = page(who, addDays(day, -back)).findLast(moves);
    if (last) return last[1];
  }
  return DIARIES[who].lives;
}

/** A few minutes earlier or later than planned, but the same for all who do the same. */
const drift = (day, line) => (chance(day, ...line.slice(0, 3)) - 0.5) * ms('8 min');

/** Whoever sets out together walks together, as fast as the slowest. */
const paceOf = (who, day, line) => Math.min(...NAMES
  .filter((name) => name === who || page(name, day).some((other) => other.slice(0, 3).join() === line.slice(0, 3).join()))
  .map((name) => DIARIES[name].pace));

function departure({ every, at }, now) {
  const step = ms(`${every} min`);
  return Math.ceil((now - ms(`${at} min`)) / step) * step + ms(`${at} min`);
}

/** The pieces of a way from one place to another, with the waiting for bus and ferry. */
export function travel({ from, to, by, at, pace = 1 }) {
  const pieces = [];
  for (const leg of journey(from, to, by) ?? []) {
    const timetable = { bus: BUS, ferry: FERRY }[leg.by];
    if (timetable) {
      const leaves = departure(timetable, at);
      if (leaves > at) pieces.push({ from: at, to: leaves, place: leg.from, doing: 'waiting', goal: to });
      at = leaves;
    }
    const ride = new Ride(leg, pace);
    const arrives = at + Math.round(ride.seconds * 1000);
    pieces.push({ from: at, to: arrives, ride, by: leg.by, doing: 'on the way', goal: to });
    at = arrives;
  }
  return pieces;
}

const known = new Map();

/** The whole day of somebody in pieces without gaps, each at a place or on a way. */
export function piecesOf(who, day) {
  const key = `${who} ${day}`;
  if (known.has(key)) return known.get(key);
  if (known.size > 200) known.clear();
  const yesterday = addDays(day, -1);
  const pieces = [];
  let at = momentOf(day, '00:00', ZONE);
  let place = bed(who, yesterday);
  let doing = page(who, yesterday).at(-1).at(-1);
  const stay = (until) => until > at && pieces.push({ from: at, to: until, place, doing });
  for (const line of page(who, day)) {
    const leaves = Math.max(at, momentOf(day, line[0], ZONE) + drift(day, line));
    stay(leaves);
    at = leaves;
    if (moves(line)) {
      const way = travel({ from: place, to: line[1], by: line[2], at, pace: paceOf(who, day, line) });
      pieces.push(...way);
      at = way.at(-1)?.to ?? at;
      place = line[1];
    }
    doing = line.at(-1);
  }
  stay(momentOf(addDays(day, 1), '00:00', ZONE));
  known.set(key, pieces);
  return pieces;
}

/** The piece of the diary for this moment. */
export const pieceAt = (who, at) => piecesOf(who, dateOf(at)).findLast((piece) => piece.from <= at);

/** How far the phone is wrong, in metres: little under the open sky, more in houses, most between high ones and at sea. */
const ERROR = {
  home: 8, kuzguncuk: 8, school: 11, primary: 11, court: 11, library: 9, doctor: 12, bahariye: 13, office: 15, work: 16,
  market: 14, bazaar: 13, park: 5, shore: 5, grove: 6, tea: 5, kadikoy: 7, karakoy: 9, uskudar: 7, stop: 9,
  walk: 5, bus: 7, car: 5, ferry: 10,
};

/** How far somebody strolls about while staying somewhere. */
const STROLL = { shopping: 45, walk: 55, basketball: 20, volleyball: 12 };

/** Between -1 and 1, wandering slowly from one value to the next. */
function wander(seed, at, period) {
  const steps = at / period;
  const before = Math.floor(steps);
  const part = steps - before;
  const [a, b] = [chance(seed, before), chance(seed, before + 1)];
  return (a + (b - a) * part * part * (3 - 2 * part)) * 2 - 1;
}

const around = (at, spotted, who, { metres, period, seed }) => shift(
  spotted, metres * wander(`${who} ${seed} north`, at, ms(period)), metres * wander(`${who} ${seed} east`, at, ms(period)),
);

/** What the phone of somebody measures during a piece. */
export function measure(who, piece, at) {
  const error = ERROR[piece.by ?? piece.place];
  const accuracy = Math.round(error * 1.4 + 4 + 3 * wander(`${who} accuracy`, at, ms('10 min')));
  if (piece.ride) {
    const { speed, heading, ...point } = piece.ride.at((at - piece.from) / 1000);
    return {
      ...around(at, point, who, { metres: error, period: '2 min', seed: 'way' }), accuracy,
      motion: piece.by === 'walk' ? 'walking' : 'vehicle', speed: Number(speed.toFixed(1)), heading: Math.round(heading),
    };
  }
  const still = around(at, spot(piece.place), who, { metres: error, period: '25 min', seed: 'rest' });
  const stroll = STROLL[piece.doing];
  if (!stroll) return { ...still, accuracy, motion: 'still', speed: 0, heading: null };
  // comes back to the spot itself at both ends, where the ways begin
  const inside = Math.min(1, (at - piece.from) / ms('4 min'), (piece.to - at) / ms('4 min'));
  return {
    ...around(at, still, who, { metres: stroll * inside, period: '5 min', seed: 'stroll' }), accuracy,
    motion: 'walking', speed: 0.4, heading: null,
  };
}

/** What a piece says besides the position. */
export const purpose = ({ place = null, goal = null, by = null, doing }) => ({ place, goal, by, doing });

/** Where somebody is according to the diary, how they move and what they do. */
export function whereabouts(who, at) {
  const piece = pieceAt(who, at);
  return { ...measure(who, piece, at), ...purpose(piece) };
}

/** When somebody next leaves the place where they are, or arrives on the way there. */
export function changesAt(who, at) {
  const { to } = pieceAt(who, at);
  const next = pieceAt(who, to);
  return next.place && next.place === pieceAt(who, at).place ? changesAt(who, to) : to;
}

/** How a phone loses its charge, in percent an hour. */
const DRAIN = { ayse: 4.6, mehmet: 4.3, zeynep: 5.6, can: 6.2, nermin: 2.6, kemal: 2.9 };
const SAVES = { sleep: 0.15, class: 0.35, work: 0.8, games: 1.4 };
const CHARGE = 48;

/** Can now and then goes to sleep without plugging it in, never twice in a row. */
const forgets = (who, day) => (
  who === 'can' && weekday(day) % 2 === 0 && chance('charger', week(day), weekday(day) >> 1) < 0.6
);

function charges(who, { from, place, doing }) {
  const morning = dateOf(from + ms('6 h')); // the evening belongs to the morning after it
  if (doing === 'sleep') return !forgets(who, addDays(morning, -1));
  // whoever forgot it does it after coming home
  const home = place === DIARIES[who].lives && ['homework', 'games', 'rest'].includes(doing);
  return home && forgets(who, addDays(dateOf(from), -1));
}

/** Below 20 % the phone saves, and its owner too. */
function use(pct, amount) {
  const normal = Math.min(amount, Math.max(0, pct - 20));
  return Math.max(2, pct - normal - (amount - normal) * 0.3);
}

/** What the battery shows, going on from a known level or from three days back, which comes to the same. */
export function battery(who, at, { since = at - ms('3 d'), pct = 60 } = {}) {
  let charging = false;
  for (let day = dateOf(since); day <= dateOf(at); day = addDays(day, 1)) {
    for (const piece of piecesOf(who, day)) {
      const hours = (Math.min(piece.to, at) - Math.max(piece.from, since)) / ms('1 h');
      if (hours <= 0) continue;
      charging = charges(who, piece);
      pct = charging ? Math.min(100, pct + CHARGE * hours) : use(pct, DRAIN[who] * (SAVES[piece.doing] ?? 1) * hours);
    }
  }
  return { pct: Math.round(pct), charging };
}
