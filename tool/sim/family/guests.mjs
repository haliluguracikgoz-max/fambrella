// Real people next to the virtual ones: how they get in, and how one of the family is handed over to them and taken back.

import { ms } from '../lib/time.mjs';
import { WELCOME } from './content.mjs';
import { addressOf } from './home.mjs';

/** The address for a new member. Nobody reads its mail but this simulator. */
export const GUEST = 'misafir@example.com';

export class Guests {
  #addresses = new Set([GUEST]);
  #codes = new Set();
  #known = null; //     members nobody has to welcome any more

  constructor({ life, tell }) {
    Object.assign(this, { life, family: life.family, dev: life.run.dev, tell });
  }

  /** From here on only new codes and new members count. */
  async begin() {
    for (const address of this.#addresses) await this.#newCodes(address);
    this.#known = new Set((await this.family.members()).map(({ id }) => id));
  }

  /** Tells the codes nobody else can read, and greets whoever has joined. */
  async look() {
    for (const address of this.#addresses) {
      for (const code of await this.#newCodes(address)) this.tell(`The code for ${address} is ${code}.`);
    }
    if (!this.life.news) return;
    this.life.news = false;
    const members = (await this.family.members()).filter(({ id, status }) => status === 'active' && !this.#known.has(id));
    for (const { id, displayName } of members) {
      this.#known.add(id);
      this.tell(`${displayName} has joined the family.`);
      for (const [index, [who, words]] of Object.entries(WELCOME).entries()) {
        const actor = this.family.people[who];
        const awake = actor.next(this.life.now(), ({ doing }) => doing !== 'sleep');
        this.life.later(awake + ms('40 s') + index * ms('70 s'), () => actor.able && actor.say(words(displayName)));
      }
    }
  }

  async #newCodes(address) {
    const codes = (await this.dev.mail(address)).filter(({ kind }) => kind === 'otp');
    const fresh = codes.filter(({ at }) => !this.#codes.has(`${address} ${at}`));
    for (const { at } of fresh) this.#codes.add(`${address} ${at}`);
    return fresh.map(({ code }) => code);
  }

  /** The newest code for any address. */
  async code(address) {
    return (await this.dev.mail(address)).find(({ kind }) => kind === 'otp')?.code;
  }

  /** What somebody has paid for, by a name of the family or any address. */
  async licence(whose, state, until) {
    const address = whose.includes('@') ? whose : addressOf(whose);
    await this.dev.licence(address, state, until);
    return address;
  }

  /** The virtual phone signs out, and whoever signs in with the address is this person from then on. */
  async play(actor) {
    const address = addressOf(actor.key);
    await this.#newCodes(address);
    this.#addresses.add(address);
    await actor.person.app.signOut();
    actor.dispose();
    return address;
  }

  async back(actor) {
    this.#addresses.delete(addressOf(actor.key));
    const now = this.life.now();
    await this.family.takeBack(actor);
    await actor.catchUp(now, this.life.now());
  }
}
