import { expect, test } from 'vitest';
import { licenceIdOf } from '../../core/licence.ts';
import { plus } from '../../core/time.ts';
import { createKit } from '../../testing/kit.ts';
import { newest, revenueCat } from './revenuecat.ts';

const kit = await createKit({
  env: {
    APP_ENV: 'development',
    REVIEW_ACCOUNTS: [{ email: 'play@review.fambrella.online', code: '482913', ended: true }],
  },
});
const { ctx, clock } = kit;
const NOTHING = { paidUntil: null, renews: false, store: null, givesAccess: false };

/** A subscription as they write it, with much that we do not read. */
const subscription = (more: Record<string, unknown> = {}) => ({
  object: 'subscription',
  id: 'sub1ab2c3d4e5',
  status: 'active',
  gives_access: true,
  store: 'play_store',
  environment: 'production',
  auto_renewal_status: 'will_renew',
  current_period_ends_at: clock.now().getTime() + 1000,
  ends_at: clock.now().getTime() + 1000,
  ...more,
});
const at = (day: string) => Date.parse(`${day}T12:00:00.000Z`);

/** A single year as they write it. */
const purchase = (more: Record<string, unknown> = {}) => ({
  object: 'purchase',
  id: 'purch1ab2c3d4e5',
  purchased_at: clock.now().getTime(),
  quantity: 1,
  status: 'owned',
  store: 'play_store',
  environment: 'production',
  ...more,
});
const list = (...items: object[]) => Response.json({ object: 'list', items, next_page: null });
type Answer = () => Response | Promise<Response>;
interface Laid {
  subscriptions?: Answer;
  purchases?: Answer;
}

/** Asks with answers that are laid down, and tells what went out. */
async function ask(
  { subscriptions = () => list(), purchases = () => list() }: Laid,
  licenceId = licenceIdOf('x', 'ayse@example.com'),
  LICENCE_TEST_PURCHASES = false,
) {
  const calls: { url: string; key: string | null }[] = [];
  const get = async (url: string, init: RequestInit) => {
    calls.push({ url, key: new Headers(init.headers).get('authorization') });
    return url.includes('/purchases') ? purchases() : subscriptions();
  };
  const production = { ...ctx, env: { ...ctx.env, APP_ENV: 'production' as const, LICENCE_TEST_PURCHASES } };
  const askThem = revenueCat(production, { project: 'proj1', key: 'sk_test' }, get as typeof fetch);
  return { word: await askThem(licenceId, NOTHING), calls, licenceId };
}

test('two questions about an id that says nothing, and the answer in our words', async () => {
  const until = plus(clock.now(), '365d');
  const bought = subscription({ current_period_ends_at: until.getTime(), ends_at: until.getTime() });
  const { word, calls, licenceId } = await ask({
    subscriptions: () => list(bought),
    purchases: () =>
      list(
        purchase(),
        purchase({ id: 'purch2', status: 'refunded', store: 'app_store', environment: 'sandbox' }),
      ),
  });
  const boughtAt = clock.now();
  expect(word).toEqual({
    paidUntil: until,
    renews: true,
    store: 'play',
    givesAccess: true,
    years: [
      { id: 'purch1ab2c3d4e5', boughtAt, counts: true, store: 'play', isTest: false },
      { id: 'purch2', boughtAt, counts: false, store: 'app', isTest: true },
    ],
  });
  const customer = `https://api.revenuecat.com/v2/projects/proj1/customers/${licenceId}`;
  const key = 'Bearer sk_test';
  expect(calls).toEqual([
    { url: `${customer}/subscriptions?limit=100&environment=production`, key },
    { url: `${customer}/purchases?limit=100&environment=production`, key },
  ]);
});

test('play money counts for the testers of the shops only, and for everybody as long as we test', async () => {
  const tester = licenceIdOf(ctx.env.LICENCE_SECRET, 'play@review.fambrella.online');
  for (const { calls } of [await ask({}, tester), await ask({}, undefined, true)]) {
    expect(calls.map(({ url }) => url).join()).not.toContain('environment');
  }
});

test('whom they do not know has bought nothing', async () => {
  const missing = () => new Response('{}', { status: 404 });
  expect((await ask({})).word).toEqual({ ...NOTHING, years: [] });
  expect((await ask({ subscriptions: missing, purchases: missing })).word).toEqual({ ...NOTHING, years: [] });
});

test('trouble on their side or with our key is no answer, and never a "no"', async () => {
  const troubles: Answer[] = [
    ...[401, 403, 423, 429, 500, 503].map((status) => () => new Response('{}', { status })),
    () => Promise.reject(new TypeError('fetch failed')),
    () => new Response('<html>'),
    () => Response.json({ items: [{ id: 7 }] }),
  ];
  for (const trouble of troubles) {
    expect((await ask({ subscriptions: trouble })).word, String(trouble)).toBeNull();
    // Half an answer is none either: a year that somebody has paid for could be missing in it.
    expect((await ask({ purchases: trouble })).word, String(trouble)).toBeNull();
  }
  // Only what we have to repair is an error in the log.
  expect(new Set(kit.errors().map(({ status }) => status))).toEqual(new Set([401, 403]));
});

test('of several subscriptions the one counts that opens the app for longest', () => {
  const word = (...all: Partial<Parameters<typeof newest>[0][number]>[]) =>
    newest(
      all.map((one) => ({
        gives_access: true,
        store: 'play_store',
        auto_renewal_status: 'will_renew',
        current_period_ends_at: null,
        ends_at: null,
        ...one,
      })),
    );
  const [march, may, june] = [
    new Date(at('2028-03-01')),
    new Date(at('2028-05-01')),
    new Date(at('2028-06-01')),
  ];

  expect(
    word({ ends_at: march }, { ends_at: june, gives_access: false }, { ends_at: may, store: 'app_store' }),
  ).toEqual({
    paidUntil: may,
    renews: true,
    store: 'app',
    givesAccess: true,
  });
  // The next year is paid already.
  expect(word({ current_period_ends_at: march, ends_at: may })).toMatchObject({ paidUntil: may });
  expect(word({ current_period_ends_at: march })).toMatchObject({ paidUntil: march });
  // Given by us at RevenueCat, without an end.
  expect(word({ ends_at: may }, { store: 'promotional' })).toMatchObject({ paidUntil: null, store: null });
});

test('it is renewed unless the person has stopped it, or has to agree to a new price first', () => {
  const renews = (auto_renewal_status: string, gives_access = true) =>
    newest([
      {
        gives_access,
        store: 'play_store',
        auto_renewal_status,
        current_period_ends_at: null,
        ends_at: new Date(at('2028-03-01')),
      },
    ]).renews;
  expect(['will_renew', 'will_change_product', 'has_already_renewed'].map((one) => renews(one))).toEqual([
    true,
    true,
    true,
  ]);
  expect(
    ['will_not_renew', 'will_pause', 'requires_price_increase_consent'].map((one) => renews(one)),
  ).toEqual([false, false, false]);
  expect(renews('will_renew', false)).toBe(false);
});
