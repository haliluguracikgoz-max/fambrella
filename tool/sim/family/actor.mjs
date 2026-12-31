// One member of the family: where this one is, by the diary or on another way, and what this one does with the phone.

import { randomUUID } from 'node:crypto';
import { distance } from '../lib/geo.mjs';
import { CAST } from '../lib/people.mjs';
import { addDays, dayOf, iso, ms } from '../lib/time.mjs';
import { ELSEWHERE, QUICK_REPLIES } from './content.mjs';
import { battery, DIARIES, measure, pieceAt, piecesOf, purpose, travel, ZONE } from './days.mjs';
import { spot } from './tracks.mjs';

const DRIVERS = ['ayse', 'mehmet'];
const RINGER = { class: 'silent', doctor: 'silent', dentist: 'silent', work: 'vibrate', homework: 'vibrate' };
const LOOK = ms('10 s'); //    how often a phone on the move looks whether a position is due
const KEEPS = ms('24 h'); //   for so long a phone without network keeps what it wants to tell
const SIGNS = ['/device/heartbeat', '/device/locations'];

/** What a phone notes down for tests would grow for weeks here. */
const trim = (list) => list.length > 500 && list.splice(0, 250);

export class Actor {
  person = null; //       with a virtual phone; null while a real phone plays this one
  family = null; //       { id, places }: the ids the server knows it by
  id = null; //           this one's own in the family
  quietSince = null; //   from then on this one neither moves nor reacts
  timer = null; //        a safety timer that ends at home
  script = null; //       how one question will be answered: { id, after, note }
  reading = new Set(); // conversations this one is about to look into
  read = new Map(); //    conversation → the time of the last message seen there
  reminded = new Set(); // doses this one has heard of
  #detour = []; //        pieces that take the place of the diary
  #edges = new WeakMap();
  #talks = new Map();
  #charge = null; //      a level somebody typed: { since, pct }
  #carried = null; //     the moment up to which the phone has been carried
  #rests = false;

  constructor(key) {
    this.key = key;
    this.name = CAST[key].name;
    this.diary = DIARIES[key];
    this.means = DRIVERS.includes(key) ? 'any' : 'ferry';
  }

  get phone() {
    return this.person?.phone ?? null;
  }

  /** Whether this one could do something with the phone now. */
  get able() {
    const { phone } = this;
    return !!phone?.on && !phone.signedOut && !phone.config?.off && this.person.network.online && this.quietSince === null;
  }

  // ------------------------------------------------------------------------------------------------ where, and what for

  /** What this one is doing at a moment: a piece of a detour or of the diary. */
  piece(at) {
    return this.#detour.findLast(({ from, to }) => from <= at && at < to) ?? pieceAt(this.key, at);
  }

  /** `{ lat, lng, accuracy, motion, speed, heading, place, goal, doing, by }` */
  whereabouts(at) {
    const moment = this.quietSince ?? at;
    const piece = this.piece(moment);
    const here = measure(this.key, piece, moment);
    if (this.quietSince !== null) Object.assign(here, { motion: 'still', speed: 0, heading: null });
    return { ...here, ...purpose(piece) };
  }

  /** The pieces between two moments, also where a detour begins in the middle of one. */
  * #pieces(from, until) {
    for (let at = from; at < until;) {
      const piece = this.piece(at);
      const to = Math.min(piece.to, this.#detour.find((one) => one.from > at)?.from ?? Infinity);
      yield { piece, from: at, to };
      at = to;
    }
  }

  /** The next moment, perhaps this one, at which a piece fits, or null within two days. */
  next(at, fits) {
    for (const { piece, from } of this.#pieces(at, at + ms('2 d'))) if (fits(piece)) return from;
    return null;
  }

  /** When this one comes home, or null when at home already. */
  homeAt(at) {
    const home = this.next(at, ({ place, goal }) => place === this.diary.lives && !goal);
    return home === at ? null : home;
  }

  /** When the phone owes its next sign of life, one every 15 minutes. */
  nextSign() {
    const { phone } = this;
    if (!phone?.on || phone.paused || phone.signedOut || !this.person.network.online) return Infinity;
    const last = phone.calls.findLast(({ path }) => SIGNS.includes(path));
    return last ? Date.parse(last.at) + ms('15 min') : Infinity;
  }

  /** The next moment that matters to others: a way begins or ends, or leads over the edge of a place. */
  nextStop(at) {
    if (this.quietSince !== null) return Infinity;
    const { place } = this.piece(at);
    for (const { piece, from, to } of this.#pieces(at, at + ms('1 d'))) {
      if (from > at && piece.place !== place) return from;
      const edge = this.#crossings(piece).find((one) => one.at > at);
      if (edge) return edge.at;
      if (!place) return to;
    }
    return at + ms('1 d');
  }

  /** Where a way enters or leaves the places of the family: `[{ at, events: [{ placeId, kind }] }]`. */
  #crossings(piece) {
    if (!piece.ride) return [];
    if (!this.#edges.has(piece)) {
      const places = this.phone?.config?.geofences ?? [];
      const inside = (at) => {
        const here = measure(this.key, piece, at);
        return places.map((place) => distance(here, place) <= place.radiusM);
      };
      const edges = [];
      let before = inside(piece.from);
      for (let at = piece.from + LOOK; at < piece.to; at += LOOK) {
        const now = inside(at);
        const crossed = places.filter((_, i) => now[i] !== before[i]);
        const events = crossed.map((place) => ({ placeId: place.placeId, kind: now[places.indexOf(place)] ? 'enter' : 'exit' }));
        if (events.length) edges.push({ at, events });
        before = now;
      }
      this.#edges.set(piece, edges);
    }
    return this.#edges.get(piece);
  }

