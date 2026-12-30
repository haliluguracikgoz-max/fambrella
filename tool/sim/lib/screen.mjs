// The live connection of the screens (docs/api/core.md "Live connection for screens"). It says what changed.

import { Inbox } from './inbox.mjs';

export class Screen {
  events = new Inbox();
  #app;
  #socket = null;
  #watching = null;

  constructor(app) {
    this.#app = app;
  }

  /** Resolves when the server has accepted the session. */
  async open() {
    const token = await this.#app.token();
    const socket = new WebSocket(`${this.#app.api.replace(/^http/, 'ws')}/v1/ws`, {
      headers: { 'x-real-ip': this.#app.network.address },
    });
    this.#socket = socket;
    socket.onopen = () => this.#send({ type: 'auth', token });
    socket.onmessage = ({ data }) => this.#app.network.online && this.events.add(JSON.parse(data));
    socket.onerror = () => {};
    socket.onclose = ({ code }) => {
      clearInterval(this.#watching);
      if (this.#socket !== socket) return;
      this.#socket = null;
      this.events.add({ type: 'closed', code });
    };
    const first = await this.events.next(({ type }) => type === 'ready' || type === 'closed', { what: 'ready' });
    if (first.type === 'closed') throw new Error(`The live connection was closed with ${first.code}`);
    return this;
  }

  get isOpen() {
    return this.#socket !== null;
  }

  /** The map is on the screen, or not any more. */
  watch(familyId, on = true) {
    clearInterval(this.#watching);
    const tell = () => this.#send({ type: 'watch', familyId, on });
    tell();
    if (on) this.#watching = setInterval(tell, 30_000);
  }

  typing(conversationId) {
    this.#send({ type: 'typing', conversationId });
  }

  close() {
    clearInterval(this.#watching);
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  #send(frame) {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(frame));
  }
}
