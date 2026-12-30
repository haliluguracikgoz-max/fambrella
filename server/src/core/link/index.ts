import { eq, inArray } from 'drizzle-orm';
import type { InjectOptions, LightMyRequestResponse as Response } from 'fastify';
import { z } from 'zod';
import { devices, members } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import type { DeviceCaller } from '../identity.ts';
import { batteryNews } from '../phones.ts';
import type { Peer, Socket } from '../socket.ts';
import { plus, type Clock } from '../time.ts';
import { cancelKey, createEnvelopes, type EnvelopeDraft, type Whose } from './envelopes.ts';
import { createHub, type Connection } from './hub.ts';
import { CLOSE, Envelope, readFrame, type PhoneFrame, type Receipt } from './protocol.ts';

/** The permanent connections to the phones. */
export interface Link {
  /**
   * Whether the main device of this person answers right now, never while they have stopped the protection. A phone
   * that lost its network without a word looks connected until the next ping, so an emergency counts who was reached
   * (`ctx.alarms`), never this alone. Before you ask whether somebody can be rung, ask `ctx.emergencies.refusal`.
   */
  reachable(userId: string): Promise<{ now: boolean; lastSeenAt: Date | null }>;
  /** Low level: modules normally use `ctx.notify`. Stored first, delivered at once or when the phone comes back. */
  send(userIds: string[], draft: EnvelopeDraft): Promise<void>;
  /** Takes a notification back: it is not delivered any more, and removed where it is already shown. */
  withdraw(memberIds: string[], tag: string, options?: { exceptDevice?: string | undefined }): Promise<void>;
  /** What still waits for them is not delivered any more, except what an SOS needs. */
  forget(whose: Whose): Promise<void>;
  /** A silent SOS of this person has begun or is over: other things may go to their phones from now on. */
  hush(userId: string): Promise<void>;
  /** What a phone has not confirmed yet, emergencies first. During a silent SOS only what shows nothing. */
  waiting(device: { id: string; userId: string }, limit: number): Promise<Envelope[]>;
  confirm(device: { id: string; userId: string }, receipts: Receipt[]): Promise<void>;
  /** The tokens of these phones are no longer valid. */
  revoke(deviceIds: string[]): Promise<void>;
  /** A phone has connected. The one that `modules/review` simulates lives in this process and connects the same way. */
  accept(device: DeviceCaller, authorization: string, socket: Socket): Peer;
}

/** The part that only the server itself uses. */
export interface LinkServer {
  /** Calls that arrive over the link are answered by the same routes as over HTTP. */
  attach(inject: (options: InjectOptions) => Promise<Response>): void;
  accept: Link['accept'];
  tick(): void;
  nextAt(): Date | null;
  connected(): number;
  /** Envelopes on the wire which no phone has confirmed yet. */
  unconfirmed(): number;
  /** Says good-bye so that the phones come back a little later, spread over 20 seconds. */
  shutdown(): void;
}

/** Marks requests that came over the link: their waiting envelopes travel on their own. */
export const LINK_HEADER = 'x-fambrella-link';

const READ_AT_ONCE = 200;
const CALLS_AT_ONCE = 8;

