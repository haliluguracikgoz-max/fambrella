import { z } from 'zod';
import type { DeviceCaller } from '../core/identity.ts';
import type { LinkServer } from '../core/link/index.ts';
import { Envelope, type ReceiptState } from '../core/link/protocol.ts';
import type { LocPoint, Point } from '../core/shapes.ts';
import type { Peer } from '../core/socket.ts';
import type { Clock } from '../core/time.ts';
import type { Client, Json } from './client.ts';

/**
 * A message as the phone got it. `title` and `body` are there when it shows a notification. Its links are without the
 * family, which core adds to every one of them; `frames` has them as they came.
 */
export type Push = Envelope & { title: string; body: string };

function toPush(envelope: Envelope): Push {
  const { notify, familyId } = envelope;
  if (!notify) return { ...envelope, title: '', body: '' };
  const page = (link: string) => link.replace(new RegExp(`[?&]family=${familyId}$`), '');
  const actions = notify.actions.map((one) => (one.kind === 'link' ? { ...one, link: page(one.link) } : one));
  const { title, body, link } = notify;
  return {
    ...envelope,
    title,
    body,
    notify: { ...notify, actions, link: link === null ? null : page(link) },
  };
}

export interface PhoneOptions {
  deviceId: string;
  token: string;
  timezone: string;
  /** Who the server says it is when it connects. */
  identify: () => Promise<DeviceCaller>;
  clock: Clock;
  link: () => LinkServer;
  http: Client;
  settle: () => Promise<void>;
}

export interface TestPhone extends Client {
  readonly deviceId: string;
  /** Every message in the order it arrived. A repeated one is confirmed again but listed once. */
  readonly received: Push[];
  /** Every frame the server sent over the link, as it came. */
  readonly frames: Json[];
  readonly connected: boolean;
  /** Why the server closed the last connection. */
  readonly closeCode: number | null;
  /** False: in total silence. It says `failed` instead of `ringing` when something critical comes. */
  canRing: boolean;
  /** Opens the link and says hello. New phones already are online. */
  online(hello?: { keepaliveSec?: number }): Promise<void>;
  /** Closes the link properly, for example flight mode. */
  offline(): Promise<void>;
  /** The network is gone without a word: the server still believes in the connection, but nothing gets through. */
  vanish(): void;
  /** The server is gone, and with it the connection. */
  cut(): void;
  /** Presses a button of a notification, by the id of the button. */
  press(push: Push, button: string, input?: string): Promise<string | undefined>;
  /** Confirms something more about a message, for example `answered`. The others are sent by themselves. */
  confirm(push: Push, state: ReceiptState): Promise<void>;
  /** Takes it to another time zone. The server hears of it with the next sign of life. */
  travel(timezone: string): void;
  /** Reports being somewhere now. */
  at(point: Point, more?: Partial<LocPoint>): Promise<void>;
  /** Sends a sign of life. */
  beat(more?: Record<string, unknown>): Promise<Json>;
  /** Sends a call over the link instead of over HTTP and waits for its result: `phone.call('GET', '/device/config')`. */
  call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Json }>;
  /** Any frame, to try what the protocol does not allow. */
  say(frame: unknown): Promise<void>;
}

let calls = 0;

export function createPhone(options: PhoneOptions): TestPhone {
  const { deviceId, token, identify, clock, link, http, settle } = options;
  let { timezone } = options;
  const received: Push[] = [];
  const frames: Json[] = [];
  let peer: Peer | null = null;
  let hears = false;
  let closeCode: number | null = null;
  /** Goes up when the server dies, so that nothing of the old one gets through any more. */
  let life = 0;

  const say = (frame: unknown) => {
    if (hears) peer?.message(JSON.stringify(frame));
  };
  const receipt = (id: string, state: ReceiptState) =>
    say({ type: 'receipts', items: [{ id, state, at: clock.now().toISOString() }] });

  const hear = (text: string) => {
    if (!hears) return;
    const frame = JSON.parse(text);
    frames.push(frame);
    if (frame.type === 'ping') say({ type: 'pong' });
    if (frame.type !== 'envelope') return;
    const envelope = z.decode(Envelope, frame.envelope);
    receipt(envelope.id, 'delivered');
    if (received.some((one) => one.id === envelope.id)) return;
    received.push(toPush(envelope));
    if (envelope.notify) receipt(envelope.id, 'shown');
    if (envelope.priority === 'critical' && envelope.data.quiet !== true) {
      receipt(envelope.id, phone.canRing ? 'ringing' : 'failed');
    }
  };

  const phone: TestPhone = {
    ...http,
    canRing: true,
    deviceId,
    received,
    frames,
    get connected() {
      return peer !== null;
    },
    get closeCode() {
      return closeCode;
    },

    async online({ keepaliveSec = 240 } = {}) {
      hears = true;
      closeCode = null;
      const mine = life;
      peer = link().accept(await identify(), `Device ${token}`, {
        send(text) {
          if (mine === life) hear(text);
        },
        close(code) {
          if (mine !== life) return;
          peer = null;
          closeCode = code;
        },
      });
      const state = { battery: { pct: 80, charging: false }, protection: {}, configVersion: null, timezone };
      say({ type: 'hello', v: 1, network: 'wifi', keepaliveSec, ...state });
      await settle();
    },

    async offline() {
      peer?.closed();
      peer = null;
      await settle();
    },

    vanish() {
      hears = false;
    },

    cut() {
      life += 1;
      peer = null;
    },

    async press(push, id, input) {
      const action = push.notify?.actions.find((one) => one.id === id);
      if (action?.kind !== 'server') throw new Error(`There is no button ${id} on ${push.type}`);
      const at = clock.now().toISOString();
      const answer = await http.post('/actions', {
        token: action.token,
        at,
        ...(input !== undefined && { input }),
      });
      return answer.message as string | undefined;
    },

    async confirm(push, state) {
      receipt(push.id, state);
      await settle();
    },

    travel(zone) {
      timezone = zone;
    },

    async at(point, more = {}) {
      const rest = {
        accuracy: 10,
        speed: null,
        heading: null,
        altitude: null,
        motion: 'still',
        source: 'moving',
      };
      const full = { at: clock.now(), ...point, ...rest, mock: false, ...more };
      await http.post('/locations', { points: [full], battery: null });
    },

    beat: async (more = {}) =>
      http.post('/heartbeat', {
        at: clock.now(),
        timezone,
        battery: { pct: 80, charging: false },
        lastActivityAt: null,
        ringer: 'normal',
        protection: {},
        configVersion: null,
        ...more,
      }),

    async call(method, path, body = null) {
      const id = `call-${(calls += 1)}`;
      say({ type: 'call', id, method, path, body });
      await settle();
      const result = frames.find((frame) => frame.type === 'result' && frame.id === id);
      if (!result) throw new Error(`No result for ${method} ${path}`);
      return { status: result.status, body: result.body };
    },

    async say(frame) {
      say(frame);
      await settle();
    },
  };
  return phone;
}
