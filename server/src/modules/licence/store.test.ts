import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { StoreWord, Year } from '../../core/licence.ts';
import { plus } from '../../core/time.ts';
import { licences } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const iso = (at: Date) => at.toISOString();
/** The phone is switched off right away, so that nothing but the licence happens in all these days. */
const signIn = async (name: string) => {
  const person = await kit.user(name, { licence: 'trial' });
  await person.phone.offline();
  return person;
};

describe('what the store says', () => {
  const word = { renews: true, store: 'play' as const, givesAccess: true, years: [] };

  test('counts when the app asks for it, and only for the own licence', async () => {
    const selin = await signIn('Selin');
    await clock.jump('8d');
    const paidUntil = plus(clock.now(), '365d');
    ctx.licence.askWith(async () => ({ ...word, paidUntil }));
    const active = {
      state: 'active',
      until: iso(paidUntil),
      renews: true,
      kind: 'subscription',
      store: 'play',
    };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(active);
    expect(await selin.get('/me/licence')).toMatchObject(active);
    for (let i = 0; i < 19; i += 1) await selin.post('/me/licence/refresh');
    await selin.post('/me/licence/refresh').fails('rate_limited');
  });

  test('is waited for at the end of the paid time, for three days at the most', async () => {
    const selin = await signIn('Selin');
    const paidUntil = plus(clock.now(), '10d');
    ctx.licence.askWith(async () => ({ ...word, paidUntil }));
    await selin.post('/me/licence/refresh');
    const asked: Date[] = [];
    ctx.licence.askWith(async () => {
      asked.push(clock.now());
      return null;
    });
    await clock.to(plus(paidUntil, '71h'));
    expect(asked[0]).toEqual(plus(paidUntil, '10m'));
    expect(asked.length).toBeGreaterThan(60);
    expect(await selin.get('/me/licence')).toMatchObject({ state: 'active', until: iso(paidUntil) });
    await clock.advance('1h');
    expect(await selin.get('/me/licence')).toMatchObject({ state: 'ended', until: iso(paidUntil) });

    // The payment went through all the time, only nobody could tell us.
    const next = plus(paidUntil, '365d');
    ctx.licence.askWith(async () => ({ ...word, paidUntil: next }));
    await clock.advance('1h');
    expect(await selin.get('/me/licence')).toMatchObject({ state: 'active', until: iso(next) });
  });

  test('keeps it open while the store tries to collect, and closes it when the money went back', async () => {
    const selin = await signIn('Selin');
    const paidUntil = plus(clock.now(), '10d');
    ctx.licence.askWith(async () => ({ ...word, paidUntil }));
    await selin.post('/me/licence/refresh');
    await clock.to(plus(paidUntil, '12d'));
    expect(await selin.get('/me/licence')).toMatchObject({ state: 'active', until: iso(paidUntil) });

    ctx.licence.askWith(async () => ({ ...word, paidUntil: plus(clock.now(), '300d'), givesAccess: false }));
    const ended = { state: 'ended', until: iso(clock.now()), renews: false };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(ended);
    await clock.advance('1d');
    expect(await selin.post('/me/licence/refresh')).toMatchObject(ended);
  });
});

test('an answer that was long on its way does not take back what was bought meanwhile', async () => {
  const selin = await signIn('Selin');
  await clock.jump('8d');
  const { licenceId } = await selin.get('/me/licence');
  const none = { paidUntil: null, renews: false, store: null, givesAccess: false, years: [] };
  let answer = (_: StoreWord) => {};
  ctx.licence.askWith(() => new Promise((resolve) => (answer = resolve)));
  const slow = ctx.licence.check(licenceId);
  await vi.waitFor(() => expect(answer.length).toBe(1));

  await clock.advance('5s');
  const paidUntil = plus(clock.now(), '365d');
  ctx.licence.askWith(async () => ({ paidUntil, renews: true, store: 'play', givesAccess: true, years: [] }));
  await selin.post('/me/licence/refresh');
  answer(none);
  await slow;
  expect(await selin.get('/me/licence')).toMatchObject({ state: 'active', until: iso(paidUntil) });
});

