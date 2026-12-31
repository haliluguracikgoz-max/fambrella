// People with phones, and the families they belong to.

import { randomBytes, randomUUID } from 'node:crypto';
import { App } from './app.mjs';
import { Dev } from './dev.mjs';
import { Network } from './net.mjs';
import { Phone } from './phone.mjs';
import { Screen } from './screen.mjs';
import { World } from './time.mjs';

/** The fictional people. Their numbers belong to nobody. */
export const CAST = {
  ayse: { name: 'Ayşe', number: '+905550000001' },
  mehmet: { name: 'Mehmet', number: '+905550000002' },
  zeynep: { name: 'Zeynep', number: '+905550000003' },
  can: { name: 'Can', number: '+905550000004' },
  nermin: { name: 'Nermin', number: '+905550000005' },
  kemal: { name: 'Kemal', number: '+905550000006' },
  elif: { name: 'Elif', number: '+905550000007' },
};

/** A test that ran out of time goes on by itself. It must not make phones that nobody puts away any more. */
const OVER = 'This run is over';

/** A phone or tablet with the app on it. The screens and the native part share its network. */
export class Handset {
  phone = null; //    after signing in
  screen = null;

  constructor({ run, lang, device, patience }) {
    this.run = run;
    this.patience = patience;
    this.network = new Network();
    this.app = new App({ world: run.world, api: run.api, dev: run.dev, network: this.network, lang, device });
  }

  async signIn(email, code) {
    const { deviceId, deviceToken } = await this.app.signIn(email, code);
    if (this.app.gone) throw new Error(OVER);
    this.phone = new Phone({
      world: this.run.world, api: this.run.api, network: this.network, deviceId, deviceToken, patience: this.patience,
    });
    this.phone.switchOn();
    this.screen = new Screen(this.app);
    return this;
  }

  dispose() {
    this.app.gone = true;
    this.phone?.dispose();
    this.screen?.close();
  }
}

export class Person {
  handsets = [];
  fid = null; //      the family of the moment
  id = null; //       and who this person is in it

  constructor(run, { name, number = null, lang = 'tr', email = `${name.toLowerCase()}@example.com`, code, patience = 0.1 }) {
    Object.assign(this, { run, name, number, lang, email, code, patience });
  }

  /** Another phone or tablet, with the app at its first screen. */
  pickUp(device = {}) {
    const handset = new Handset({ run: this.run, lang: this.lang, device, patience: this.patience });
    this.handsets.push(handset);
    return handset;
  }

  signIn(device) {
    return this.pickUp(device).signIn(this.email, this.code);
  }

  /** Has to sign in again on the phone they have, and holds it in their hand from now on. */
  async comeBack() {
    await this.signIn();
    this.handsets.unshift(this.handsets.pop());
  }

  // the phone in the hand
  get app() {
    return this.handsets[0].app;
  }

  get phone() {
    return this.handsets[0].phone;
  }

  get screen() {
    return this.handsets[0].screen;
  }

  get network() {
    return this.handsets[0].network;
  }

