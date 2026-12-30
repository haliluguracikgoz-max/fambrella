import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { deviceCalls, devices, deviceState, type Device, type DeviceState } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { later, plus } from './time.ts';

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

/** The phones of a person and what they last said about themselves. */
export interface Phones {
  /** The phone each person carries: the one they signed in with last, or started an SOS from. By user id. */
  carried(userIds: string[]): Promise<Map<string, Phone>>;
  isCarried(device: { id: string; userId: string }): Promise<boolean>;
  /** The person evidently holds this phone now. */
  carry(device: { id: string; userId: string }): Promise<void>;
  state(device: { id: string }): Promise<DeviceState | null>;
  /** Any sign of life, with what the phone said. */
  heard(device: { id: string; userId: string }, news?: News): Promise<void>;
  poweredOff(device: { id: string; userId: string }, at: Date): Promise<void>;
  /**
   * Runs `work` in a transaction, but only the first time this call arrives. A phone repeats what must not be lost
   * until it hears the answer, over the link and over HTTP, so every call can come twice. Name it after what makes
   * it the same call: `ctx.phones.once(req.device, `ok:${at.toISOString()}`, async () => { ... })`.
   */
  once(device: { id: string }, key: string, work: () => Promise<void>): Promise<void>;
}

const SILENT_AFTER = '45m';

export function createPhones(ctx: Ctx): Phones {
  const watch = (deviceId: string, lastSeenAt: Date) =>
    ctx.jobs.schedule({
      key: `device:${deviceId}:silent`,
      kind: 'device.silent',
      runAt: plus(lastSeenAt, SILENT_AFTER),
      payload: { deviceId },
    });

  // One job per phone that moves itself forward, instead of one write for every sign of life.
  ctx.jobs.handle('device.silent', async ({ deviceId }) => {
    const [row] = await ctx.db
      .select({ userId: devices.userId, revokedAt: devices.revokedAt, state: deviceState })
      .from(deviceState)
      .innerJoin(devices, eq(devices.id, deviceState.deviceId))
      .where(eq(deviceState.deviceId, deviceId));
    if (!row || row.revokedAt || row.state.unreachableSince || row.state.poweredOffAt) return;
    const { lastSeenAt } = row.state;
    if (plus(lastSeenAt, SILENT_AFTER) > ctx.clock.now()) return watch(deviceId, lastSeenAt);
    await ctx.db
      .update(deviceState)
      .set({ unreachableSince: ctx.clock.now() })
      .where(eq(deviceState.deviceId, deviceId));
    await ctx.bus.emit('device.unreachable', { userId: row.userId, deviceId, lastSeenAt });
    await ctx.presence.changed(row.userId);
  });

  return {
    async carried(userIds) {
      if (userIds.length === 0) return new Map();
      const rows = await ctx.db
        .selectDistinctOn([devices.userId], { device: devices, state: deviceState })
        .from(devices)
        .leftJoin(deviceState, eq(deviceState.deviceId, devices.id))
        .where(and(inArray(devices.userId, userIds), isNull(devices.revokedAt)))
        .orderBy(devices.userId, desc(devices.carriedSince), desc(devices.id));
      return new Map(rows.map((row) => [row.device.userId, row]));
    },

    async isCarried(device) {
      return (await this.carried([device.userId])).get(device.userId)?.device.id === device.id;
    },

    async carry(device) {
      if (await this.isCarried(device)) return;
      await ctx.db.update(devices).set({ carriedSince: ctx.clock.now() }).where(eq(devices.id, device.id));
      await ctx.deviceConfig.touch([device.userId]);
    },

    async state(device) {
      const [state] = await ctx.db.select().from(deviceState).where(eq(deviceState.deviceId, device.id));
      return state ?? null;
    },

    async heard(device, news = {}) {
      const now = ctx.clock.now();
      const here = eq(deviceState.deviceId, device.id);
      if (Object.keys(news).length === 0) {
        // The answer to every ping comes through here, so the usual case is one small write.
        const known = and(here, isNull(deviceState.unreachableSince), isNull(deviceState.poweredOffAt));
        const { rowCount } = await ctx.db.update(deviceState).set({ lastSeenAt: now }).where(known);
        if (rowCount) return;
      }
      const { wasAway, looksDifferent } = await ctx.db.transaction(async (tx) => {
        const [old] = await tx.select().from(deviceState).where(here).for('update');
        const { lastActivityAt } = news;
        const changes = {
          ...news,
          ...(lastActivityAt && {
            lastActivityAt: later(lastActivityAt, old?.lastActivityAt ?? lastActivityAt),
          }),
          lastSeenAt: now,
          poweredOffAt: null,
          unreachableSince: null,
        };
        await tx
          .insert(deviceState)
          .values({ deviceId: device.id, ...changes })
          .onConflictDoUpdate({ target: deviceState.deviceId, set: changes });
        const away = Boolean(old?.unreachableSince ?? old?.poweredOffAt);
        if (!old || away) await watch(device.id, now);
        const differs = (['batteryPct', 'batteryCharging', 'ringer'] as const).some(
          (name) => news[name] !== undefined && news[name] !== old?.[name],
        );
        return { wasAway: away, looksDifferent: !old || away || differs };
      });
      if (wasAway) await ctx.bus.emit('device.back', { userId: device.userId, deviceId: device.id, at: now });
      if (looksDifferent) await ctx.presence.changed(device.userId);
    },

    async poweredOff(device, at) {
      const values = { deviceId: device.id, lastSeenAt: ctx.clock.now(), poweredOffAt: at };
      await ctx.db
        .insert(deviceState)
        .values(values)
        .onConflictDoUpdate({
          target: deviceState.deviceId,
          set: { poweredOffAt: at, lastSeenAt: values.lastSeenAt },
        });
      await ctx.presence.changed(device.userId);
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
}
