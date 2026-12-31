import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Outcome } from '../../core/actions.ts';
import type { Ctx } from '../../core/ctx.ts';
import { DeviceConfig } from '../../core/deviceConfig.ts';
import { deviceRoutes, type App } from '../../core/http.ts';
import { LINK_HEADER } from '../../core/link/index.ts';
import { ConfigVersion, Envelope, Protection, Receipts } from '../../core/link/protocol.ts';
import { batteryNews } from '../../core/phones.ts';
import { Battery, Id, LocPoint, Nothing, Time, Timezone, typed } from '../../core/shapes.ts';
import { phoneTime, plus } from '../../core/time.ts';
import { RINGERS } from '../../db/schema/index.ts';

const Heartbeat = z.object({
  at: Time,
  timezone: Timezone,
  battery: Battery.nullable(),
  lastActivityAt: Time.nullable(),
  ringer: z.enum(RINGERS).nullable(),
  protection: Protection,
  configVersion: ConfigVersion.nullable(),
});

/** Every sign of life is answered with what the phone should know next. */
const Answer = z.object({
  configVersion: z.number().int(),
  live: z.object({ until: Time, intervalSec: z.number().int() }).nullable(),
  envelopes: z.array(Envelope),
});

const GeofenceEvent = z.object({
  placeId: Id,
  kind: z.enum(['enter', 'exit']),
  at: Time,
  point: LocPoint.nullable(),
});

