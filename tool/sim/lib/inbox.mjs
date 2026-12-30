// What arrives somewhere, in order, and waiting for it in words a test can read.

import { ms, sleep } from './time.mjs';

const test = (match) => (typeof match === 'string' ? (item) => item.type === match : match);
const name = (match) => (typeof match === 'string' ? match : 'what was expected');
const anything = () => true;
const list = (items) => items.map((item) => item.type ?? JSON.stringify(item).slice(0, 60)).join(', ') || 'nothing';

/** Adds something to a list that may grow for days, and forgets the oldest. */
export function keep(list, item, limit = 5000) {
  list.push(item);
  if (list.length > limit) list.shift();
}

export class Inbox {
  #items = [];
  #taken = new WeakSet();
  #waiting = new Set();
  #limit;

  constructor({ limit = 5000 } = {}) {
    this.#limit = limit;
  }

  add(item) {
    keep(this.#items, item, this.#limit);
    for (const wants of this.#waiting) if (wants(item)) return;
  }

  /** Everything that ever arrived, taken or not. */
  all(match = anything) {
    return this.#items.filter(test(match));
  }

  /** The oldest one nobody has taken yet, or undefined. */
  take(match = anything) {
    const item = this.#items.find((one) => !this.#taken.has(one) && test(match)(one));
    if (item) this.#taken.add(item);
    return item;
  }

  /** From here on only what is still to come counts. */
  clear() {
    for (const item of this.#items) this.#taken.add(item);
  }

  /** The next one, whether it is here already or still on its way. */
  next(match = anything, { within = '5 s', what = name(match) } = {}) {
    const here = this.take(match);
    if (here) return Promise.resolve(here);
    const before = this.#items.length;
    return new Promise((done, failed) => {
      const wants = (item) => {
        if (!test(match)(item)) return false;
        this.#taken.add(item);
        this.#waiting.delete(wants);
        clearTimeout(timer);
        done(item);
        return true;
      };
      const timer = setTimeout(() => {
        this.#waiting.delete(wants);
        failed(new Error(`${what} did not arrive within ${ms(within) / 1000} s, but ${list(this.#items.slice(before))}`));
      }, ms(within));
      this.#waiting.add(wants);
    });
  }

  /** Nothing of this kind is here or comes for a while. */
  async none(match = anything, { during = '1.5 s', what = name(match) } = {}) {
    const wrong = () => this.#items.filter((item) => !this.#taken.has(item) && test(match)(item));
    const end = Date.now() + ms(during);
    while (!wrong().length && Date.now() < end) await sleep(50);
    if (wrong().length) throw new Error(`${what} must not arrive, but did: ${list(wrong())}`);
  }
}
