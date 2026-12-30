import { createHmac, randomUUID } from 'node:crypto';
import { afterEach, expect, test } from 'vitest';
import type { StoreWord } from '../../core/licence.ts';
import { plus } from '../../core/time.ts';
import { storeEvents } from '../../db/schema/index.ts';
import { createKit, type TestUser } from '../../testing/kit.ts';

const SECRET = 'whsec-only-for-this-test';
const AUTHORIZATION = 'Bearer only-for-this-test';
const kit = await createKit({
  env: { REVENUECAT_HOOK_SECRET: SECRET, REVENUECAT_HOOK_AUTHORIZATION: AUTHORIZATION },
});
const { ctx, clock } = kit;
const { app: without } = await createKit();

/** What RevenueCat would answer, and about whom it was asked. */
const bought = new Map<string, StoreWord>();
const asked: string[] = [];
ctx.licence.askWith(async (licenceId) => {
  asked.push(licenceId);
  return (
    bought.get(licenceId) ?? { paidUntil: null, renews: false, store: null, givesAccess: false, years: [] }
  );
});
afterEach(() => void asked.splice(0));

interface Sending {
  at?: Date;
  secret?: string;
  /** Empty: without it. */
  authorization?: string;
  signed?: string;
  /** Changed on the way. */
  sent?: string;
}
/** Calls as RevenueCat does. */
async function call(event: object, more: Sending = {}) {
  const { at = clock.now(), secret = SECRET, authorization = AUTHORIZATION } = more;
  // With spaces, so that it is not what `JSON.stringify` makes of it again.
  const body = JSON.stringify({ api_version: '1.0', event }, null, 2);
  const seconds = Math.floor(at.getTime() / 1000);
  const signature = createHmac('sha256', secret).update(`${seconds}.${body}`).digest('hex');
  const { signed = `t=${seconds},v1=${signature}` } = more;
  const { statusCode } = await kit.app.inject({
    method: 'POST',
    url: '/v1/hooks/revenuecat',
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...(authorization && { authorization }),
      ...(signed && { 'x-revenuecat-webhook-signature': signed }),
    },
    payload: more.sent ?? body,
  });
  await clock.advance('1s');
  await kit.settle();
  return statusCode;
}
const about = async (who: TestUser) => (await who.get('/me/licence')).licenceId as string;
const purchase = (id: string, more: object = {}) => ({
  id: randomUUID(),
  type: 'INITIAL_PURCHASE',
  app_user_id: id,
  original_app_user_id: id,
  aliases: [id],
  environment: 'PRODUCTION',
  ...more,
});

test('a purchase opens the app within seconds, without the app asking', async () => {
  const selin = await kit.user('Selin', { licence: 'trial' });
  const id = await about(selin);
  const until = plus(clock.now(), '365d');
  bought.set(id, { paidUntil: until, renews: true, store: 'play', givesAccess: true, years: [] });
  kit.clear();
  expect(await call(purchase(id))).toBe(200);
  expect(await selin.get('/me/licence')).toMatchObject({ state: 'active', until: until.toISOString() });
  expect(kit.events(selin, 'licence.changed')).toHaveLength(1);
});

test('the same call twice asks once', async () => {
  const id = await about(await kit.user('Deniz', { licence: 'trial' }));
  const event = purchase(id);
  expect([await call(event), await call(event)]).toEqual([200, 200]);
  expect(asked).toEqual([id]);
});

test('what the call says is not believed, only what RevenueCat answers', async () => {
  const kemal = await kit.user('Kemal', { licence: 'trial' });
  const id = await about(kemal);
  expect(await call(purchase(id, { expiration_at_ms: clock.now().getTime() + 1e12 }))).toBe(200);
  expect(asked).toEqual([id]);
  expect(await kemal.get('/me/licence')).toMatchObject({ state: 'trial' });
});

test('both are looked at when a subscription goes from one account to another', async () => {
  const [from, to] = [
    await kit.user('Can', { licence: 'trial' }),
    await kit.user('Elif', { licence: 'trial' }),
  ];
  const ids = [await about(from), await about(to)];
  const event = { id: randomUUID(), type: 'TRANSFER', transferred_from: [ids[0]], transferred_to: [ids[1]] };
  expect(await call(event)).toBe(200);
  expect(new Set(asked)).toEqual(new Set(ids));
});

test('about ids that are not ours nobody is asked, and their test call is answered', async () => {
  expect(await call(purchase('$RCAnonymousID:8069238d6049ce87cc529853916d624c'))).toBe(200);
  expect(await call({ id: randomUUID(), type: 'TEST', app_user_id: randomUUID() })).toBe(200);
  expect(asked).toEqual([]);
});

test('nobody else can call', async () => {
  const event = purchase(randomUUID());
  const now = clock.now();
  expect(await call(event, { authorization: 'Bearer something-else' })).toBe(401);
  expect(await call(event, { authorization: '' })).toBe(401);
  expect(await call(event, { secret: 'something else' })).toBe(401);
  expect(await call(event, { signed: '' })).toBe(401);
  expect(await call(event, { signed: 't=1,v1=' })).toBe(401);
  expect(await call(event, { sent: JSON.stringify({ event }) })).toBe(401);
  // Caught on the way and sent again later, or from the future.
  expect(await call(event, { at: plus(now, '-6m') })).toBe(401);
  expect(await call(event, { at: plus(now, '6m') })).toBe(401);
  expect(await ctx.db.$count(storeEvents)).toBeGreaterThan(0);
  expect(asked).toEqual([]);
  expect(await call(event, { at: plus(now, '-4m') })).toBe(200);
});

test('without its two secrets there is no such address', async () => {
  const { statusCode } = await without.inject({ method: 'POST', url: '/v1/hooks/revenuecat', payload: {} });
  expect(statusCode).toBe(404);
});
