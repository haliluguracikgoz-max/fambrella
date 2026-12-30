// People with phones, and the families they belong to.

import { randomBytes, randomUUID } from 'node:crypto';
import { App } from './app.mjs';
import { Dev } from './dev.mjs';
import { Link } from './link.mjs';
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

  async signIn(email) {
    const { deviceId, deviceToken } = await this.app.signIn(email);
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

  constructor(run, { name, number = null, lang = 'tr', email = `${name.toLowerCase()}@example.com`, patience = 0.1 }) {
    Object.assign(this, { run, name, number, lang, email, patience });
  }

  /** Signs in on another phone or tablet. */
  async signIn(device = {}) {
    const handset = new Handset({ run: this.run, lang: this.lang, device, patience: this.patience });
    this.handsets.push(handset);
    return handset.signIn(this.email);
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

  /** `mode` is towards everybody. Whoever wants to choose joins with `off` and shares with some of them afterwards. */
  async join(code, { mode = 'precise' } = {}) {
    const state = await this.app.post(`/invites/${code}/accept`, { displayName: this.name, mode });
    Object.assign(this, { fid: state.family.id, id: state.me });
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

  dispose() {
    for (const handset of this.handsets) handset.dispose();
  }
}

/** One server, one clock and everybody who takes part. */
export class Run {
  people = new Set();

  constructor({ api }) {
    this.api = api;
    this.dev = new Dev(api);
    this.world = new World({ dev: this.dev });
  }

  person(options) {
    const person = new Person(this, options);
    this.people.add(person);
    return person;
  }

  /**
   * A family that nobody else shares: `household({ ayse: 'owner', can: 'child' })` gives `{ ayse, can }`, signed in, joined
   * through invites, with phones that are on and know everybody.
   */
  async household(roles, { name = 'Yılmaz ailesi' } = {}) {
    const tail = randomBytes(4).toString('hex');
    const people = Object.fromEntries(Object.keys(roles).map((key) => [
      key, this.person({ ...CAST[key], email: `${key}.${tail}@example.com` }),
    ]));
    await Promise.all(Object.values(people).map(async (person) => {
      await person.signIn();
      await person.app.patch('/me', { displayName: person.name, phone: person.number });
    }));
    const [[first], ...others] = Object.entries(roles);
    const owner = people[first];
    await owner.found(name);
    for (const [key, role] of others) {
      const { code } = await owner.invite(role === 'admin' ? 'adult' : role);
      await people[key].join(code);
      if (role === 'admin') await owner.patch(`/members/${people[key].id}`, { role });
    }
    await Promise.all(Object.values(people).map(({ phone, fid }) => phone.configured(
      ({ summary }) => summary?.familyId === fid && summary.members.length >= others.length,
      { what: 'the family' },
    )));
    for (const { phone } of Object.values(people)) phone.envelopes.clear();
    return people;
  }

  /** Everybody goes home. */
  end() {
    for (const person of this.people) person.dispose();
    this.people.clear();
    Link.tidyUp();
  }
}
