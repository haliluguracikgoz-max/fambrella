import type { DeviceCaller } from '../identity.ts';
import type { Socket } from '../socket.ts';
import type { Outgoing } from './envelopes.ts';
import { CLOSE, type ServerFrame } from './protocol.ts';

/** Unconfirmed envelopes on the wire at once. Emergencies do not wait for a free place. */
const WINDOW = 16;
const HELLO_MS = 10_000;
const PONG_MS = 20_000;
const RESEND_MS = 5_000;
const GIVE_UP_MS = 10_000;

/**
 * `discreet`: a silent SOS was called from this phone, so only what shows nothing goes out, and the rest stays stored
 * until it is over. `muted`: it was called from another one of the same person. Here everything arrives as on any other
 * day, or somebody would notice, but nothing makes a sound: this one may be lying next to where the person is hiding.
 */
export type Gate = 'discreet' | 'muted' | 'open';

interface Sent {
  envelope: Outgoing;
  resendAt: number | null;
  giveUpAt: number;
}

/** One phone that is connected. Kept small: there may be thousands. */
export interface Connection {
  readonly device: DeviceCaller;
  /** The header it came with; calls over the link are made with it. */
  readonly authorization: string;
  readonly socket: Socket;
  open: boolean;
  /** When to stop waiting for `hello`; null once it was answered. */
  helloBy: number | null;
  keepaliveMs: number;
  pingAt: number;
  pongBy: number | null;
  /**
   * What may go out. `closed`: nothing yet, because we are just reading what is stored. For the others see `Gate`.
   */
  gate: 'closed' | Gate;
  /** Goes up with every reading, so that only the newest one counts. */
  reading: number;
  sent: Map<string, Sent>;
  queue: Outgoing[];
  /** More is stored than was read, to be fetched when the queue is empty. */
  more: boolean;
  calls: number;
}

/**
 * The open connections and their deadlines. No database and no timers of its own: `tick` is one cheap pass over all
 * connections, called every second.
 */