describe('a single year', () => {
  const none = { paidUntil: null, renews: false, store: null, givesAccess: false } as const;
  const bought: Year[] = [];
  let subscription: Omit<StoreWord, 'years'> = none;
  beforeEach(() => {
    bought.length = 0;
    subscription = none;
    ctx.licence.askWith(async () => ({ ...subscription, years: [...bought] }));
  });
  const buy = () => {
    const year: Year = {
      id: `purch${bought.length + 1}`,
      boughtAt: clock.now(),
      counts: true,
      store: 'play',
      isTest: false,
    };
    bought.push(year);
    return year;
  };

  test('begins after the free days, counts once and ends without another word', async () => {
    const selin = await signIn('Selin');
    const { until: trialEnds } = await selin.get('/me/licence');
    await clock.jump('2d');
    buy();
    const until = plus(new Date(trialEnds), '365d');
    const year = { state: 'active', until: iso(until), renews: false, kind: 'year', store: 'play' };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(year);
    expect(await selin.post('/me/licence/refresh')).toMatchObject(year);

    await clock.to(plus(until, '-1s'));
    expect(await selin.get('/me/licence')).toMatchObject(year);
    kit.clear();
    await clock.advance('1s');
    expect(await selin.get('/me/licence')).toMatchObject({ ...year, state: 'ended' });
    expect(kit.events(selin, 'licence.changed')).toHaveLength(1);
  });

  test('begins on the day it is bought when nothing is left', async () => {
    const selin = await signIn('Selin');
    await clock.jump('20d');
    const { boughtAt } = buy();
    await clock.jump('1d');
    const until = iso(plus(boughtAt, '365d'));
    expect(await selin.post('/me/licence/refresh')).toMatchObject({ state: 'active', until });
  });

  test('is added to the years and to the subscription that are still running', async () => {
    const selin = await signIn('Selin');
    await clock.jump('8d');
    const paidUntil = plus(clock.now(), '30d');
    subscription = { paidUntil, renews: false, store: 'play', givesAccess: true };
    buy();
    buy();
    const until = plus(paidUntil, '730d');
    expect(await selin.post('/me/licence/refresh')).toMatchObject({ until: iso(until), kind: 'year' });
    // Whoever is going to be asked for money again sees that and not the year.
    subscription = { ...subscription, renews: true };
    expect(await selin.post('/me/licence/refresh')).toMatchObject({
      until: iso(paidUntil),
      renews: true,
      kind: 'subscription',
    });
    // And when that ends the years are still there.
    subscription = none;
    expect(await selin.post('/me/licence/refresh')).toMatchObject({ until: iso(until), kind: 'year' });
  });

  test('goes with the money, and only that one', async () => {
    const selin = await signIn('Selin');
    await clock.jump('8d');
    const [first, second] = [buy(), buy()];
    const start = clock.now();
    await selin.post('/me/licence/refresh');
    await clock.jump('100d');
    first.counts = false;
    const one = { state: 'active', until: iso(plus(start, '365d')) };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(one);
    expect(await selin.post('/me/licence/refresh')).toMatchObject(one);
    second.counts = false;
    const ended = { state: 'ended', until: iso(clock.now()), kind: 'year' };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(ended);
    // One that we hear of only after it was given back never counted.
    buy().counts = false;
    expect(await selin.post('/me/licence/refresh')).toMatchObject(ended);
  });

  test('is asked about once more before it is over', async () => {
    const selin = await signIn('Selin');
    await clock.jump('8d');
    buy();
    const { until } = await selin.post('/me/licence/refresh');
    await clock.to(plus(new Date(until), '-2h'));
    // Bought again on another phone, and nobody has told us.
    buy();
    await clock.to(plus(new Date(until), '1h'));
    expect(await selin.get('/me/licence')).toMatchObject({
      state: 'active',
      until: iso(plus(new Date(until), '365d')),
    });
  });

  test('is in the export', async () => {
    const selin = await signIn('Selin');
    const { boughtAt } = buy();
    await selin.post('/me/licence/refresh');
    const { licence } = await selin.get('/me/export');
    expect(licence).toMatchObject({ kind: 'year', years: [{ boughtAt: iso(boughtAt), counts: true }] });
  });
});

test('a year after the end nothing is known about the address, unless the account is still there', async () => {
  const [gone, here] = [await signIn('Elif'), await signIn('Can')];
  const ids: string[] = [];
  for (const who of [gone, here]) ids.push((await who.get('/me/licence')).licenceId);
  await gone.delete('/me', { confirm: true });
  const left = async () => {
    const rows = await Promise.all(ids.map((id) => ctx.db.$count(licences, eq(licences.id, id))));
    return rows.join();
  };
  await ctx.cleanup.start();
  await clock.jump('370d');
  await kit.settle();
  expect(await left()).toBe('1,1');
  await clock.jump('3d');
  await kit.settle();
  expect(await left()).toBe('0,1');
});
