import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { deviceCalls, devices, deviceState, type Device, type DeviceState } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import type { DeviceCaller } from './identity.ts';
import type { Battery } from './shapes.ts';
import { earlier, later, plus } from './time.ts';

declare module './jobs.ts' {
  interface JobPayload {
    'device.silent': { deviceId: string };
  }
}

export interface Phone {
  device: Device;
  /** Null until the phone was heard for the first time. */
  state: DeviceState | null;
}

export type News = Partial<
  Pick<
    DeviceState,
    | 'batteryPct'
    | 'batteryCharging'
    | 'ringer'
    | 'protection'
    | 'lastActivityAt'
    | 'configVersion'
    | 'configFetchedAt'
  >
>;

/** What a phone says about its battery, as it is stored. Null: it does not know. */
export const batteryNews = (battery: Battery | null): News =>
  battery ? { batteryPct: battery.pct, batteryCharging: battery.charging } : {};

/** The devices of a person and what they last said about themselves. */
export interface Phones {
  /**
   * The main device of each person, by user id: position, battery and silence of a person are those of this one. It is
   * the one they chose, otherwise the phone they signed in on last, and a tablet only if there is no phone.
   */
  main(userIds: string[]): Promise<Map<string, Phone>>;
  /**
   * What the person is signed in on, the main device first. For lists, and to find one by its id: a phone that was
   * signed out during an SOS and still reports is not among them, although `main` may name it when there is no other.
   */
  all(userId: string): Promise<Phone[]>;
  isMain(device: { id: string; userId: string }): Promise<boolean>;
  /** Whose positions count: the main device, or while an SOS is running the one the person is holding. */
  locating(userId: string): Promise<string | null>;
  /**
   * Around everything that may change which device is the main one: signing in and out, choosing. `main` is the new
   * one, if it is another than before; telling the person is left to the caller. Somebody without any device counts
   * as unreachable from that moment.
   */
  reassign<T>(userId: string, work: () => Promise<T>): Promise<{ result: T; main: Device | null }>;
  state(device: { id: string }): Promise<DeviceState | null>;
  /** Any sign of life, with what the phone said. */
  heard(device: { id: string; userId: string }, news?: News): Promise<void>;
  /** The time zone the phone is in. The person is where their main device is. */
  inTimezone(device: DeviceCaller, timezone: string): Promise<void>;
  /** Its last words. `battery` is often what explains them. */
  poweredOff(device: { id: string; userId: string }, at: Date, battery: Battery | null): Promise<void>;
  /** The person stopped the protection on this device, or started it again. An older call that comes late is ignored. */
  pause(device: { id: string; userId: string }, change: { at: Date; paused: boolean }): Promise<void>;
  /**
   * When somebody may be judged by the silence of their phone, or by what it has not told, if that would be due at
   * this moment. After a start of the server the phones need a while to come back and to hand in what they kept, so
   * for 20 minutes nobody is. Deadlines that people have set do not wait.
   */
  judgeAt(due: Date): Date;
  /** Since when phones can tell us something: the start of this server, or the end of an outage of the database. */
  openSince(): Date;
  /**
   * A silent SOS is over on a phone whose protection had been stopped before. Nobody expects a word of such a phone, so
   * it goes on looking as it did then, for everybody, until the person starts it again or it speaks on another day.
   */
  asBefore(deviceId: string, was: Pick<DeviceState, 'lastSeenAt'> & Partial<DeviceState>): Promise<void>;
  /** A new sign-in on this device: what it said before means nothing any more. */
  startAfresh(deviceId: string): Promise<void>;
  /**
   * Runs `work` in a transaction, but only the first time this call arrives. A phone repeats what must not be lost
   * until it hears the answer, over the link and over HTTP, so every call can come twice. Name it after what makes
   * it the same call: `ctx.phones.once(req.device, `ok:${at.toISOString()}`, async () => { ... })`.
   */
  once(device: { id: string }, key: string, work: () => Promise<void>): Promise<void>;
}

/** After so long without a word a phone counts as unreachable. */
export const SILENT_AFTER = '45m';
const PATIENCE = '20m';
/** Phones come through a shorter outage of the database without noticing much. */
const OUTAGE_SEC = 60;

