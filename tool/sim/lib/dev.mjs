// The calls that exist only in development (docs/api/core.md "Development only").

import { iso, ms, sleep } from './time.mjs';

export class Dev {
  #licensed = new Set();

  constructor(api) {
    this.api = api;
  }

  /** Whether this server offers them. */
  async there() {
    return (await fetch(`${this.api}/v1/dev/clock`)).ok;
  }

  /** The mails to this address, or all of them, newest first. */
  async mail(to) {
    return (await this.#call('GET', `mail${to ? `?to=${encodeURIComponent(to)}` : ''}`)).items;
  }

  /** The sign-in code in the newest mail that is not one of those seen before. */
  async code(to, seen = []) {
    for (let tries = 0; tries < 50; tries++) {
      const mail = (await this.mail(to)).find(({ kind, at }) => kind === 'otp' && !seen.includes(at));
      if (mail) return mail.code;
      await sleep(100);
    }
    throw new Error(`No sign-in code for ${to} within 5 s`);
  }

  async clock() {
    return Date.parse((await this.#call('GET', 'clock')).now);
  }

  /** `away`: as if the server had been switched off meanwhile. */
  async advance(duration, { away = false } = {}) {
    return Date.parse((await this.#call('POST', 'clock', { advanceSec: ms(duration) / 1000, away })).now);
  }

  async setClock(at) {
    return Date.parse((await this.#call('POST', 'clock', { to: iso(at) })).now);
  }

  /** `trial`, `active` (without `until` it never ends) or `ended`, also before the first sign-in with this address. */
  async licence(email, state, until) {
    this.#licensed.add(email);
    await this.#call('POST', 'licence', { email, state, until: until && iso(until) });
  }

  /** Nobody in a story runs out of a trial by the way. Whoever wants to see that sets a licence before the sign-in. */
  async letIn(email) {
    if (!this.#licensed.has(email)) await this.licence(email, 'active');
  }

  /** This one signs in like anybody: seven days, and then it is over. */
  startsFree(email) {
    this.#licensed.add(email);
  }

  async #call(method, path, body) {
    const response = await fetch(`${this.api}/v1/dev/${path}`, {
      method, body: body && JSON.stringify(body), headers: body && { 'content-type': 'application/json' },
    });
    if (!response.ok) throw new Error(`${method} /dev/${path} → ${response.status} ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  }
}
