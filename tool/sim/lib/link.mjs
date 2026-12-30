// The permanent connection of a phone, frame by frame as in docs/api/device.md "The link".

import { randomUUID } from 'node:crypto';
import { Inbox } from './inbox.mjs';
import { NoAnswer } from './net.mjs';

const BACK_OFF = [1, 2, 5, 10, 30, 60, 120]; // seconds

export class Link {
  diary = new Inbox(); //   what happened to the connection: open, welcome, ping, bye, closed
  ready = false; //         greeted, calls can go over it
  keepaliveSec = 240;
  patience = 1; //          below 1 it comes back sooner than a real phone, for tests
  #socket = null;
  #abandoned = new Set(); // the server still believes in these
  #wanted = false;
  #failures = 0;
  #calls = new Map();
  #again = null;
  #watchdog = null;
  #gone = false;

  /** `greeting()` is the rest of the hello frame. `onWelcome`, `onEnvelope`, `onRevoked` and `onFailure` are told. */
  constructor({ api, token, network, ...callbacks }) {
    Object.assign(this, { url: `${api.replace(/^http/, 'ws')}/v1/device/ws`, token, network }, callbacks);
    network.onChange(() => {
      this.abandon();
      if (network.online) this.#connect();
    });
  }

  open() {
    if (this.#gone) return;
    this.#wanted = true;
    this.#connect();
  }

  /** Says goodbye properly. */
  close() {
    this.#wanted = false;
    this.#leave()?.close();
  }

  /** Falls silent: the server is not told and has to find out. */
  abandon() {
    const socket = this.#leave();
    if (!socket) return;
    this.#abandoned.add(socket);
    socket.addEventListener('close', () => this.#abandoned.delete(socket));
  }

  /** The end, also of what it left behind without network, so that the process can end. */
  dispose() {
    this.#gone = true;
    this.close();
    for (const socket of this.#abandoned) socket.close();
  }

  /** `{ status, body }`; `NoAnswer` when the connection ends first or nothing comes within the time. */
  call(method, path, body, { timeout = 10_000 } = {}) {
    if (!this.ready) return Promise.reject(new NoAnswer('no link'));
    const id = randomUUID();
    return new Promise((done, failed) => {
      const timer = setTimeout(() => {
        this.#calls.delete(id);
        failed(new NoAnswer(`${method} ${path}: no result over the link`));
      }, timeout);
      this.#calls.set(id, { done, failed, timer });
      this.#send({ type: 'call', id, method, path, body: body ?? null });
    });
  }

  receipts(items) {
    this.#send({ type: 'receipts', items });
  }

  /** The conditions changed while the connection stayed. */
  tellNetwork() {
    this.#send({ type: 'network', network: this.network.kind, keepaliveSec: this.keepaliveSec });
  }

  #connect() {
    clearTimeout(this.#again);
    if (!this.#wanted || this.#socket || !this.network.online) return;
    const socket = new WebSocket(this.url, {
      headers: { authorization: `Device ${this.token}`, 'x-real-ip': this.network.address },
    });
    this.#socket = socket;
    const mine = (then) => (event) => socket === this.#socket && then(event);
    socket.onopen = mine(() => {
      this.diary.add({ type: 'open' });
      this.#send({ type: 'hello', v: 1, network: this.network.kind, keepaliveSec: this.keepaliveSec, ...this.greeting() });
    });
    socket.onmessage = mine(({ data }) => this.#frame(JSON.parse(data)));
    socket.onerror = () => {}; // 'close' follows
    socket.onclose = mine(({ code }) => {
      const greeted = this.ready;
      this.#leave();
      this.diary.add({ type: 'closed', code });
      if (code === 4401) return this.#revoked();
      if (!greeted) this.onFailure?.();
      this.#comeBack();
    });
  }

  #frame(frame) {
    if (frame.type === 'envelope') return this.onEnvelope(frame.envelope);
    if (frame.type === 'result') {
      const call = this.#calls.get(frame.id);
      if (!call) return;
      clearTimeout(call.timer);
      this.#calls.delete(frame.id);
      return call.done({ status: frame.status, body: frame.body });
    }
    if (frame.type === 'welcome') {
      this.ready = true;
      this.#failures = 0;
      this.keepaliveSec = frame.keepaliveSec;
      this.#watch();
      this.onWelcome(frame);
    }
    if (frame.type === 'ping') {
      this.#send({ type: 'pong' });
      this.#watch();
    }
    if (frame.type === 'bye') {
      this.#leave().close();
      if (frame.reason === 'revoked') this.#revoked();
      if (frame.reason === 'restart') this.#comeBack(Math.random() * 20);
      // 'replaced': another connection of this phone is alive
    }
    this.diary.add(frame);
  }

  /** After a while without a ping the connection is dead, whatever the socket says. */
  #watch() {
    clearTimeout(this.#watchdog);
    this.#watchdog = setTimeout(() => {
      this.diary.add({ type: 'silent' });
      this.abandon();
      this.#connect();
    }, (this.keepaliveSec + 60) * 1000);
    this.#watchdog.unref();
  }

  #comeBack(seconds = BACK_OFF[Math.min(this.#failures++, BACK_OFF.length - 1)] * (1 + Math.random() * 0.3)) {
    clearTimeout(this.#again);
    this.#again = setTimeout(() => this.#connect(), seconds * 1000 * this.patience);
  }

  #revoked() {
    this.#wanted = false;
    this.onRevoked?.();
  }

  /** Lets go of the socket and gives it back. */
  #leave() {
    const socket = this.#socket;
    this.#socket = null;
    this.ready = false;
    clearTimeout(this.#watchdog);
    clearTimeout(this.#again);
    for (const { failed, timer } of this.#calls.values()) {
      clearTimeout(timer);
      failed(new NoAnswer('the link ended'));
    }
    this.#calls.clear();
    return socket;
  }

  #send(frame) {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(frame));
  }
}
