// The family as a whole: founded and furnished once, and found again on every later start.

import { createHash } from 'node:crypto';
import { CAST } from '../lib/people.mjs';
import { addDays, dayOf, iso, momentOf, ms, sleep, timeOf, weekday } from '../lib/time.mjs';
import { Actor } from './actor.mjs';
import * as content from './content.mjs';
import { NAMES, ZONE } from './days.mjs';

const AHEAD = 35; // days for which the calendar is filled in

/** Always the same id for the same words, so that nothing is made twice. */
export function idOf(...words) {
  const bytes = createHash('sha256').update(words.join('|')).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80; // version 8: made in a way of our own
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return bytes.toString('hex', 0, 16).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

export const addressOf = (key) => `${key}@example.com`;

export class Family {
  id = null;
  places = {}; //   name in the content → id
  people; //        name in the diaries → Actor

  constructor(run, { tell = () => {} } = {}) {
    this.run = run;
    this.tell = tell;
    this.people = Object.fromEntries(NAMES.map((key) => [key, Object.assign(new Actor(key), { family: this })]));
  }

  get actors() {
    return Object.values(this.people);
  }

  /** Whoever of the parents has a virtual phone. Both may invite. */
  get host() {
    const parents = [this.people.ayse, this.people.mehmet];
    return parents.find(({ able }) => able) ?? parents.find(({ person }) => person);
  }

  /** Every member the server knows, real people among them. */
  async members() {
    const actor = this.actors.find(({ able }) => able) ?? this.actors.find(({ person }) => person);
    return actor ? (await actor.person.get()).members : [];
  }

  // ------------------------------------------------------------------------------------------------ arriving

  /** On the same phone as ever. Right after another sign-in the server asks for a minute of patience. */
  async signIn(actor) {
    const { name, number } = CAST[actor.key];
    const person = this.run.person({ name, number: number.replaceAll(' ', ''), email: addressOf(actor.key) });
    while (!person.handsets.length) {
      try {
        await person.signIn({ installId: idOf('phone', actor.key), model: content.PEOPLE[actor.key].phone });
      } catch (error) {
        person.handsets.pop()?.dispose();
        if (error.code !== 'rate_limited') throw error;
        this.tell(`${name} can sign in again in ${error.details.retryAfterSec} seconds.`);
        await sleep(`${error.details.retryAfterSec} s`);
      }
    }
    if (!person.app.user.displayName) await person.app.patch('/me', { displayName: name, phone: person.number });
    actor.person = person;
    await this.#findsHome(actor);
  }

  /** Learns from the server which member of the family this is. */
  async #findsHome(actor) {
    const { memberships } = await actor.person.app.get('/me');
    for (const { family, memberId } of memberships) {
      if (this.id ? family.id !== this.id : !(await this.#isOurs(actor, family))) continue;
      this.id = family.id;
      return this.#belongs(actor, memberId);
    }
  }

  /** Somebody may have given it another name since, but it still has the home that we have made. */
  async #isOurs({ person }, { id, name }) {
    if (name === content.FAMILY) return true;
    return (await person.app.get(`/families/${id}/places`)).items.some((place) => place.id === idOf(id, 'place', 'home'));
  }

  #belongs(actor, memberId) {
    actor.id = memberId;
    Object.assign(actor.person, { fid: this.id, id: memberId });
  }

  /**
   * Whether they live here already: `{ since, seen }`, or null. A phone counts as seen as soon as it signs in, so this
   * looks at the others while only one of them has.
   */
  async look() {
    const { ayse, mehmet } = this.people;
    for (const parent of [ayse, mehmet]) if (!this.id) await this.signIn(parent);
    if (!this.id) return null;
    const others = this.actors.filter(({ person }) => !person);
    const members = await this.members();
    await this.#allSignIn();
    const lastSeen = ({ id }) => Date.parse(members.find((one) => one.id === id)?.presence?.lastSeenAt ?? 0);
    return {
      since: Math.min(...members.map(({ joinedAt }) => Date.parse(joinedAt))),
      seen: Math.max(0, ...others.map(lastSeen)),
    };
  }

  #allSignIn() {
    return Promise.all(this.actors.filter(({ person }) => !person).map((actor) => this.signIn(actor)));
  }

  /** Everybody signs in, and whoever is not in the family yet is invited. */
  async gather() {
    await this.#allSignIn();
    const { ayse } = this.people;
    if (!this.id) {
      this.id = (await ayse.person.found(content.FAMILY)).id;
      this.#belongs(ayse, ayse.person.id);
    }
    const host = this.actors.find(({ id, key }) => id && ['ayse', 'mehmet'].includes(key));
    for (const actor of this.actors.filter(({ id }) => !id)) {
      const { role, relation } = content.PEOPLE[actor.key];
      const parent = ['owner', 'admin'].includes(role);
      const { code } = await host.person.invite(parent ? 'adult' : role, relation ? { relation } : {});
      await actor.person.join(code);
      this.#belongs(actor, actor.person.id);
      if (parent) await host.person.patch(`/members/${actor.id}`, { role: 'admin' });
    }
    await Promise.all(this.actors.map((actor) => this.#knows(actor)));
    const places = await ayse.person.list('/places');
    for (const place of Object.keys(content.PLACES)) {
      const id = idOf(this.id, 'place', place);
      if (places.some((one) => one.id === id)) this.places[place] = id;
    }
  }

  /** The phone has heard that its owner is in this family. */
  async #knows({ phone }) {
    await phone.fetchConfig();
    const isHere = ({ owner }) => owner.families.some(({ familyId }) => familyId === this.id);
    await phone.configured(isHere, { within: '20 s', what: 'the family' });
  }

  /** Takes somebody over again whom a real phone has played. */
  async takeBack(actor) {
    await this.signIn(actor);
    await this.#knows(actor);
  }

  /** An invitation for an adult: the one from before, as long as nobody has used it. */
  async invite() {
    const soon = this.run.world.now() + ms('1 h');
    const open = (await this.host.person.list('/invites')).find(({ role, memberId, email, usedAt, expiresAt }) => (
      role === 'adult' && !memberId && !email && !usedAt && Date.parse(expiresAt) > soon
    ));
    return open ?? this.host.person.invite('adult');
  }

  /** The family of an earlier start goes. */
  async leaveNothing() {
    await this.people.ayse.person.app.delete(`/families/${this.id}`);
    this.id = null;
    for (const actor of this.actors) actor.id = null;
  }

  // ------------------------------------------------------------------------------------------------ what belongs to them

  /** Whether all of it is there. Two lists every new family has, and the one for the table comes last. */
  async furnished() {
    const last = idOf(this.id, 'list', 'table');
    return (await this.host.person.list('/lists')).some(({ id }) => id === last);
  }

  /**
   * Everything they own, as it stood before the days that are still to be lived until `until`. Then boxes and lists look as
   * the content says. Returns what has to be ticked off on the way: `[{ at, actor, tick(at) }]`.
   */
  async furnish(until) {
    const from = this.run.world.now();
    const [first, last] = [dayOf(from, ZONE), dayOf(until, ZONE)];
    await Promise.all(this.actors.map((actor) => this.#settle(actor, first, until)));
    await this.#marksPlaces();
    await this.writeDown([...content.traditions(first), ...content.appointments(first, addDays(last, AHEAD))]);
    return this.#makesLists(last);
  }

  async #settle({ key, id, person }, first, until) {
    const { color, relation, simpleMode, birthDate } = content.PEOPLE[key];
    const mine = `/members/${id}`;
    await person.app.consent('health');
    await person.patch(mine, { colorIndex: color, ...(relation && { relation }), ...(simpleMode && { simpleMode }) });
    await person.put(`${mine}/close-contacts`, { memberIds: content.CLOSE[key].map((other) => this.people[other].id) });
    const { name, phone, relation: kin } = content.SELIN;
    await person.put(`${mine}/emergency-contacts`, { items: [{ id: idOf(id, name), name, phone, relation: kin[key] }] });
    await person.put('/quick-replies', { items: content.QUICK_REPLIES[key] });
    if (content.SAFETY[key]) {
      const safety = await person.get(`${mine}/safety`);
      for (const [part, wish] of Object.entries(content.SAFETY[key])) safety[part] = { ...safety[part], ...wish };
      await person.put(`${mine}/safety`, safety);
    }
    if (content.HEALTH_CARDS[key]) await person.put(`${mine}/health-card`, { ...content.HEALTH_CARDS[key], birthDate });
    for (const medicine of content.MEDICINES.filter(({ of }) => of === key)) {
      const { of, stock, ...rest } = medicine;
      const left = stock.left + taken(medicine, first, until) * stock.perDose;
      await person.post('/meds', {
        id: idOf(id, medicine.name), memberId: id, ...rest, startDate: first, endDate: null, stock: { ...stock, left },
      });
    }
  }

  async #marksPlaces() {
    await Promise.all(Object.entries(content.PLACES).map(([key, place]) => {
      this.places[key] = idOf(this.id, 'place', key);
      return this.people.ayse.person.post('/places', { id: this.places[key], ...place });
    }));
    for (const [listener, place, comes, goes] of content.ALERTS) {
      const items = [...new Set([...comes, ...goes])].map((one) => ({
        memberId: this.people[one].id, onArrive: comes.includes(one), onLeave: goes.includes(one),
      }));
      await this.people[listener].person.put(`/places/${this.places[place]}/alerts`, { items });
    }
  }

  /** Puts these into the calendar, see `traditions` and `appointments`. */
  async writeDown(events) {
    for (const { key, by, day, time, who, every, ...event } of events) {
      const moment = (clock) => (clock ? iso(momentOf(day, clock, ZONE)) : day);
      const { person } = this.people[by].person ? this.people[by] : this.host;
      await person.post('/events', {
        id: idOf(this.id, 'event', key), ...event, allDay: !time, startsAt: moment(time?.[0]), endsAt: moment(time?.[1]),
        timezone: ZONE, memberIds: who.map((one) => this.people[one].id), repeat: { every, until: null },
      });
    }
  }

  /** The calendar reaches as far ahead on every day. */
  async lookAhead(from, to = from) {
    await this.writeDown(content.appointments(addDays(from, AHEAD), addDays(to, AHEAD)));
  }

  async #makesLists(today) {
    const ticks = [];
    const given = new Map((await this.host.person.list('/lists')).map(({ kind, id }) => [kind, id]));
    for (const { key, by, kind, title, items } of content.lists(today)) {
      const { person } = this.people[by];
      const list = given.get(kind) ?? idOf(this.id, 'list', key);
      if (given.delete(kind)) await person.patch(`/lists/${list}`, { title });
      else await person.post('/lists', { id: list, kind, title });
      for (const { text, amount, by: writer = by, for: whose, due, done } of items) {
        const id = idOf(list, text);
        await this.people[writer].person.post(`/lists/${list}/items`, {
          id, text, amount,
          assigneeId: whose && this.people[whose].id,
          dueAt: due === undefined ? undefined : addDays(today, due),
        });
        if (!done) continue;
        const [who, days, time] = done;
        const actor = this.people[who];
        ticks.push({
          at: momentOf(addDays(today, days), time, ZONE), actor,
          tick: (at) => actor.person.patch(`/lists/${list}/items/${id}`, { done: true, at: iso(at) }),
        });
      }
    }
    return ticks;
  }

  // ------------------------------------------------------------------------------------------------ medicines

  /** What was due while the phones were away has been taken at home all the same. After a week nobody asks any more. */
  async makeUpDoses(from, now) {
    const since = Math.max(from, now - ms('7 d'));
    for (const actor of this.actors.filter(({ able }) => able)) {
      const meds = await actor.person.list(`/meds?memberId=${actor.id}`);
      if (!meds.length) continue;
      for (const { id, medId, dueAt, state } of await actor.doses(dayOf(since, ZONE), dayOf(now, ZONE))) {
        const due = Date.parse(dueAt);
        if (due < since || !['due', 'missed'].includes(state)) continue;
        const { name } = meds.find((one) => one.id === medId);
        const wont = content.habit(actor.key, name, dayOf(due, ZONE), timeOf(due, ZONE));
        const at = due + ms(`${wont?.after ?? 0} min`);
        if (wont && at < now) await actor.dose(id, wont.state, at);
      }
    }
  }

  /** Whoever has none left the day after tomorrow gets a new box. */
  async restock() {
    for (const actor of this.actors.filter(({ able }) => able)) {
      for (const { id, times, stock } of await actor.person.list(`/meds?memberId=${actor.id}`)) {
        if (!stock || stock.left >= 2 * times.length * stock.perDose) continue;
        await actor.person.post(`/meds/${id}/restock`, { add: content.BOX });
      }
    }
  }
}

/** How often somebody will really have taken a medicine from the first day until a moment. */
function taken({ of, name, times, days }, first, until) {
  let count = 0;
  for (let day = first; day <= dayOf(until, ZONE); day = addDays(day, 1)) {
    if (days.kind === 'weekdays' && !days.list.includes(weekday(day))) continue;
    for (const time of times) {
      const wont = content.habit(of, name, day, time);
      if (wont?.state === 'taken' && momentOf(day, time, ZONE) + ms(`${wont.after} min`) <= until) count++;
    }
  }
  return count;
}
