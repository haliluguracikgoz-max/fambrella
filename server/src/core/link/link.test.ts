import { describe, expect, test, vi } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { plus, type Duration } from '../time.ts';
import type { EnvelopeDraft } from './envelopes.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const send = (to: TestMember, name: string, more: Partial<EnvelopeDraft> & { ttl?: Duration } = {}) => {
  const { ttl = '1h', ...draft } = more;
  return ctx.link.send([to.userId], {
    type: 'test.note',
    priority: 'normal',
    data: { name },
    expiresAt: plus(clock.now(), ttl),
    ...draft,
  });
};
const names = ({ phone }: TestMember) => phone.received.map((push) => push.data.name);
const alone = async () => (await kit.family({ members: { ayse: 'owner' } })).ayse;

describe('delivery', () => {
  test('at once when the phone is connected', async () => {
    const ayse = await alone();
    await send(ayse, 'now');
    expect(names(ayse)).toEqual(['now']);
    await kit.settle();
    expect(await ctx.link.waiting({ id: ayse.phone.deviceId, userId: ayse.userId }, 10)).toEqual([]);
  });

  test('to several people at once, to each what is theirs', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await ctx.link.send([ayse.userId, mehmet.userId], {
      type: 'test.note',
      priority: 'normal',
      expiresAt: plus(clock.now(), '1h'),
      data: (userId) => ({ name: userId === ayse.userId ? 'for Ayşe' : 'for Mehmet' }),
    });
    expect(names(ayse).at(-1)).toBe('for Ayşe');
    expect(names(mehmet).at(-1)).toBe('for Mehmet');
  });

  test('before everything else that follows the same transaction', async () => {
    const ayse = await alone();
    let goOn = () => {};
    const slow = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    const all = ctx.db.transaction(async () => {
      await ctx.afterCommit(() => slow);
      await send(ayse, 'help', { priority: 'critical' });
    });
    await vi.waitFor(() => expect(names(ayse)).toEqual(['help']), 5000);
    goOn();
    await all;
  });

  test('waits for a phone that is away: emergencies first, then by time, and nothing twice', async () => {
    const ayse = await alone();
    await ayse.phone.offline();
    await send(ayse, 'first');
    await clock.advance('1s');
    await send(ayse, 'second');
    await clock.advance('1s');
    await send(ayse, 'help', { priority: 'critical' });
    await clock.advance('1s');
    await send(ayse, 'soon over', { ttl: '1m' });

    await clock.advance('30m');
    await ayse.phone.online();
    expect(names(ayse)).toEqual(['help', 'first', 'second']);

    await ayse.phone.offline();
    await ayse.phone.online();
    expect(names(ayse)).toHaveLength(3);
  });

  test('of several with the same tag only the newest waits, but two emergencies are never one', async () => {
    const { ayse, can, elif } = await kit.family({ members: { ayse: 'owner', can: 'child', elif: 'child' } });
    await ayse.phone.offline();
    await send(ayse, 'old', { replaceKey: 'battery' });
    await send(ayse, 'new', { replaceKey: 'battery' });
    await send(ayse, 'can', { replaceKey: 'sos', priority: 'critical', subjectId: can.id });
    await clock.advance('1s');
    await send(ayse, 'elif', { replaceKey: 'sos', priority: 'critical', subjectId: elif.id });

    await ayse.phone.online();
    expect(names(ayse)).toEqual(['can', 'elif', 'new']);
  });

  test('a long queue arrives completely and in order, even if all of it was made in the same moment', async () => {
    const ayse = await alone();
    await ayse.phone.offline();
    const all = Array.from({ length: 250 }, (_, i) => i);
    for (const i of all) await send(ayse, String(i));
    await ayse.phone.online();
    expect(names(ayse)).toEqual(all.map(String));
  });

  test('something that was rolled back is never sent', async () => {
    const ayse = await alone();
    await ctx.db
      .transaction(async () => {
        await send(ayse, 'ghost');
        throw new Error('no');
      })
      .catch(() => {});
    await kit.settle();
    expect(names(ayse)).toEqual([]);
  });

  test('taking a notification back removes it on phones that have it, and the others never get it', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await mehmet.phone.offline();
    for (const to of [ayse, mehmet]) await send(to, 'siren', { replaceKey: 'siren:1', memberId: to.id });

    await ctx.link.withdraw([ayse.id, mehmet.id], 'siren:1');
    await mehmet.phone.online();
    expect(ayse.phone.received.map((push) => push.type)).toEqual(['test.note', 'cancel']);
    expect(ayse.phone.received[1]?.data).toEqual({ tag: 'siren:1' });
    // The server cannot know that the phone has never seen it.
    expect(mehmet.phone.received).toMatchObject([{ type: 'cancel', data: { tag: 'siren:1' } }]);
  });

  test('is taken back also when the phone has it and its confirmation has not come yet', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await ayse.phone.offline();
    await send(ayse, 'siren', { replaceKey: 'siren:1', memberId: ayse.id });
    const { items } = await ayse.phone.get('/envelopes');
    expect(items).toHaveLength(1);

    await ctx.link.withdraw([ayse.id], 'siren:1');
    await ayse.phone.online();
    expect(ayse.phone.received.map((push) => push.type)).toEqual(['cancel']);
  });

  test('an emergency is not removed by what took back an older notification with the same tag', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await send(ayse, 'old', { replaceKey: 'sos:1', memberId: ayse.id });
    await kit.settle();
    await ayse.phone.offline();
    await ctx.link.withdraw([ayse.id], 'sos:1');
    await send(ayse, 'help', { replaceKey: 'sos:1', memberId: ayse.id, priority: 'critical' });

    kit.clear();
    await ayse.phone.online();
    expect(names(ayse)).toEqual(['help']);
  });
});