export function createPhones(ctx: Ctx): Phones {
  let startedAt = ctx.clock.now();
  ctx.neighbour.on('missed', ({ seconds }) => {
    if (seconds > OUTAGE_SEC) startedAt = ctx.clock.now();
  });

  /** During a silent SOS only those who know of it may notice what the phone really does. Null: everybody. */
  const seenBy = async (userId: string): Promise<string[] | null> => {
    const knowers = await ctx.emergencies.knowers(userId);
    return knowers && !(await ctx.emergencies.isReplaced(userId)) ? [...knowers] : null;
  };

  const watch = (deviceId: string, runAt = plus(ctx.clock.now(), SILENT_AFTER)) =>
    ctx.jobs.schedule({
      key: `device:${deviceId}:silent`,
      kind: 'device.silent',
      runAt,
      payload: { deviceId },
    });

  // One job per phone that moves itself forward, instead of one write for every sign of life.
  const listen = async ({ deviceId }: { deviceId: string }) => {
    const [row] = await ctx.db
      .select({ userId: devices.userId, revokedAt: devices.revokedAt, state: deviceState })
      .from(deviceState)
      .innerJoin(devices, eq(devices.id, deviceState.deviceId))
      .where(eq(deviceState.deviceId, deviceId));
    if (!row || row.revokedAt || row.state.paused || row.state.unreachableSince || row.state.poweredOffAt)
      return;
    const { lastSeenAt } = row.state;
    const judgeAt = phones.judgeAt(plus(lastSeenAt, SILENT_AFTER));
    if (judgeAt > ctx.clock.now()) return watch(deviceId, judgeAt);
    await ctx.db
      .update(deviceState)
      .set({ unreachableSince: ctx.clock.now() })
      .where(eq(deviceState.deviceId, deviceId));
    const { userId } = row;
    if (!(await phones.isMain({ id: deviceId, userId }))) return;
    await ctx.bus.emit('device.unreachable', {
      userId,
      deviceId,
      lastSeenAt,
      seenBy: await seenBy(userId),
    });
    await ctx.presence.changed(userId);
  };
  ctx.jobs.handle('device.silent', listen, { endless: true });

  /** The main device first. One that only goes on until an SOS is over counts when there is no other. */
  const order = [
    sql`${devices.endingAt} desc nulls first`,
    sql`${devices.chosenAt} desc nulls last`,
    sql`(${devices.kind} = 'phone') desc`,
    desc(devices.signedInAt),
    desc(devices.id),
  ];

  /** Any they ever signed in on. */
  const someDevice = async (userId: string) =>
    (await ctx.db.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId)).limit(1))[0];

  /** Reads the state of a phone, changes it, and hands over what it was. A phone that is gone has none. */
  const change = (
    deviceId: string,
    how: (old: DeviceState | undefined) => Partial<DeviceState> | null | Promise<Partial<DeviceState> | null>,
  ) =>
    ctx.db.transaction(async (tx) => {
      // The device before its state, as whoever deletes the account does: a frame that comes at that moment waits here,
      // and finds nothing any more.
      const [device] = await tx
        .select({ id: devices.id })
        .from(devices)
        .where(eq(devices.id, deviceId))
        .for('key share');
      if (!device) return { old: undefined, changed: false };
      const here = eq(deviceState.deviceId, deviceId);
      const [old] = await tx.select().from(deviceState).where(here).for('update');
      const changes = await how(old);
      if (!changes) return { old, changed: false };
      const now = ctx.clock.now();
      await tx
        .insert(deviceState)
        .values({ deviceId, lastSeenAt: now, ...changes })
        .onConflictDoUpdate({ target: deviceState.deviceId, set: { lastSeenAt: now, ...changes } });
      return { old, changed: true };
    });

  const phones: Phones = {
    async main(userIds) {
      if (userIds.length === 0) return new Map();
      const rows = await ctx.db
        .selectDistinctOn([devices.userId], { device: devices, state: deviceState })
        .from(devices)
        .leftJoin(deviceState, eq(deviceState.deviceId, devices.id))
        .where(and(inArray(devices.userId, userIds), isNull(devices.revokedAt)))
        .orderBy(asc(devices.userId), ...order);
      return new Map(rows.map((row) => [row.device.userId, row]));
    },

    all: (userId) =>
      ctx.db
        .select({ device: devices, state: deviceState })
        .from(devices)
        .leftJoin(deviceState, eq(deviceState.deviceId, devices.id))
        .where(and(eq(devices.userId, userId), isNull(devices.revokedAt), isNull(devices.endingAt)))
        .orderBy(...order),

    async isMain(device) {
      return (await phones.main([device.userId])).get(device.userId)?.device.id === device.id;
    },

    async locating(userId) {
      const held = (await ctx.emergencies.running(userId))?.deviceId;
      if (held) {
        const [device] = await ctx.db
          .select({ id: devices.id })
          .from(devices)
          .where(and(eq(devices.id, held), isNull(devices.revokedAt)));
        if (device) return device.id;
      }
      return (await phones.main([userId])).get(userId)?.device.id ?? null;
    },

    reassign: (userId, work) =>
      ctx.db.transaction(async () => {
        const before = (await phones.main([userId])).get(userId);
        const reporting = await phones.locating(userId);
        const earlier = before ?? (await someDevice(userId));
        const result = await work();
        const after = (await phones.main([userId])).get(userId);
        if (before?.device.id === after?.device.id) return { result, main: null };
        const at = ctx.clock.now();
        if (before && !after) {
          const lastSeenAt = before.state?.lastSeenAt ?? at;
          const about = { userId, deviceId: before.device.id, seenBy: await seenBy(userId) };
          await ctx.bus.emit('device.unreachable', { ...about, lastSeenAt });
        }
        if (after && !before && earlier) {
          const about = { userId, deviceId: after.device.id, seenBy: await seenBy(userId) };
          await ctx.bus.emit('device.back', { ...about, at });
        }
        await ctx.deviceConfig.touch([userId]);
        await ctx.presence.changed(userId);
        await ctx.live.repeat(userId, reporting);
        return { result, main: after?.device ?? null };
      }),

    async state(device) {
      const [state] = await ctx.db.select().from(deviceState).where(eq(deviceState.deviceId, device.id));
      return state ?? null;
    },

    async heard(device, news = {}) {
      const { id: deviceId, userId } = device;
      const now = ctx.clock.now();
      if (Object.keys(news).length === 0) {
        // The answer to every ping comes through here, so the usual case is one small write.
        const { rowCount } = await ctx.db
          .update(deviceState)
          .set({ lastSeenAt: now })
          .where(
            and(
              eq(deviceState.deviceId, device.id),
              isNull(deviceState.unreachableSince),
              isNull(deviceState.poweredOffAt),
              eq(deviceState.paused, false),
            ),
          );
        if (rowCount) return;
      }
      const { lastActivityAt, protection } = news;
      // Together or not at all: a phone that counts as back and is not watched would never be missed again.
      const looksDifferent = await ctx.db.transaction(async () => {
        const { old, changed } = await change(deviceId, async (before) => {
          // What a stopped phone still says when a silent SOS has just ended belongs to that: see `asBefore`.
          if (before?.paused && (await ctx.emergencies.justEnded(userId))) return null;
          return {
            ...news,
            ...(protection && { protectionAt: now }),
            ...(lastActivityAt && {
              lastActivityAt: later(lastActivityAt, before?.lastActivityAt ?? lastActivityAt),
            }),
            poweredOffAt: null,
            unreachableSince: null,
          };
        });
        if (!changed) return false;
        const wasAway = Boolean(old?.unreachableSince ?? old?.poweredOffAt);
        if (!old || wasAway) await watch(deviceId);
        if (wasAway && (await phones.isMain(device))) {
          await ctx.bus.emit('device.back', { userId, deviceId, at: now, seenBy: await seenBy(userId) });
        }
        return (
          !old ||
          wasAway ||
          (['batteryPct', 'batteryCharging', 'ringer'] as const).some(
            (name) => news[name] !== undefined && news[name] !== old[name],
          )
        );
      });
      if (looksDifferent && (await phones.isMain(device))) await ctx.presence.changed(userId);
    },

    async inTimezone(device, timezone) {
      if (timezone === device.timezone || !(await phones.isMain(device))) return;
      await ctx.accounts.setTimezone(device.userId, timezone);
    },

    async poweredOff(device, at, battery) {
      await change(device.id, () => ({ ...batteryNews(battery), poweredOffAt: at }));
      if (await phones.isMain(device)) await ctx.presence.changed(device.userId);
    },

    pause: (device, { at, paused }) =>
      ctx.db.transaction(async () => {
        const { old, changed } = await change(device.id, (before) =>
          before?.pauseChangedAt && before.pauseChangedAt >= at
            ? null
            : { paused, pauseChangedAt: at, poweredOffAt: null, unreachableSince: null },
        );
        if (!changed || (old?.paused ?? false) === paused) return;
        if (!paused) await watch(device.id);
        if (!(await phones.isMain(device))) return;
        await ctx.bus.emit('device.paused', { userId: device.userId, deviceId: device.id, at, paused });
        await ctx.presence.changed(device.userId);
      }),

    judgeAt(due) {
      // In development the clock can be set back.
      startedAt = earlier(startedAt, ctx.clock.now());
      return later(due, plus(phones.openSince(), PATIENCE));
    },
    openSince: () => (ctx.neighbour.hears() ? startedAt : ctx.clock.now()),

    async asBefore(deviceId, was) {
      const isStopped = and(eq(deviceState.deviceId, deviceId), eq(deviceState.paused, true));
      await ctx.db.update(deviceState).set(was).where(isStopped);
    },

    async startAfresh(deviceId) {
      await ctx.db.delete(deviceState).where(eq(deviceState.deviceId, deviceId));
      await ctx.db.update(devices).set({ endingAt: null }).where(eq(devices.id, deviceId));
    },

    once: (device, key, work) =>
      ctx.db.transaction(async (tx) => {
        const { rowCount } = await tx
          .insert(deviceCalls)
          .values({ deviceId: device.id, key, handledAt: ctx.clock.now() })
          .onConflictDoNothing();
        if (rowCount) await work();
      }),
  };
  return phones;
}