/** `steady` is never moved by hand, because the phones at the other end count real seconds. */
export function createLink(ctx: Ctx, steady: Clock): Link & LinkServer {
  const envelopes = createEnvelopes(ctx);
  const hub = createHub(() => steady.now().getTime());
  let inject: ((options: InjectOptions) => Promise<Response>) | undefined;

  /** What the phones hear comes before all other effects of a transaction, and among itself in order. */
  const atOnce = (effect: () => unknown) => ctx.afterCommit(effect, { first: true });

  const isHushed = async (userId: string) => (await ctx.emergencies.running(userId))?.kind === 'silent';

  /** Reads what is stored and lets out what may go out now. */
  const refill = async (connection: Connection): Promise<void> => {
    const reading = hub.hold(connection);
    const { id, userId } = connection.device;
    const hushed = await isHushed(userId);
    const rows = await envelopes.waiting(id, READ_AT_ONCE + 1, hushed);
    const more = rows.length > READ_AT_ONCE;
    hub.fill(connection, reading, rows.slice(0, READ_AT_ONCE).map(envelopes.outgoing), { more, hushed });
  };

  const greet = async (connection: Connection, hello: Extract<PhoneFrame, { type: 'hello' }>) => {
    const { device } = connection;
    await ctx.phones.heard(device, {
      protection: hello.protection,
      ...(hello.configVersion !== null && { configVersion: hello.configVersion }),
      ...batteryNews(hello.battery),
    });
    await ctx.phones.inTimezone(device, hello.timezone);
    hub.welcome(connection, {
      type: 'welcome',
      serverTime: ctx.clock.now(),
      keepaliveSec: hello.keepaliveSec,
      configVersion: await ctx.deviceConfig.version(device.userId),
      live: await ctx.live.forDevice(device),
    });
    await refill(connection);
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

  /** These are no longer waited for. */
  const settle = (gone: { id: string; deviceId: string }[]): Promise<void> =>
    atOnce(() => {
      for (const { id, deviceId } of gone) hub.settle(deviceId, [id]);
    });
  ctx.privacy.onDelete('envelopes', async (userId) => {
    const mine = await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    await settle(await envelopes.erase(mine.map(({ id }) => id)));
  });

  const link: Link & LinkServer = {
    async reachable(userId) {
      const main = (await ctx.phones.main([userId])).get(userId);
      const isStopped = main?.state?.paused === true && !(await ctx.emergencies.running(userId));
      return {
        now: main !== undefined && !isStopped && hub.answers(main.device.id),
        lastSeenAt: main?.state?.lastSeenAt ?? null,
      };
    },

    send: (userIds, draft) =>
      ctx.db.transaction(async () => {
        const { added, replaced } = await envelopes.store([...new Set(userIds)], draft);
        await atOnce(() => {
          for (const envelope of added) {
            if (replaced.length > 0) hub.settle(envelope.deviceId, replaced);
            hub.deliver(envelope.deviceId, [envelope]);
          }
        });
      }),

    async withdraw(memberIds, tag, { exceptDevice } = {}) {
      if (memberIds.length === 0) return;
      await ctx.db.transaction(async (tx) => {
        const phones = await tx
          .select({ id: devices.id })
          .from(devices)
          .innerJoin(members, eq(members.userId, devices.userId))
          .where(inArray(members.id, memberIds));
        const ids = phones.map((phone) => phone.id);
        const dropped = await envelopes.drop(ids, [tag]);
        const droppedIds = dropped.map(({ id }) => id);
        await atOnce(() => ids.forEach((id) => hub.settle(id, droppedIds)));
        // Not confirmed does not mean that it is not there: it may be on its way, or the answer was lost.
        const mayHaveIt = [
          ...(await envelopes.delivered(memberIds, tag)),
          ...dropped.map(({ userId }) => userId),
        ];
        await link.send(mayHaveIt, {
          type: 'cancel',
          priority: 'high',
          expiresAt: plus(ctx.clock.now(), '24h'),
          replaceKey: cancelKey(tag),
          exceptDevice,
          data: { tag },
        });
      });
    },

    forget: async (whose) => settle(await envelopes.forget(whose)),

    hush: (userId) =>
      atOnce(async () => {
        for (const connection of hub.all()) {
          if (connection.device.userId !== userId || connection.helloBy !== null) continue;
          await refill(connection);
          // Whoever is left out of a silent SOS sees by its last word that the phone is there again. Afterwards it
          // speaks in the pace of a phone that has just connected, and not in the one it had all the time.
          hub.ask(connection);
        }
      }),

    async waiting({ id, userId }, limit) {
      const rows = await envelopes.waiting(id, limit, await isHushed(userId));
      return rows.map((row) => z.decode(Envelope, row.body as z.input<typeof Envelope>));
    },

    async confirm(device, receipts) {
      await envelopes.confirm(device, receipts);
      const needsMore = hub.settle(
        device.id,
        receipts.map((receipt) => receipt.id),
      );
      const connection = hub.of(device.id);
      if (needsMore && connection) await refill(connection);
    },

    async revoke(deviceIds) {
      await atOnce(() => {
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
    unconfirmed: () => hub.unconfirmed(),
    shutdown() {
      for (const connection of hub.all()) {
        hub.send(connection, { type: 'bye', reason: 'restart' });
        hub.close(connection, CLOSE.restart, 'restart');
      }
    },
  };
  return link;
}