describe('a phone that lost its network without a word', () => {
  test('looks connected at first, is asked twice, and is given up after ten seconds', async () => {
    const ayse = await alone();
    expect(await ctx.link.reachable(ayse.userId)).toMatchObject({ now: true });
    ayse.phone.vanish();
    await send(ayse, 'help', { priority: 'critical' });
    expect(await ctx.link.reachable(ayse.userId)).toMatchObject({ now: true });

    await clock.advance('9s');
    expect(ayse.phone.connected).toBe(true);
    await clock.advance('1s');
    expect(ayse.phone.connected).toBe(false);
    expect(ayse.phone.closeCode).toBe(4408);
    expect(await ctx.link.reachable(ayse.userId)).toMatchObject({ now: false });

    await ayse.phone.online();
    expect(names(ayse)).toEqual(['help']);
    expect(await ctx.link.reachable(ayse.userId)).toMatchObject({ now: true });
  });

  test('is noticed by the next ping when there is nothing to deliver', async () => {
    const ayse = await alone();
    await ayse.phone.offline();
    await ayse.phone.online({ keepaliveSec: 300 });
    await clock.advance('30m');
    expect(ayse.phone.frames.filter((frame) => frame.type === 'ping')).toHaveLength(6);
    expect(ayse.phone.connected).toBe(true);

    ayse.phone.vanish();
    await clock.advance('5m');
    expect(ayse.phone.connected).toBe(true);
    await clock.advance('20s');
    expect(ayse.phone.closeCode).toBe(4408);
  });
});

