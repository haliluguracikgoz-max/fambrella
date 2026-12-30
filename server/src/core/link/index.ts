import { and, eq, inArray, isNull, max } from 'drizzle-orm';
import type { InjectOptions, LightMyRequestResponse as Response } from 'fastify';
import { z } from 'zod';
import { devices, deviceState, members } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import type { DeviceCaller } from '../identity.ts';
import type { Peer, Socket } from '../socket.ts';
import { later, plus } from '../time.ts';
import { createEnvelopes, type EnvelopeDraft } from './envelopes.ts';
import { createHub, type Connection } from './hub.ts';
import { CLOSE, Envelope, readFrame, type PhoneFrame, type Receipt } from './protocol.ts';

/** The permanent connections to the phones. */
export interface Link {
  /**
   * Whether a phone of this person answers right now. A phone that lost its network without a word looks connected
   * until the next ping, so an emergency counts receipts (`link.receipt` on the bus), never this alone.
   */
  reachable(userId: string): Promise<{ now: boolean; lastSeenAt: Date | null }>;
  /** Low level: modules normally use `ctx.notify`. Stored first, delivered at once or when the phone comes back. */
  send(userIds: string[], draft: EnvelopeDraft): Promise<void>;
  /** Takes a notification back: it is not delivered any more, and removed where it is already shown. */
  withdraw(memberIds: string[], tag: string): Promise<void>;
  /** What a phone has not confirmed yet, emergencies first. */
  waiting(deviceId: string, limit: number): Promise<Envelope[]>;
  confirm(device: { id: string; userId: string }, receipts: Receipt[]): Promise<void>;
  /** The tokens of these phones are no longer valid. */
  revoke(deviceIds: string[]): Promise<void>;
}

/** The part that only the server itself uses. */
export interface LinkServer {
  /** Calls that arrive over the link are answered by the same routes as over HTTP. */
  attach(inject: (options: InjectOptions) => Promise<Response>): void;
  accept(device: DeviceCaller, authorization: string, socket: Socket): Peer;
  tick(): void;
  nextAt(): Date | null;
  connected(): number;
  /** Says good-bye so that the phones come back a little later, spread over 20 seconds. */
  shutdown(): void;
}

/** Marks requests that came over the link: their waiting envelopes travel on their own. */
export const LINK_HEADER = 'x-fambrella-link';

const READ_AT_ONCE = 200;
const CALLS_AT_ONCE = 8;

