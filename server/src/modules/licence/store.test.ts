import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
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
  const word = { renews: true, store: 'play', givesAccess: true } as const;

  test('counts when the app asks for it, and only for the own licence', async () => {
    const selin = await signIn('Selin');
    await clock.jump('8d');
    const paidUntil = plus(clock.now(), '365d');
    ctx.licence.askWith(async () => ({ ...word, paidUntil }));
    const active = { state: 'active', until: iso(paidUntil), renews: true, store: 'play' };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(active);
    expect(await selin.get('/me/licence')).toMatchObject(active);
    expect(await selin.get('/notifications')).toBeDefined();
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
