import { setTimeout as sleep } from 'node:timers/promises';
import { and, eq, inArray } from 'drizzle-orm';
import type { InjectOptions, LightMyRequestResponse as Response } from 'fastify';
import { z } from 'zod';
import { devices, members } from '../../db/schema/index.ts';
import { askedOn, byHand } from '../asking.ts';
import type { Ctx } from '../ctx.ts';
import { isAway } from '../db.ts';
import type { DeviceCaller } from '../identity.ts';
import { batteryNews } from '../phones.ts';
import type { Peer, Socket } from '../socket.ts';
import { later, plus, type Clock, type Duration } from '../time.ts';
import { cancelKey, createEnvelopes, muted, type EnvelopeDraft, type Whose } from './envelopes.ts';
import { createHub, type Connection, type Gate } from './hub.ts';
import { CLOSE, Envelope, readFrame, type PhoneFrame, type Receipt } from './protocol.ts';

declare module '../neighbour.ts' {
  interface NeighbourNews {
    /** Something new is stored for these phones. */
    'link.waiting': { deviceIds: string[] };
    'link.hush': { userId: string };
    'link.revoke': { deviceIds: string[] };
  }
}

/** The permanent connections to the phones. */
export interface Link {
  /**
   * Whether the main device of this person answers right now, never while they have stopped the protection. A phone
   * that lost its network without a word looks connected until the next ping, so an emergency counts who was reached
   * (`ctx.alarms`), never this alone. Before you ask whether somebody can be rung, ask `ctx.emergencies.refusal`.
   *
   * While a new version of the server starts, a phone that was heard a moment ago counts as well: nobody shall read
   * that a phone is off because we are changing the server.
   */
  reachable(userId: string): Promise<{ now: boolean; lastSeenAt: Date | null }>;
  /**
   * The same without this kindness, for deciding whether others must be asked for help. Not a phone from which a silent
   * SOS runs: nothing that they could answer gets there until it is over.
   */
  answers(userId: string): Promise<boolean>;
  /** Low level: modules normally use `ctx.notify`. Stored first, delivered at once or when the phone comes back. */
  send(userIds: string[], draft: EnvelopeDraft): Promise<void>;
  /** Takes a notification back: it is not delivered any more, and removed where it is already shown. */
  withdraw(
    memberIds: string[],
    tag: string,
    options?: { exceptDevice?: string | undefined; onlyDevice?: string | undefined },
  ): Promise<void>;
  /** What still waits for them is not delivered any more, except what an SOS needs. */
  forget(whose: Whose): Promise<void>;
  /** A silent SOS of this person has begun or is over: other things may go to their phones from now on. */
  hush(userId: string): Promise<void>;
  /**
   * What a phone has not confirmed yet, emergencies first. During a silent SOS the phone that called gets only what
   * shows nothing, and the other devices of the person get everything without a sound.
   */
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
  /**
   * This server stops. If the next one is there already, the phones go over to it one after the other, each in a moment
   * in which nothing is under way, and are away for about a second. Otherwise, or when they are too many for that, they
   * hear that they should come back a little later, spread over 20 seconds.
   */
  leave(): Promise<void>;
}

/** Marks requests that came over the link: their waiting envelopes travel on their own. */
export const LINK_HEADER = 'x-fambrella-link';

const READ_AT_ONCE = 200;
const CALLS_AT_ONCE = 8;
/** So long phones go over one by one. Who is left then, from 1500 phones on, comes back spread over 20 seconds. */
const LEAVE_WITHIN_MS = 6000;
/** Greeting more than 250 phones a second would keep the new server from everything else. */
const LEAVE_EVERY_MS = 4;
/** For so long after a start a phone that was there a moment ago may still be on its way back. */
const COMING_BACK: Duration = '30s';
/** So often at least a connected phone is heard: the longest keep-alive and the time for an answer. */
const HEARD_WITHIN: Duration = '10m';
const IDS_AT_ONCE = 100;
/** So a phone stays connected for five minutes without a database. By then Railway starts this server anew. */
const TRIES = 150;
const TRY_AGAIN_MS = 2000;

