import { randomUUID } from 'node:crypto';
import { getTableName, lt } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { beforeEach, expect, test } from 'vitest';
import {
  actionUses,
  deviceCalls,
  devices,
  emergencies,
  emergencyViewers,
  envelopes,
  jobs,
  liveRequests,
  mailSends,
} from '../db/schema/index.ts';
import { createKit, type TestMember } from '../testing/kit.ts';
import type { FbModule } from './ctx.ts';
import { plus } from './time.ts';

let pressed: string[] = [];
const probe: FbModule = {
  name: 'probe',
  register(_app, ctx) {
    ctx.actions.handle('test.press', async ({ payload }) => void pressed.push(payload.value));
  },
};
const kit = await createKit({ modules: [probe] });
const { ctx, clock } = kit;
beforeEach(() => {
  pressed = [];
});

/** Says something and returns the token of its button. */
const say = async ({ id, familyId, phone }: TestMember) => {
  const label = { key: 'common.buttonExpired' } as const;
  await ctx.notify({
    type: 'test.note',
    familyId,
    to: [id],
    channel: 'family',
    title: 'x',
    body: 'x',
    tag: 'x',
    buttons: [{ id: 'press', label, action: 'test.press', payload: { value: 'x' }, validFor: '30d' }],
    data: {},
  });
  await kit.settle();
  const [button] = kit.pushes({ phone })[0]?.notify?.actions ?? [];
  if (button?.kind !== 'server') throw new Error('no button');
  return button.token;
};

test('what is needed only for a while is gone when it is no longer', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const tablet = await kit.user('Can', { email: can.email, kind: 'tablet' });
  const now = clock.now();
  await can.phone.post('/actions', { token: await say(can), at: now.toISOString() });
  await ctx.phones.once({ id: can.phone.deviceId }, 'x', async () => {});
  await ctx.live.request(ayse.userId, { reason: 'x', until: plus(now, '1m'), intervalSec: 10 });
  const sos = { sosId: randomUUID(), userId: can.userId, deviceId: can.phone.deviceId, kind: 'sos' } as const;
  await ctx.emergencies.start({ ...sos, at: now, point: null });
  await ctx.emergencies.end(sos.sosId);
  await ctx.accounts.endDevices([tablet.phone.deviceId]);
  await ctx.db.insert(jobs).values({ key: 'x', kind: 'x', payload: {}, runAt: now, failedAt: now });
  await ctx.db.insert(mailSends).values({ kind: 'x', sentAt: now });
  await kit.settle();

  const today = plus(now, '2d');
  const dated: PgColumn[] = [
    envelopes.expiresAt,
    liveRequests.untilAt,
    actionUses.usedAt,
    deviceCalls.handledAt,
    jobs.failedAt,
    mailSends.sentAt,
    devices.revokedAt,
    emergencies.endedAt,
    emergencyViewers.since,
  ];
  /** Which tables still have something of today. */
  const left = async () => {
    const names: string[] = [];
    for (const column of dated)
      if ((await ctx.db.$count(column.table, lt(column, today))) > 0) names.push(getTableName(column.table));
    return names;
  };
  const inDays = async (days: number) => {
    await clock.jump(`${days - (clock.now().getTime() - now.getTime()) / 86_400_000}d`);
    return left();
  };

  const later = ['mail_sends', 'devices', 'emergencies', 'emergency_viewers'];
  const asLongAsPhonesRepeat = ['action_uses', 'device_calls', 'jobs'];
  expect(await left()).toEqual(['envelopes', 'live_requests', ...asLongAsPhonesRepeat, ...later]);
  await ctx.cleanup.start();
  expect(await inDays(4)).toEqual([...asLongAsPhonesRepeat, ...later]);
  expect(await inDays(29)).toEqual([...asLongAsPhonesRepeat, ...later]);
  expect(await inDays(31)).toEqual(later);
  expect(await inDays(63)).toEqual(later.slice(1));
  expect(await inDays(92)).toEqual([]);
});

test('a phone that comes back after four weeks and repeats itself is not heard twice', async () => {
  const { can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  await ctx.cleanup.start();
  const press = { token: await say(can), at: clock.now().toISOString() };
  for (const wait of ['0s', '28d'] as const) {
    await clock.jump(wait);
    await can.phone.post('/actions', press);
    await ctx.phones.once({ id: can.phone.deviceId }, 'ok', async () => void pressed.push('ok'));
  }
  expect(pressed).toEqual(['x', 'ok']);
});
