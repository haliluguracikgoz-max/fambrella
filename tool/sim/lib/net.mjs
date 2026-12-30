// What lies between a phone and the server, and what can go wrong there.

import { sleep } from './time.mjs';

/** The phone does not know whether the server got it. */
export class NoAnswer extends Error {
  name = 'NoAnswer';
}

let phones = Math.floor(Math.random() * 2 ** 24);

export class Network {
  kind = 'wifi'; //          'wifi', 'cellular' or 'other'
  online = true;
  delay = 0; //              every answer takes this much longer
  loseAnswers = 0; //        so many of the next answers get lost after the server did its work; Infinity for all
  twice = false; //          'after': everything is sent again after its answer, 'together': both at the same moment
  #listeners = new Set();

  constructor() {
    phones = (phones + 1) % 2 ** 24;
    this.address = `10.${phones >> 16}.${(phones >> 8) & 255}.${phones & 255}`; // limits per address then hit one phone only
  }

  /** Calls back when the phone notices that its network changed. */
  onChange(listener) {
    this.#listeners.add(listener);
  }

  /** In the lift. The server does not notice, its connection simply falls silent. */
  lose() {
    this.online = false;
    for (const listener of this.#listeners) listener();
  }

  back(kind = this.kind) {
    this.online = true;
    this.kind = kind;
    for (const listener of this.#listeners) listener();
  }

  /** Whether this answer gets lost. */
  loses() {
    if (!this.loseAnswers) return false;
    this.loseAnswers--;
    return true;
  }

  /** Sends once or twice, as the weather has it, the second time perhaps another way. The later answer counts. */
  async carry(send, again = send) {
    if (!this.online) throw new NoAnswer('offline');
    let answer;
    if (this.twice === 'together') answer = (await Promise.all([send(), again()]))[1];
    else answer = await send();
    if (this.twice === 'after') answer = await again();
    if (this.delay) await sleep(this.delay);
    if (!this.online || this.loses()) throw new NoAnswer('the answer got lost');
    return answer;
  }

  http(url, options) {
    return this.carry(() => this.request(url, options));
  }

  /** One request, no faults. `{ status, headers, body }`; the body is read as JSON where it is JSON. */
  async request(url, { method = 'GET', headers = {}, body, timeout = 10_000 } = {}) {
    let response;
    let bytes;
    try {
      response = await fetch(url, {
        method, body, headers: { 'x-real-ip': this.address, ...headers }, signal: AbortSignal.timeout(timeout),
      });
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw new NoAnswer(`${method} ${new URL(url).pathname}: ${error.cause?.code ?? error.message}`);
    }
    const json = response.headers.get('content-type')?.includes('json') && bytes.length > 0;
    return { status: response.status, headers: response.headers, body: json ? JSON.parse(bytes) : bytes.length ? bytes : null };
  }
}
