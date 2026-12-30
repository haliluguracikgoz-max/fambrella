import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { licenceIdOf, type AskStore, type StoreWord, type Year } from '../../core/licence.ts';
import { later } from '../../core/time.ts';
import type { Store } from '../../db/schema/index.ts';

/** https://www.revenuecat.com/docs/api-v2/subscription-data-model, of which we read only this. */
const Moment = z
  .number()
  .nullable()
  .transform((ms) => (ms === null ? null : new Date(ms)));
const Subscription = z.object({
  gives_access: z.boolean(),
  store: z.string(),
  auto_renewal_status: z.string(),
  current_period_ends_at: Moment,
  /** Later than the current period when the next one is paid already. */
  ends_at: Moment,
});
type Subscription = z.output<typeof Subscription>;
/** Bought once. Our only such product is the single year. */
const Purchase = z.object({
  id: z.string(),
  purchased_at: z.number().transform((ms) => new Date(ms)),
  status: z.enum(['owned', 'refunded']),
  store: z.string(),
  /** `sandbox`: paid with a test card. */
  environment: z.string().optional(),
});
type Purchase = z.output<typeof Purchase>;
const listOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });

const STORES: Record<string, Store> = { play_store: 'play', app_store: 'app', mac_app_store: 'app' };
/** Not when the price went up and the person has not agreed yet: without a yes it ends. */
const RENEWS = ['will_renew', 'will_change_product', 'has_already_renewed'];
const NOTHING = { paidUntil: null, renews: false, store: null, givesAccess: false };

const endOf = (one: Subscription) => one.ends_at ?? one.current_period_ends_at;
/** Without an end it lasts longest. */
const lastsLonger = (a: Subscription, b: Subscription) => {
  const [endA, endB] = [endOf(a), endOf(b)];
  return !endA || (endB && later(endA, endB) === endA) ? a : b;
};

/** What one person has subscribed to, whatever RevenueCat knows of older subscriptions. */
export function newest(subscriptions: Subscription[]): Omit<StoreWord, 'years'> {
  const open = subscriptions.filter((one) => one.gives_access);
  const all = open.length > 0 ? open : subscriptions.filter(endOf);
  if (all.length === 0) return NOTHING;
  const one = all.reduce(lastsLonger);
  return {
    paidUntil: endOf(one),
    renews: one.gives_access && RENEWS.includes(one.auto_renewal_status),
    store: STORES[one.store] ?? null,
    givesAccess: one.gives_access,
  };
}

const yearOf = ({ id, purchased_at: boughtAt, status, store, environment }: Purchase): Year => ({
  id,
  boughtAt,
  counts: status === 'owned',
  store: STORES[store] ?? null,
  isTest: environment === 'sandbox',
});

/** They did not answer. That is not the same as "nothing was bought". */
class NoAnswer extends Error {}

/**
 * Reads at RevenueCat what somebody has bought. They know nothing of the person but the licence id. In production only
 * real purchases count; the testers of the shops pay with play money, and others only with `LICENCE_TEST_PURCHASES`.
 */
export function revenueCat(
  ctx: Ctx,
  { project, key }: { project: string; key: string },
  get: typeof fetch = fetch,
): AskStore {
  const { APP_ENV, LICENCE_SECRET, LICENCE_TEST_PURCHASES, REVIEW_ACCOUNTS } = ctx.env;
  const testers = new Set(REVIEW_ACCOUNTS.map(({ email }) => licenceIdOf(LICENCE_SECRET, email)));

  /** At most a hundred: nobody has bought so often. */
  const read = async <T extends z.ZodType>(
    licenceId: string,
    what: string,
    item: T,
  ): Promise<z.output<T>[]> => {
    const onlyReal = APP_ENV === 'production' && !LICENCE_TEST_PURCHASES && !testers.has(licenceId);
    const query = `limit=100${onlyReal ? '&environment=production' : ''}`;
    const customer = `https://api.revenuecat.com/v2/projects/${project}/customers/${licenceId}`;
    const response = await get(`${customer}/${what}?${query}`, {
      headers: { authorization: `Bearer ${key}`, 'user-agent': 'fambrella/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    // They learn of a customer only when the app opens the shop for the first time.
    if (response.status === 404) return [];
    if (response.ok) return listOf(item).parse(await response.json()).items;
    // Our key does not work: that is for us to repair, and nobody loses a licence meanwhile.
    const isOurs = response.status < 500 && response.status !== 429 && response.status !== 423;
    ctx.log[isOurs ? 'error' : 'warn']({ status: response.status, what }, 'RevenueCat refused to answer');
    throw new NoAnswer();
  };

  return async (licenceId) => {
    try {
      const [subscriptions, purchases] = await Promise.all([
        read(licenceId, 'subscriptions', Subscription),
        read(licenceId, 'purchases', Purchase),
      ]);
      return { ...newest(subscriptions), years: purchases.map(yearOf) };
    } catch (error) {
      if (!(error instanceof NoAnswer)) ctx.log.warn({ err: error }, 'RevenueCat did not answer');
      return null;
    }
  };
}