describe('the protocol', () => {
  test('welcomes with what the phone needs first, and keeps the pace between its limits', async () => {
    const ayse = await alone();
    await ayse.phone.offline();
    await ayse.phone.online({ keepaliveSec: 5 });
    expect(ayse.phone.frames[0]).toMatchObject({
      type: 'welcome',
      serverTime: clock.now().toISOString(),
      keepaliveSec: 60,
      configVersion: expect.any(Number),
      live: null,
    });
    await ayse.phone.say({ type: 'network', network: 'cellular', keepaliveSec: 100_000 });
    await clock.advance('7m');
    expect(ayse.phone.frames.filter((frame) => frame.type === 'ping')).toHaveLength(0);
    await clock.advance('1m');
    expect(ayse.phone.frames.filter((frame) => frame.type === 'ping')).toHaveLength(1);
  });

  test('answers calls exactly like HTTP', async () => {
    const ayse = await alone();
    const config = await ayse.phone.call('GET', '/device/config');
    expect(config.status).toBe(200);
    expect(config.body).toEqual(await ayse.phone.get('/config'));

    const activity = { at: clock.now().toISOString(), kind: 'unlock' };
    expect(await ayse.phone.call('POST', '/device/activity', activity)).toEqual({ status: 204, body: null });
    const wrong = await ayse.phone.call('POST', '/device/activity', { kind: 'nothing' });
    expect(wrong).toMatchObject({ status: 400, body: { error: { code: 'invalid_request' } } });
    const elsewhere = await ayse.phone.call('GET', '/me');
    expect(elsewhere).toMatchObject({ status: 400, body: { error: { code: 'invalid_request' } } });
    expect(ayse.phone.connected).toBe(true);
  });

  test('ignores frames it does not know and ends the talk when it makes no sense', async () => {
    const ayse = await alone();
    await ayse.phone.say({ type: 'news-from-2030' });
    await ayse.phone.say({ type: 'receipts', items: 'none' });
    expect(ayse.phone.connected).toBe(true);
    await ayse.phone.say('hello?');
    expect(ayse.phone.closeCode).toBe(4400);
  });

  test('a new connection replaces the old one of the same phone, and a tablet lives beside it', async () => {
    const ayse = await alone();
    const tablet = await kit.user('Ayşe', { email: ayse.email, kind: 'tablet' });
    expect(tablet.id).toBe(ayse.userId);
    await ayse.phone.online();
    expect(ayse.phone.frames.filter((frame) => frame.type === 'bye')).toEqual([
      { type: 'bye', reason: 'replaced' },
    ]);
    expect(kit.server.link.connected()).toBeGreaterThanOrEqual(2);

    await send(ayse, 'both');
    expect(names(ayse)).toEqual(['both']);
    expect(tablet.phone.received).toHaveLength(1);
  });

  test('a phone that was signed out is told so and cannot come back', async () => {
    const ayse = await alone();
    await ctx.link.revoke([ayse.phone.deviceId]);
    expect(ayse.phone.frames.at(-1)).toEqual({ type: 'bye', reason: 'revoked' });
    expect(ayse.phone.closeCode).toBe(4401);
  });

  test('over HTTP the waiting envelopes come with the sign of life, until they are confirmed', async () => {
    const ayse = await alone();
    await ayse.phone.offline();
    for (let i = 0; i < 25; i += 1) await send(ayse, String(i));

    const { envelopes } = await ayse.phone.beat();
    expect(envelopes).toHaveLength(20);
    expect((await ayse.phone.get('/envelopes')).items).toHaveLength(25);
    const items = envelopes.map(({ id }: { id: string }) => ({ id, state: 'delivered', at: clock.now() }));
    await ayse.phone.post('/receipts', { items });
    expect((await ayse.phone.beat()).envelopes).toHaveLength(5);
  });
});

test('receipts are announced once each, and only the phone that got the envelope can confirm it', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const heard: string[] = [];
  ctx.bus.on('link.receipt', ({ type, state, memberId, data }) => {
    heard.push([type, state, memberId === ayse.id, data.name].join(' '));
  });
  await send(ayse, 'x', { memberId: ayse.id });
  const push = ayse.phone.received[0];
  if (!push) throw new Error('nothing arrived');
  await can.phone.confirm(push, 'answered');
  await ayse.phone.confirm(push, 'ringing');
  await ayse.phone.confirm(push, 'ringing');
  expect(heard).toEqual(['test.note delivered true x', 'test.note ringing true x']);
});
