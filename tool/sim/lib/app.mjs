// The app with its user session: signs in with an e-mail code, refreshes its token, calls the API.

import { randomUUID } from 'node:crypto';
import { keep } from './inbox.mjs';
import { NoAnswer } from './net.mjs';
import { ms, sleep } from './time.mjs';

/** The version of the terms that going on from the first screen accepts. */
const TERMS = '1';

/** The server said no. */
export class Refused extends Error {
  name = 'Refused';

  constructor(what, { status, body }) {
    super(`${what} → ${status} ${body?.error?.code ?? ''} ${body?.error?.message ?? ''}`.trimEnd());
    this.status = status;
    this.code = body?.error?.code;
    this.details = body?.error?.details ?? {};
  }
}

export class App {
  session = null; //      { accessToken, accessExpiresAt, refreshToken }
  user = null;
  gone = false;
  seen = []; //           every answer, to look for things in it that should not be there
  #refreshing = null;

  constructor({ world, api, dev, network, lang = 'tr', device = {} }) {
    Object.assign(this, { world, api, dev, network, lang });
    this.device = {
      installId: randomUUID(), kind: 'phone', platform: 'android', model: 'Pixel 9', osVersion: '16', appVersion: '1.0.0',
      lang, timezone: world.zone, ...device,
    };
  }

  /**
   * The whole way in: the address, the code from the mail, done. Returns `AuthResult`. `code`: of an account that always
   * has the same one, and a licence that comes with it.
   */
  async signIn(email, code) {
    if (!code) await this.dev.letIn(email);
    const seen = code ? [] : (await this.dev.mail(email)).map(({ at }) => at);
    await this.askForCode(email);
    return this.verify(email, code ?? (await this.dev.code(email, seen)));
  }

  /** Whoever asks again within a minute has to wait for the rest of it. */
  async askForCode(email) {
    const { status, body } = await this.ask('POST', '/auth/otp', { email, lang: this.lang });
    if (status === 429) await this.world.wait(`${body.error.details.retryAfterSec} s`);
    if (status >= 400) await this.post('/auth/otp', { email, lang: this.lang });
  }

  async verify(email, code) {
    const result = await this.post('/auth/verify', { email, code, device: this.device, terms: TERMS });
    const { accessToken, accessExpiresAt, refreshToken, user } = result;
    this.session = { accessToken, accessExpiresAt, refreshToken };
    this.user = user;
    return result;
  }

  async signOut() {
    await this.post('/auth/logout', { refreshToken: this.session.refreshToken });
    this.session = null;
  }

  get(path) {
    return this.call('GET', path);
  }

  post(path, body = {}) {
    return this.call('POST', path, body);
  }

  put(path, body) {
    return this.call('PUT', path, body);
  }

  patch(path, body) {
    return this.call('PATCH', path, body);
  }

  delete(path, body) {
    return this.call('DELETE', path, body);
  }

  /** The answer, or `Refused`. */
  async call(method, path, body) {
    const answer = await this.ask(method, path, body);
    if (answer.status >= 400) throw new Refused(`${method} ${path}`, answer);
    return answer.body;
  }

  /** Says yes or no to the storage of medicines, health card and mood. */
  consent(kind, given = true) {
    return this.put(`/me/consents/${kind}`, { version: TERMS, given });
  }

  /** `{ status, body }`, whatever the server says. `/v1` is added here. */
  async ask(method, path, body) {
    const used = await this.token();
    let answer = await this.#send(method, path, body);
    if (answer.status === 401 && used && used === this.session?.accessToken && (await this.#refresh())) {
      answer = await this.#send(method, path, body);
    }
    return answer;
  }

  /** An access token that is still good for a moment, or undefined. */
  async token() {
    if (this.session && Date.parse(this.session.accessExpiresAt) - this.world.now() < 5000) await this.#refresh();
    return this.session?.accessToken;
  }

  /** Like the outbox of the app: waits for the internet and tries again until there is an answer. */
  async deliver(method, path, body) {
    while (!this.gone) {
      try {
        const answer = await this.ask(method, path, body);
        if (answer.status < 500) return answer;
      } catch (error) {
        if (!(error instanceof NoAnswer)) throw error;
      }
      await sleep('200 ms');
    }
    throw new NoAnswer('this app is gone');
  }

  async #send(method, path, body) {
    const form = body instanceof FormData;
    const answer = await this.network.http(`${this.api}/v1${path}`, {
      method,
      body: form || body === undefined ? body : JSON.stringify(body),
      headers: {
        'accept-language': this.lang,
        ...(body !== undefined && !form && { 'content-type': 'application/json' }),
        ...(this.session && { authorization: `Bearer ${this.session.accessToken}` }),
      },
    });
    keep(this.seen, { at: this.world.now(), what: `${method} ${path}`, status: answer.status, body: answer.body });
    return answer;
  }

  /** One at a time, because the refresh token rotates. False when the server has ended the session. */
  #refresh() {
    this.#refreshing ??= (async () => {
      const { status, body } = await this.network.http(`${this.api}/v1/auth/refresh`, {
        method: 'POST',
        body: JSON.stringify({ refreshToken: this.session.refreshToken }),
        headers: { 'content-type': 'application/json' },
      });
      if (status === 401) this.session = null;
      else if (status === 200) this.session = body;
      else throw new NoAnswer(`/auth/refresh → ${status}`);
      return !!this.session;
    })().finally(() => (this.#refreshing = null));
    return this.#refreshing;
  }

  /** Lets the access token run out, as it does after half an hour. */
  forgetAccess() {
    this.session.accessExpiresAt = new Date(this.world.now() - ms('1 s')).toISOString();
  }
}

/** A file for a multipart call. */
export function file(bytes, { name = 'file', filename = 'photo.png', type = 'image/png' } = {}) {
  const form = new FormData();
  form.append(name, new Blob([bytes], { type }), filename);
  return form;
}