  /**
   * Sets out now, stays there for up to two hours and finds back into the diary. Returns when this one arrives, or null
   * when no way leads there.
   */
  go(to, at, { stay = ms('2 h') } = {}) {
    const start = this.#free(at);
    const way = this.#way(start.place, to, start.at);
    if (!way.length && start.place !== to) return null;
    this.#detour = [...start.before, ...way];
    const arrives = way.at(-1)?.to ?? start.at;
    this.#rejoin(to, arrives, stay);
    return arrives;
  }

  /** Is no longer quiet and goes on from this very spot, without a jump. */
  comeBack(at) {
    if (this.quietSince === null) return;
    const start = this.#free(at);
    this.quietSince = null;
    this.#detour = start.before;
    this.#rejoin(start.place, start.at, 0);
  }

  #way(from, to, at) {
    return travel({ from, to, by: this.means, at, pace: this.diary.pace });
  }

  /** Where and when this one can next turn another way: nobody gets off in the middle of the sea. */
  #free(at) {
    const late = this.quietSince === null ? 0 : at - this.quietSince;
    const piece = this.piece(at - late);
    if (!piece.ride) return { place: piece.place, at, before: [] };
    const held = { ...piece, from: piece.from + late, to: piece.to + late };
    return { place: piece.ride.leg.to, at: held.to, before: [held] };
  }

  /** From a place the diary did not foresee to the first stay of the diary that can still be reached. */
  #rejoin(place, at, stay) {
    const rest = (from, to, where) => (to > from ? [{ from, to, place: where, doing: 'rest' }] : []);
    for (const next of this.#stays(at)) {
      const here = next.place === place; // then the diary takes over by itself
      const leaves = here ? at : at + stay;
      const way = here ? [] : this.#way(place, next.place, leaves);
      const arrives = way.at(-1)?.to ?? leaves;
      if (arrives >= next.to) continue;
      this.#detour.push(...rest(at, leaves, place), ...way, ...rest(arrives, next.from, next.place));
      return;
    }
  }

  * #stays(at) {
    for (let day = dayOf(at, ZONE); ; day = addDays(day, 1)) {
      for (const piece of piecesOf(this.key, day)) if (piece.to > at && piece.place && !piece.goal) yield piece;
    }
  }

  // ------------------------------------------------------------------------------------------------ the phone comes along

  /** Brings the phone to this moment. What lies in between is reported with its own times. */
  async carry(now) {
    const since = this.#carried ?? now;
    this.#carried = now;
    const { phone } = this;
    if (!phone?.on) return void (this.#rests = false);
    const { lat, lng, doing, ...how } = this.whereabouts(now);
    phone.battery = this.battery(now);
    phone.ringer = RINGER[doing] ?? 'normal';
    const jump = now - since > ms('45 s');
    if (jump) for (const at of this.#due(since, now)) this.#note(at);
    const still = how.motion === 'still';
    if (still && this.#rests) phone.put({ lat, lng }, how);
    else if (still || jump) await phone.goTo({ lat, lng }, how);
    else await phone.carry({ lat, lng }, how);
    this.#rests = still;
    for (const list of [phone.calls, phone.deliveries, this.person.app.seen]) trim(list);
  }

  /** When a phone would have reported between two moments: every 45 seconds or 75 metres, and once when it comes to rest. */
  * #due(since, now) {
    if (this.quietSince !== null) return;
    let last = null;
    for (const { piece, from, to } of this.#pieces(since, now)) {
      if (measure(this.key, piece, from).motion === 'still') {
        if (last) yield from;
        last = null;
        continue;
      }
      for (let at = from; at < Math.min(to, now); at += LOOK) {
        const here = measure(this.key, piece, at);
        if (last && at - last.at < ms('45 s') && distance(last, here) < 75) continue;
        last = { ...here, at };
        yield at;
      }
    }
  }

  #note(at) {
    const { lat, lng, ...how } = this.whereabouts(at);
    this.phone.put({ lat, lng }, how);
    this.phone.report({ at: iso(at) });
    this.#rests = false;
  }

  /** The phone was away since then, like one without network: tells which places it came by and where it was. */
  async catchUp(since, now) {
    const from = Math.max(since, now - KEEPS);
    const events = [...this.#pieces(from, now)].flatMap(({ piece }) => this.#crossings(piece))
      .filter(({ at }) => at > from && at <= now)
      .flatMap(({ at, events: crossed }) => {
        const { lat, lng, accuracy, motion, speed, heading } = this.whereabouts(at);
        const point = { at: iso(at), lat, lng, accuracy, speed, heading, altitude: null, motion };
        return crossed.map((event) => ({ ...event, at: iso(at), point: { ...point, source: 'geofence', mock: false } }));
      });
    if (events.length) await this.phone.deliver('POST', '/device/geofence', { events });
    this.#carried = from;
    await this.carry(now);
  }

  battery(now) {
    // after three nights on the charger it makes no difference any more
    if (this.#charge && now - this.#charge.since > ms('3 d')) this.#charge = null;
    return battery(this.key, now, this.#charge ?? {});
  }

  /** Shows another level from now on, and drains and charges from there. */
  async batteryAt(pct, now) {
    this.#charge = { since: now, pct };
    await this.phone.batteryAt(pct);
  }

  // ------------------------------------------------------------------------------------------------ what people do in the app

  /** To everybody, or to one member alone. Whoever writes has read what stands above. */
  async say(text, { to = null, id = randomUUID() } = {}) {
    const kind = QUICK_REPLIES[this.key].includes(text) ? 'quick' : 'text';
    const talk = await this.talk(to);
    const above = (await this.person.list('/conversations')).find((one) => one.id === talk);
    if (above?.unread) await this.person.post(`/conversations/${talk}/read`, { messageId: above.last.id });
    return this.person.post(`/conversations/${talk}/messages`, { id, kind, body: text });
  }

  /** The conversation of the whole family, or the one with a single member. */
  async talk(memberId = null) {
    if (!this.#talks.has(memberId)) {
      const talk = memberId
        ? await this.person.post('/conversations', { memberId })
        : (await this.person.list('/conversations')).find(({ kind }) => kind === 'family');
      this.#talks.set(memberId, talk.id);
    }
    return this.#talks.get(memberId);
  }

  ask(memberIds, { id = randomUUID() } = {}) {
    return this.person.post('/checkins', { id, memberIds });
  }

  /** The question on the lock screen that still waits. */
  get question() {
    return [...(this.phone?.shown.values() ?? [])].findLast(({ type }) => type === 'checkin.ask');
  }

  /** Presses "İyiyim" under a question, or writes a line with it in the app. */
  async fine(question, note = null) {
    const { checkinId } = question.data;
    this.phone.shown.delete(question.notify?.tag ?? question.id);
    if (note || this.phone.paused) await this.person.post(`/checkins/${checkinId}/answer`, { answer: 'ok', note });
    else await this.phone.press(question, 'İyiyim');
  }

  /** "İyiyim" before anybody asks. */
  greet(note = null, { id = randomUUID() } = {}) {
    return this.person.post('/ok', { id, note });
  }

  siren(memberIds, message, { id = randomUUID() } = {}) {
    return this.person.post('/sirens', { id, memberIds, message });
  }

  /** Lets others follow on the way to a place. */
  trip(place, followerIds, { id = randomUUID() } = {}) {
    const placeId = this.family.places[place];
    const dest = placeId ? { placeId } : { name: ELSEWHERE[place], ...spot(place) };
    return this.person.post('/trips', { id, dest, followerIds });
  }

  async startTimer(minutes, note, alertIds, { id = randomUUID() } = {}) {
    this.timer = await this.person.post('/timers', { id, minutes, note, alertIds });
  }

  async stopTimer() {
    const { id } = this.timer;
    this.timer = null;
    await this.person.post(`/timers/${id}/done`);
  }

  feel(day, level, note = null) {
    return this.person.put('/mood', { day, level, note });
  }

  /** Whether this one has said already how a day was. */
  async felt(day) {
    return (await this.person.list(`/moods?from=${day}&to=${day}`)).some(({ memberId }) => memberId === this.id);
  }

  /** The own doses of these days, oldest first. */
  async doses(from, to) {
    const items = await this.person.list(`/doses?memberId=${this.id}&from=${from}&to=${to}`);
    return items.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  dose(id, state, at) {
    return this.person.post(`/doses/${id}`, { state, at: iso(at) });
  }

  /** Towards one member or everybody, from now on or for a while. */
  share(memberId, mode, until = null) {
    const path = memberId ? `/shares/${memberId}` : '/shares';
    return this.person.put(path, until ? { temp: { mode, until: iso(until) } } : { mode });
  }

  /** The virtual phone goes. Where this one is and what the diary says stays. */
  dispose() {
    this.person?.dispose();
    this.person = null;
    this.#talks.clear();
    this.#rests = false;
  }
}
