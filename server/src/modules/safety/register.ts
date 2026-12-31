import { inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner } from '../../core/deviceConfig.ts';
import { CRASH_SENSITIVITIES, safetySettings } from '../../db/schema/index.ts';
import { DEFAULTS, settingsOfAll } from './settings.ts';
import { forget, look, lookAtAll, lookSoon, onBattery } from './watch.ts';

const CRASH_COUNTDOWN_SEC = 30;

export function register(ctx: Ctx): void {
  ctx.jobs.handle('safety.look', (who) => look(ctx, who), { endless: true });

  const lookAgain = ({ userId }: { userId: string }) => lookAtAll(ctx, userId);
  ctx.bus.on('device.powerOff', lookAgain);
  ctx.bus.on('device.unreachable', lookAgain);
  ctx.bus.on('device.back', async (phone) => {
    await lookAgain(phone);
    // It may have been charged while it was away, and nobody is to read later that it was empty.
    const state = (await ctx.phones.main([phone.userId])).get(phone.userId)?.state;
    if (state?.batteryPct == null) return;
    await onBattery(ctx, phone.userId, { pct: state.batteryPct, charging: state.batteryCharging === true });
  });
  ctx.bus.on('device.paused', lookAgain);
  ctx.bus.on('person.off', lookAgain);
  ctx.bus.on('person.timezone', lookAgain);
  ctx.bus.on('sos.ended', lookAgain);
  ctx.bus.on('device.heartbeat', async ({ userId, battery }) => {
    if (battery) await onBattery(ctx, userId, battery);
  });
  // Somebody who comes back to a family finds their settings as they were.
  ctx.bus.on('member.joined', async ({ familyId, memberId }) =>
    lookSoon(ctx, await ctx.access.member({ familyId }, memberId)),
  );
  ctx.bus.on('member.left', ({ memberId }) => forget(ctx, memberId));

  ctx.presence.contribute('safety', async (members) => {
    const all = await settingsOfAll(
      ctx,
      members.map((member) => member.id),
    );
    return new Map([...all].map(([id, { battery }]) => [id, { lowBatteryPct: battery.alertPct }]));
  });
  configure(ctx);
  ctx.privacy.onExport('safety', (userId) => exported(ctx, userId));
}

/** One phone, and in every family other settings: it does what the most careful of them wants. */
function configure(ctx: Ctx): void {
  const all = async ({ members }: DeviceOwner) => [
    ...(
      await settingsOfAll(
        ctx,
        members.map((member) => member.id),
      )
    ).values(),
  ];
  ctx.deviceConfig.contribute('inactivity', async (owner) => ({
    enabled: (await all(owner)).some(({ inactivity }) => inactivity.enabled),
  }));
  ctx.deviceConfig.contribute('crash', async (owner) => {
    const on = (await all(owner)).map(({ crash }) => crash).filter((crash) => crash.enabled);
    const most = CRASH_SENSITIVITIES.toReversed().find((one) =>
      on.some((crash) => crash.sensitivity === one),
    );
    return {
      enabled: on.length > 0,
      sensitivity: most ?? DEFAULTS.crash.sensitivity,
      countdownSec: CRASH_COUNTDOWN_SEC,
    };
  });
  ctx.deviceConfig.contribute('battery', async (owner) => {
    const levels = (await all(owner)).map(({ battery }) => battery.alertPct);
    return { alertPct: levels.length > 0 ? Math.max(...levels) : DEFAULTS.battery.alertPct };
  });
}

async function exported(ctx: Ctx, userId: string) {
  const ids = (await ctx.access.memberships(userId)).map((member) => member.id);
  if (ids.length === 0) return [];
  return ctx.db.select().from(safetySettings).where(inArray(safetySettings.memberId, ids));
}