  // calls about the family
  get(path = '') {
    return this.app.get(this.#here(path));
  }

  /** The things of a list, without the wrapping. */
  async list(path) {
    return (await this.get(path)).items;
  }

  post(path, body) {
    return this.app.post(this.#here(path), body);
  }

  /** Something new with an id made on the phone. */
  make(path, body) {
    return this.post(path, { id: randomUUID(), ...body });
  }

  put(path, body) {
    return this.app.put(this.#here(path), body);
  }

  patch(path, body) {
    return this.app.patch(this.#here(path), body);
  }

  delete(path) {
    return this.app.delete(this.#here(path));
  }

  /** Just the status, for what is not allowed. */
  async tries(method, path, body) {
    return (await this.app.ask(method, this.#here(path), body)).status;
  }

  #here(path) {
    return `/families/${this.fid}${path}`;
  }

  // the family
  async found(name) {
    const { family, me } = await this.app.post('/families', { id: randomUUID(), name });
    Object.assign(this, { fid: family.id, id: me });
    return family;
  }

  /** Before a child is invited, the app asks whether the caller is the parent or guardian. */
  invite(role, more = {}) {
    return this.post('/invites', { role, ...(role === 'child' && { guardian: true }), ...more });
  }

  /**
   * Like the app: joins with everything off, because nobody knows the members before, and then answers for each of them.
   * `mode` is the answer to everybody, or `(member) => mode`.
   */
  async join(code, { mode = 'precise' } = {}) {
    const state = await this.app.post(`/invites/${code}/accept`, { displayName: this.name, mode: 'off' });
    Object.assign(this, { fid: state.family.id, id: state.me });
    for (const member of state.members) {
      if (member.id === this.id || member.status !== 'active') continue;
      await this.share(member, typeof mode === 'function' ? mode(member) : mode);
    }
    return state;
  }

  /** How somebody stands in the family, seen by this person. */
  async sees(other) {
    return (await this.get()).members.find(({ id }) => id === other.id);
  }

  /** The point this person gets for somebody, or undefined. */
  async locates(other) {
    return (await this.get('/locations')).items.find(({ memberId }) => memberId === other.id);
  }

  share(other, mode) {
    return this.put(`/shares/${other.id}`, { mode });
  }

  /** Changes some of the safety settings of somebody and leaves the others: `{ siren: { allow: 'close' } }`. */
  async setSafety(other, changes) {
    const path = `/members/${other.id}/safety`;
    const now = await this.get(path);
    return this.put(path, Object.fromEntries(Object.entries(now).map(([part, values]) => [part, { ...values, ...changes[part] }])));
  }

  /** The next notification on this channel in which all these words stand. */
  hears(channel, ...words) {
    return this.phone.envelopes.next(about(channel, words), { what: `${this.name}: ${[channel, ...words].join(', ')}` });
  }

  hearsNothing(channel, ...words) {
    return this.phone.envelopes.none(about(channel, words), { what: `${this.name}: ${[channel ?? 'a notification', ...words].join(', ')}` });
  }

  dispose() {
    for (const handset of this.handsets) handset.dispose();
  }
}

/** How many see somebody who joined as number `i`. Towards a caregiver who joins, everybody begins with off. */
const viewers = (roles, i) => roles.filter((_, j) => j !== i && roles[Math.max(i, j)] !== 'caregiver').length;

const inTurkish = (text) => text.toLocaleLowerCase('tr');

/** Whether an envelope is a notification with these words. In a sentence "Okul" becomes "okula vardı". */
export const about = (channel, words) => ({ notify }) =>
  notify && (!channel || notify.channel === channel) && words.every((word) => inTurkish(`${notify.title}\n${notify.body}`).includes(inTurkish(word)));

/** One server, one clock and everybody who takes part. */
export class Run {
  people = new Set();
  over = false;

  /** `patience`: below 1 the phones try again sooner than real ones, so that nobody has to wait for them. */
  constructor({ api, patience = 0.1 }) {
    this.api = api;
    this.patience = patience;
    this.dev = new Dev(api);
    this.world = new World({ dev: this.dev });
  }

  person(options) {
    if (this.over) throw new Error(OVER);
    const person = new Person(this, options);
    this.people.add(person);
    return person;
  }

  /** One of the cast with an address of their own, so that every test starts with new accounts. */
  somebody(key) {
    return this.person({ ...CAST[key], email: `${key}.${randomBytes(4).toString('hex')}@example.com`, patience: this.patience });
  }

  /** The same, signed in and with a name, but without a family. */
  async newcomer(key) {
    const person = this.somebody(key);
    await person.signIn();
    await person.app.patch('/me', { displayName: person.name, phone: person.number });
    return person;
  }

  /** Everything the phones wanted to tell the server has arrived there. */
  async settled() {
    for (const { handsets } of this.people) for (const { phone } of handsets) await phone?.settled();
  }

  /**
   * A family that nobody else shares: `household({ ayse: 'owner', can: 'child' })` gives `{ ayse, can }`, signed in, joined
   * through invites, with phones that are on and know everybody. Unless it is `fresh`, the first minute is over, in which
   * all phones say where they are because somebody sees them for the first time.
   */
  async household(roles, { name = 'Yılmaz ailesi', fresh = false } = {}) {
    const people = Object.fromEntries(await Promise.all(Object.keys(roles).map(async (key) => [key, await this.newcomer(key)])));
    const [[first], ...others] = Object.entries(roles);
    const owner = people[first];
    await owner.found(name);
    for (const [key, role] of others) {
      const { code } = await owner.invite(role === 'admin' ? 'adult' : role);
      await people[key].join(code);
      if (role === 'admin') await owner.patch(`/members/${people[key].id}`, { role });
    }
    const phones = Object.values(people).map(({ phone }) => phone);
    await Promise.all(phones.map((phone, i) => phone.configured(
      ({ summary, tracking }) => summary?.familyId === owner.fid && summary.members.length >= others.length
        && tracking.viewerCount === viewers(Object.values(roles), i),
      { what: 'the family' },
    )));
    if (!fresh) {
      await this.world.wait('61 s');
      await Promise.all(phones.map((phone) => phone.fetchConfig()));
      await this.settled();
    }
    for (const phone of phones) phone.envelopes.clear();
    return people;
  }

  /** Everybody goes home. */
  end() {
    this.over = true;
    for (const person of this.people) person.dispose();
    this.people.clear();
  }
}