export function createHub(now: () => number) {
  const connections = new Map<string, Connection>();

  const send = (connection: Connection, frame: ServerFrame | string) => {
    if (connection.open) connection.socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
  };

  const forgetConnection = (connection: Connection) => {
    connection.open = false;
    if (connections.get(connection.device.id) === connection) connections.delete(connection.device.id);
  };

  const close = (connection: Connection, code: number, reason: string) => {
    if (!connection.open) return;
    forgetConnection(connection);
    connection.socket.close(code, reason);
  };

  const pace = (connection: Connection, keepaliveSec: number) => {
    connection.keepaliveMs = keepaliveSec * 1000;
    connection.pingAt = now() + connection.keepaliveMs;
  };

  const put = (connection: Connection, envelope: Outgoing) => {
    const at = now();
    connection.sent.set(envelope.id, { envelope, resendAt: at + RESEND_MS, giveUpAt: at + GIVE_UP_MS });
    say(connection, envelope);
  };
  const say = (connection: Connection, { frame, muted }: Outgoing) =>
    send(connection, connection.gate === 'muted' ? muted() : frame);

  const pump = (connection: Connection) => {
    while (connection.gate !== 'closed' && connection.sent.size < WINDOW) {
      const next = connection.queue.shift();
      if (!next) return;
      put(connection, next);
    }
  };

  const enqueue = (connection: Connection, envelopes: Outgoing[]) => {
    for (const envelope of envelopes) {
      if (connection.gate === 'discreet' && !envelope.discreet) continue;
      if (connection.sent.has(envelope.id) || connection.queue.some((other) => other.id === envelope.id))
        continue;
      if (envelope.critical && connection.gate !== 'closed') put(connection, envelope);
      else connection.queue.push(envelope);
    }
    pump(connection);
  };

  return {
    /** A new connection replaces the old one of the same phone. */
    add(device: DeviceCaller, authorization: string, socket: Socket): Connection {
      const old = connections.get(device.id);
      if (old) {
        send(old, { type: 'bye', reason: 'replaced' });
        close(old, CLOSE.replaced, 'replaced');
      }
      const connection: Connection = {
        device,
        authorization,
        socket,
        open: true,
        helloBy: now() + HELLO_MS,
        keepaliveMs: 0,
        pingAt: Number.POSITIVE_INFINITY,
        pongBy: null,
        gate: 'closed',
        reading: 0,
        sent: new Map(),
        queue: [],
        more: false,
        calls: 0,
      };
      connections.set(device.id, connection);
      return connection;
    },

    pace,

    /** Asks with the next tick whether the phone is there, and keeps the pace from then on. */
    ask(connection: Connection) {
      connection.pingAt = now();
    },

    /** The answer to `hello`. Envelopes follow as soon as what is stored was read, see `hold` and `fill`. */
    welcome(connection: Connection, frame: Extract<ServerFrame, { type: 'welcome' }>) {
      connection.helloBy = null;
      pace(connection, frame.keepaliveSec);
      send(connection, frame);
    },

    /**
     * Nothing goes out until `fill` brings what is stored. What waited here until now is stored as well, unless
     * somebody has taken it back. Returns the number of this reading.
     */
    hold(connection: Connection): number {
      connection.gate = 'closed';
      connection.queue = [];
      connection.reading += 1;
      return connection.reading;
    },

    /** First what was stored, then what came in meanwhile. Does nothing if another reading has begun since. */
    fill(connection: Connection, reading: number, stored: Outgoing[], rest: { more: boolean; gate: Gate }) {
      if (connection.reading !== reading) return;
      const meanwhile = connection.queue;
      connection.queue = [];
      connection.more = rest.more;
      connection.gate = rest.gate;
      if (rest.gate === 'discreet') {
        // On the wire already, but it must not be repeated now, and nobody waits for the answer.
        for (const [id, { envelope }] of connection.sent) if (!envelope.discreet) connection.sent.delete(id);
      }
      enqueue(connection, stored);
      enqueue(connection, meanwhile);
    },

    send,
    close,
    gone: forgetConnection,

    /** The phone sent something, so it is there. */
    heard(connection: Connection) {
      connection.pongBy = null;
    },

    /** Hands envelopes to a phone if it is connected. They stay stored until it confirms them. */
    deliver(deviceId: string, envelopes: Outgoing[]) {
      const connection = connections.get(deviceId);
      if (connection) enqueue(connection, envelopes);
    },

    /** Confirmed, or replaced by something newer. Returns whether the rest of what is stored is needed now. */
    settle(deviceId: string, envelopeIds: string[]): boolean {
      const connection = connections.get(deviceId);
      if (!connection) return false;
      for (const id of envelopeIds) connection.sent.delete(id);
      connection.queue = connection.queue.filter((envelope) => !envelopeIds.includes(envelope.id));
      pump(connection);
      return connection.gate !== 'closed' && connection.more && connection.queue.length === 0;
    },

    /** Connected, greeted, and no answer overdue. */
    answers(deviceId: string): boolean {
      const connection = connections.get(deviceId);
      if (!connection || connection.helloBy !== null) return false;
      const at = now();
      if (connection.pongBy !== null && connection.pongBy <= at) return false;
      return ![...connection.sent.values()].some((sent) => sent.giveUpAt <= at);
    },

    /** The phone waits for the answer to a call, or we wait until it confirms an emergency. */
    isBusy: ({ calls, sent }: Connection) =>
      calls > 0 || [...sent.values()].some(({ envelope }) => envelope.critical),

    of: (deviceId: string) => connections.get(deviceId),
    all: () => [...connections.values()],
    count: () => connections.size,
    /** Envelopes on the wire which no phone has confirmed yet. */
    unconfirmed: () => [...connections.values()].reduce((sum, { sent }) => sum + sent.size, 0),

    tick() {
      const at = now();
      for (const connection of connections.values()) {
        if (connection.helloBy !== null) {
          if (connection.helloBy <= at) close(connection, CLOSE.protocol, 'hello expected');
          continue;
        }
        if (connection.pongBy !== null && connection.pongBy <= at) {
          close(connection, CLOSE.silent, 'no pong');
          continue;
        }
        if (connection.sent.size > 0) {
          const sent = [...connection.sent.values()];
          if (sent.some((one) => one.giveUpAt <= at)) {
            close(connection, CLOSE.silent, 'not confirmed');
            continue;
          }
          for (const one of sent) {
            if (one.resendAt === null || one.resendAt > at) continue;
            one.resendAt = null;
            say(connection, one.envelope);
          }
        }
        if (connection.pingAt <= at) {
          connection.pingAt = at + connection.keepaliveMs;
          connection.pongBy = at + PONG_MS;
          send(connection, { type: 'ping' });
        }
      }
    },

    /** When `tick` has something to do again. For the clock of the tests. */
    nextAt(): number | null {
      let next = Number.POSITIVE_INFINITY;
      for (const connection of connections.values()) {
        next = Math.min(
          next,
          connection.helloBy ?? connection.pingAt,
          connection.pongBy ?? Number.POSITIVE_INFINITY,
        );
        for (const one of connection.sent.values()) next = Math.min(next, one.resendAt ?? one.giveUpAt);
      }
      return Number.isFinite(next) ? next : null;
    },
  };
}