const WAITING = 20;
/** Reminders reach a week ahead and the next dose moves on, so a configuration does not stay right for ever. */
const CONFIG_AGE = '12h';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  const answer = async (req: FastifyRequest): Promise<z.output<typeof Answer>> => {
    const { userId } = req.device;
    const fetchedAt = (await ctx.phones.state(req.device))?.configFetchedAt;
    if (fetchedAt && plus(fetchedAt, CONFIG_AGE) < ctx.clock.now()) {
      await ctx.deviceConfig.touch([userId], { quiet: true });
    }
    const overLink = req.headers[LINK_HEADER] !== undefined;
    return {
      configVersion: await ctx.deviceConfig.version(userId),
      live: await ctx.live.forDevice(req.device),
      envelopes: overLink ? [] : await ctx.link.waiting(req.device, WAITING),
    };
  };

  await deviceRoutes(app, ctx, (routes) => {
    routes.get('/config', { schema: { response: { 200: DeviceConfig } } }, async ({ device }) => {
      const config = await ctx.reading(() => ctx.deviceConfig.build(device));
      await ctx.phones.heard(device, { configVersion: config.version, configFetchedAt: ctx.clock.now() });
      return config;
    });

    routes.post('/heartbeat', { schema: { body: Heartbeat, response: { 200: Answer } } }, async (req) => {
      const { device, body } = req;
      const { timezone, battery, ringer, protection, configVersion } = body;
      const now = ctx.clock.now();
      // Every sign of life repeats when the person last did something. A time that is still to come was written down
      // while the clock of the phone was wrong: taken for now, it would say every time that somebody is there.
      const used = body.lastActivityAt;
      const lastActivityAt = used && phoneTime(used, now) === used ? used : null;
      await ctx.phones.heard(device, {
        protection,
        ...batteryNews(battery),
        ...(ringer && { ringer }),
        ...(configVersion !== null && { configVersion }),
        ...(lastActivityAt && { lastActivityAt }),
      });
      await ctx.phones.inTimezone(device, timezone);
      if (await ctx.phones.isMain(device)) {
        const { id: deviceId, userId } = device;
        await ctx.bus.emit('device.heartbeat', { userId, deviceId, at: now, battery, lastActivityAt });
      }
      return answer(req);
    });

    const Locations = z.object({ points: z.array(LocPoint).max(200), battery: Battery.nullable() });
    routes.post('/locations', { schema: { body: Locations, response: { 200: Answer } } }, async (req) => {
      const { battery, points } = req.body;
      await ctx.phones.heard(req.device, batteryNews(battery));
      await ctx.positions.record(req.device, points);
      return answer(req);
    });

    const Geofences = z.object({ events: z.array(GeofenceEvent).max(100) });
    routes.post('/geofence', { schema: { body: Geofences, response: { 204: Nothing } } }, async (req) => {
      const { id: deviceId, userId } = req.device;
      await ctx.phones.heard(req.device);
      if ((await ctx.phones.locating(userId)) !== deviceId) return;
      for (const { placeId, kind, at, point } of req.body.events) {
        await ctx.phones.once(req.device, `geofence:${placeId}:${at.toISOString()}`, async () => {
          if (point) await ctx.positions.record(req.device, [point], { ofCrossing: true });
          const when = phoneTime(at, ctx.clock.now());
          await ctx.bus.emit('device.geofence', { userId, deviceId, placeId, kind, at: when, point });
        });
      }
    });

    const PowerOff = z.object({ at: Time, battery: Battery.nullable() });
    routes.post('/power-off', { schema: { body: PowerOff, response: { 204: Nothing } } }, async (req) => {
      const { id: deviceId, userId } = req.device;
      const { battery } = req.body;
      const now = ctx.clock.now();
      const at = phoneTime(req.body.at, now);
      // Heard since then, or long ago: the phone could send this only after it was switched on again.
      const heardAt = (await ctx.phones.state(req.device))?.lastSeenAt;
      const isOver = at < plus(now, '-5m') || (heardAt && heardAt > plus(at, '30s'));
      if (isOver) return ctx.phones.heard(req.device);
      await ctx.phones.once(req.device, `power-off:${at.toISOString()}`, async () => {
        await ctx.phones.poweredOff(req.device, at, battery);
        if (!(await ctx.phones.isMain(req.device))) return;
        await ctx.bus.emit('device.powerOff', { userId, deviceId, at, battery });
      });
    });

    const Pause = z.object({ at: Time, paused: z.boolean() });
    routes.post('/pause', { schema: { body: Pause, response: { 204: Nothing } } }, async (req) => {
      const { at, paused } = req.body;
      await ctx.phones.pause(req.device, { at: phoneTime(at, ctx.clock.now()), paused });
    });

    const Activity = z.object({ at: Time, kind: z.enum(['unlock', 'motion', 'app', 'answer']) });
    routes.post('/activity', { schema: { body: Activity, response: { 204: Nothing } } }, async (req) => {
      const { id: deviceId, userId } = req.device;
      const at = phoneTime(req.body.at, ctx.clock.now());
      const known = (await ctx.phones.state(req.device))?.lastActivityAt;
      await ctx.phones.heard(req.device, { lastActivityAt: at });
      if (known && at <= known) return;
      await ctx.bus.emit('device.activity', { userId, deviceId, at, kind: req.body.kind });
    });

    const Press = z.object({
      token: z.string().max(4096),
      at: Time,
      // A notification takes any length. The button knows how much of it fits.
      input: typed.max(20_000).optional(),
    });
    const Pressed = z.object({
      ok: z.literal(true),
      message: z.string().optional(),
      ...Outcome.partial().shape,
    });
    routes.post('/actions', { schema: { body: Press, response: { 200: Pressed } } }, async (req) => {
      const { token, at, input } = req.body;
      const answer = await ctx.actions.press(req.device, { token, at, input: input ?? null });
      return { ok: true as const, ...answer };
    });

    routes.post('/receipts', { schema: { body: Receipts, response: { 204: Nothing } } }, async (req) => {
      await ctx.phones.heard(req.device);
      await ctx.link.confirm(req.device, req.body.items);
    });

    const Envelopes = z.object({ items: z.array(Envelope) });
    routes.get('/envelopes', { schema: { response: { 200: Envelopes } } }, async ({ device }) => {
      await ctx.phones.heard(device);
      return { items: await ctx.link.waiting(device, 200) };
    });
  });
}