export function createLink(ctx: Ctx): Link & LinkServer {
  const envelopes = createEnvelopes(ctx);
  const hub = createHub(() => ctx.clock.now().getTime());
  let inject: ((options: InjectOptions) => Promise<Response>) | undefined;

  const stored = async (deviceId: string) => {
    const rows = await envelopes.waiting(deviceId, READ_AT_ONCE + 1);
    return {
      envelopes: rows.slice(0, READ_AT_ONCE).map(envelopes.outgoing),
      more: rows.length > READ_AT_ONCE,
    };
  };

  const greet = async (connection: Connection, hello: Extract<PhoneFrame, { type: 'hello' }>) => {
    const { device } = connection;
    await ctx.phones.heard(device, {
      protection: hello.protection,
      ...(hello.configVersion !== null && { configVersion: hello.configVersion }),
      ...(hello.battery && { batteryPct: hello.battery.pct, batteryCharging: hello.battery.charging }),
    });
    const live = await ctx.live.current(device.userId);
    const configVersion = await ctx.deviceConfig.version(device.userId);
    const waiting = await stored(device.id);
    const { keepaliveSec } = hello;
    hub.pace(connection, keepaliveSec);
    hub.send(connection, { type: 'welcome', serverTime: ctx.clock.now(), keepaliveSec, configVersion, live });
    hub.greet(connection, waiting.envelopes, waiting.more);
  };

  const call = async (connection: Connection, frame: Extract<PhoneFrame, { type: 'call' }>) => {
    if (connection.calls >= CALLS_AT_ONCE || !inject) {
      return hub.send(connection, { type: 'result', id: frame.id, status: 429, body: null });
    }
    connection.calls += 1;
    try {
      const response = await inject({
        method: frame.method,
        url: `/v1${frame.path}`,
        headers: { authorization: connection.authorization, [LINK_HEADER]: '1' },
        ...(frame.body != null && { payload: frame.body }),
      });
      const body: unknown = response.body === '' ? null : JSON.parse(response.body);
      hub.send(connection, { type: 'result', id: frame.id, status: response.statusCode, body });
    } finally {
      connection.calls -= 1;
    }
  };

  const handle = async (connection: Connection, frame: PhoneFrame): Promise<void> => {
    if (connection.helloBy !== null && frame.type !== 'hello') {
      return hub.close(connection, CLOSE.protocol, 'hello expected');
    }
    switch (frame.type) {
      case 'hello':
        return greet(connection, frame);
      case 'receipts':
        return link.confirm(connection.device, frame.items);
      case 'call':
        return call(connection, frame);
      case 'network':
        return hub.pace(connection, frame.keepaliveSec);
      case 'pong':
        return ctx.phones.heard(connection.device);
    }
  };

  const link: Link & LinkServer = {
    async reachable(userId) {
      const rows = await ctx.db
        .select({ id: devices.id, lastSeenAt: max(deviceState.lastSeenAt) })
        .from(devices)
        .leftJoin(deviceState, eq(deviceState.deviceId, devices.id))
        .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)))
        .groupBy(devices.id);
      const seen = rows.map((row) => row.lastSeenAt).filter((at) => at !== null);
      return {
        now: rows.some((row) => hub.answers(row.id)),
        lastSeenAt: seen.length > 0 ? seen.reduce(later) : null,
      };
    },

    send: (userIds, draft) =>
      ctx.db.transaction(async () => {
        const { added, replaced } = await envelopes.store([...new Set(userIds)], draft);
        await ctx.afterCommit(() => {
          for (const envelope of added) {
            if (replaced.length > 0) hub.settle(envelope.deviceId, replaced);
            hub.deliver(envelope.deviceId, [envelope]);
          }
        });
      }),

    async withdraw(memberIds, tag) {
      if (memberIds.length === 0) return;
      await ctx.db.transaction(async (tx) => {
        const phones = await tx
          .select({ id: devices.id })
          .from(devices)
          .innerJoin(members, eq(members.userId, devices.userId))
          .where(inArray(members.id, memberIds));
        const ids = phones.map((phone) => phone.id);
        const dropped = await envelopes.drop(ids, tag);
        await ctx.afterCommit(() => ids.forEach((id) => hub.settle(id, dropped)));
        await link.send(await envelopes.delivered(memberIds, tag), {
          type: 'cancel',
          priority: 'high',
          expiresAt: plus(ctx.clock.now(), '24h'),
          replaceKey: `cancel:${tag}`,
          data: { tag },
        });
      });
    },

    async waiting(deviceId, limit) {
      const rows = await envelopes.waiting(deviceId, limit);
      return rows.map((row) => z.decode(Envelope, row.body as z.input<typeof Envelope>));
    },

    async confirm(device, receipts) {
      await envelopes.confirm(device, receipts);
      const needsMore = hub.settle(
        device.id,
        receipts.map((receipt) => receipt.id),
      );
      const connection = hub.of(device.id);
      if (!needsMore || !connection) return;
      const rest = await stored(device.id);
      connection.more = rest.more;
      hub.deliver(device.id, rest.envelopes);
    },

    async revoke(deviceIds) {
      await ctx.afterCommit(() => {
        for (const deviceId of deviceIds) {
          const connection = hub.of(deviceId);
          if (!connection) continue;
          hub.send(connection, { type: 'bye', reason: 'revoked' });
          hub.close(connection, CLOSE.revoked, 'revoked');
        }
      });
    },

    attach(fn) {
      inject = fn;
    },

    accept(device, authorization, socket) {
      const connection = hub.add(device, authorization, socket);
      /** Frames of one phone are handled one after the other, except calls, which may overlap. */
      let last: Promise<void> = Promise.resolve();
      const work = async (frame: PhoneFrame) => {
        try {
          await handle(connection, frame);
        } catch (error) {
          ctx.log.error({ err: error, frame: frame.type }, 'a frame could not be handled');
          hub.close(connection, CLOSE.internal, 'internal');
        }
      };
      return {
        message(text) {
          if (!connection.open) return;
          hub.heard(connection);
          const frame = readFrame(text);
          if (frame === 'broken') return hub.close(connection, CLOSE.protocol, 'not understood');
          if (!frame) return ctx.log.warn({ deviceId: device.id }, 'a frame was ignored');
          if (frame.type === 'refused') {
            const error = {
              code: 'invalid_request',
              message: ctx.t(device, 'errors.invalid_request'),
              details: {},
            };
            return hub.send(connection, { type: 'result', id: frame.id, status: 400, body: { error } });
          }
          if (frame.type === 'call' && connection.helloBy === null) return ctx.background.add(work(frame));
          last = last.then(() => work(frame));
          ctx.background.add(last);
        },
        closed: () => hub.gone(connection),
      };
    },

    tick: () => hub.tick(),
    nextAt() {
      const next = hub.nextAt();
      return next === null ? null : new Date(next);
    },
    connected: () => hub.count(),
    shutdown() {
      for (const connection of hub.all()) {
        hub.send(connection, { type: 'bye', reason: 'restart' });
        hub.close(connection, CLOSE.restart, 'restart');
      }
    },
  };
  return link;
}