/** `steady` is never moved by hand, because the phones at the other end count real seconds. */
export function createLink(ctx: Ctx, steady: Clock): Link & LinkServer {
  const envelopes = createEnvelopes(ctx);
  const hub = createHub(() => steady.now().getTime());
  let inject: ((options: InjectOptions) => Promise<Response>) | undefined;

  /** What the phones hear comes before all other effects of a transaction, and among itself in order. */
  const atOnce = (effect: () => unknown) => ctx.afterCommit(effect, { first: true });

  const gateOf = async ({ id, userId }: { id: string; userId: string }): Promise<Gate> => {
    const sos = await ctx.emergencies.running(userId);
    if (sos?.kind !== 'silent') return 'open';
    return sos.deviceId === id ? 'discreet' : 'muted';
  };

  const startedAt = steady.now();
  /** The phones of the other server are out of our sight, and after a start all of them are for a moment. */
  const seesAll = () => !ctx.neighbour.isThere() && steady.now() >= plus(startedAt, COMING_BACK);

  /** Reads what is stored and lets out what may go out now. */
  const refill = async (connection: Connection): Promise<void> => {
    const reading = hub.hold(connection);
    const gate = await gateOf(connection.device);
    const rows = await envelopes.waiting(connection.device.id, READ_AT_ONCE + 1, gate === 'discreet');
    const more = rows.length > READ_AT_ONCE;
    hub.fill(connection, reading, rows.slice(0, READ_AT_ONCE).map(envelopes.outgoing), { more, gate });
  };

  /** The greeting reads what is stored anyway, and nothing goes out before it. */
  const refillGreeted = async (connection: Connection | undefined) => {
    if (connection?.helloBy === null) await refill(connection);
  };
  const hushHere = async (userId: string) => {
    for (const connection of hub.all()) {
      if (connection.device.userId !== userId || connection.helloBy !== null) continue;
      await refill(connection);
      // Whoever is left out of a silent SOS sees by its last word that the phone is there again. Afterwards it
      // speaks in the pace of a phone that has just connected, and not in the one it had all the time.
      hub.ask(connection);
    }
  };
  const revokeHere = (deviceIds: string[]) => {
    for (const deviceId of deviceIds) {
      const connection = hub.of(deviceId);
      if (!connection) continue;
      hub.send(connection, { type: 'bye', reason: 'revoked' });
      hub.close(connection, CLOSE.revoked, 'revoked');
    }
  };
  ctx.neighbour.on('link.waiting', async ({ deviceIds }) => {
    for (const deviceId of deviceIds) await refillGreeted(hub.of(deviceId));
  });
  ctx.neighbour.on('link.hush', ({ userId }) => hushHere(userId));
  ctx.neighbour.on('link.revoke', ({ deviceIds }) => revokeHere(deviceIds));
  ctx.neighbour.on('missed', async () => {
    for (const connection of hub.all()) await refillGreeted(connection);
  });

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

  const look = async (userId: string) => {
    const main = (await ctx.phones.main([userId])).get(userId);
    const isStopped = main?.state?.paused === true && !(await ctx.emergencies.running(userId));
    return {
      state: main?.state ?? null,
      answers: main && !isStopped ? hub.answers(main.device.id) : false,
      isHushed: main !== undefined && (await gateOf(main.device)) === 'discreet',
      isStopped,
    };
  };

  const link: Link & LinkServer = {
    async reachable(userId) {
      const { state, answers, isStopped } = await look(userId);
      const lastSeenAt = state?.lastSeenAt ?? null;
      const mayBeBackSoon =
        !seesAll() &&
        !isStopped &&
        !state?.unreachableSince &&
        !state?.poweredOffAt &&
        lastSeenAt !== null &&
        lastSeenAt > plus(ctx.clock.now(), `-${HEARD_WITHIN}`);
      return { now: answers || mayBeBackSoon, lastSeenAt };
    },

    async answers(userId) {
      const { answers, isHushed } = await look(userId);
      return answers && !isHushed;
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
        for (let i = 0; i < added.length; i += IDS_AT_ONCE) {
          const deviceIds = added.slice(i, i + IDS_AT_ONCE).map((envelope) => envelope.deviceId);
          await ctx.neighbour.tell('link.waiting', { deviceIds });
        }
      }),

    async withdraw(memberIds, tag, { exceptDevice, onlyDevice } = {}) {
      if (memberIds.length === 0) return;
      await ctx.db.transaction(async (tx) => {
        const phones = await tx
          .select({ id: devices.id })
          .from(devices)
          .innerJoin(members, eq(members.userId, devices.userId))
          .where(
            and(
              inArray(members.id, memberIds),
              onlyDevice === undefined ? undefined : eq(devices.id, onlyDevice),
            ),
          );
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
          onlyDevice,
          data: { tag },
        });
      });
    },

    forget: async (whose) => settle(await envelopes.forget(whose)),

    async hush(userId) {
      await atOnce(() => hushHere(userId));
      await ctx.neighbour.tell('link.hush', { userId });
    },

    async waiting(device, limit) {
      const gate = await gateOf(device);
      const rows = await envelopes.waiting(device.id, limit, gate === 'discreet');
      return rows.map((row) => {
        const body = row.body as z.input<typeof Envelope>;
        return z.decode(Envelope, gate === 'muted' ? muted(body) : body);
      });
    },

    async confirm(device, receipts) {
      const from = { userId: device.userId, deviceId: device.id };
      // Whoever answers does it with their own hand. Everything else a phone confirms by itself.
      const answers = receipts.filter(({ state }) => state === 'answered').map(({ at }) => at);
      const note = () => envelopes.confirm(device, receipts);
      await (answers.length > 0
        ? byHand(ctx, { ...from, at: answers.reduce(later) }, note)
        : askedOn(from, note));
      const needsMore = hub.settle(
        device.id,
        receipts.map((receipt) => receipt.id),
      );
      const connection = hub.of(device.id);
      if (needsMore && connection) await refill(connection);
    },

    async revoke(deviceIds) {
      await atOnce(() => revokeHere(deviceIds));
      for (let i = 0; i < deviceIds.length; i += IDS_AT_ONCE)
        await ctx.neighbour.tell('link.revoke', { deviceIds: deviceIds.slice(i, i + IDS_AT_ONCE) });
    },

    attach(fn) {
      inject = fn;
    },

    accept(device, authorization, socket) {
      const connection = hub.add(device, authorization, socket);
      /** Frames of one phone are handled one after the other, except calls, which may overlap. */
      let last: Promise<void> = Promise.resolve();
      const work = async (frame: PhoneFrame) => {
        for (let tried = 1; connection.open; tried += 1) {
          try {
            return await handle(connection, frame);
          } catch (error) {
            // Whoever is cut off while the database is away comes back later and later, and would miss what happens
            // right after it is there again.
            const isWorthWaiting = isAway(error) && connection.helloBy === null && tried < TRIES;
            // Not at every try: with thousands of phones the log would hold nothing else.
            if (tried === 1 || !isWorthWaiting) {
              ctx.log.error({ err: error, frame: frame.type }, 'a frame could not be handled');
            }
            if (!isWorthWaiting) return hub.close(connection, CLOSE.internal, 'internal');
            await sleep(TRY_AGAIN_MS);
          }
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
    async leave() {
      const isFree = (connection: Connection) => !hub.isBusy(connection);
      const began = performance.now();
      const time = () => performance.now() - began;
      let gone = 0;
      while (ctx.neighbour.isThere() && hub.count() > 0 && time() < LEAVE_WITHIN_MS) {
        const due = Math.ceil(time() / LEAVE_EVERY_MS) - gone;
        for (const connection of hub.all().filter(isFree).slice(0, due)) {
          // Without a word before: a phone that only loses its connection is back after a second.
          hub.close(connection, CLOSE.restart, 'restart');
          gone += 1;
        }
        await sleep(20);
      }
      for (const connection of hub.all()) {
        if (!ctx.neighbour.isThere() || isFree(connection))
          hub.send(connection, { type: 'bye', reason: 'restart' });
        hub.close(connection, CLOSE.restart, 'restart');
      }
    },
  };
  return link;
}
