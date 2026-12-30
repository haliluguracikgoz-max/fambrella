import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import type { StoreWord } from '../../core/licence.ts';
import { plus } from '../../core/time.ts';
import { licences } from '../../db/schema/index.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';

/** Google wants twelve people to try the app for fourteen days, and only seven are free. */
const kit = await createKit();
const { clock } = kit;
const iso = (at: Date) => at.toISOString();
const NOTHING: StoreWord = { paidUntil: null, renews: false, store: null, givesAccess: false, years: [] };
let word = NOTHING;

/** The server starts again, with these settings from now on, and cleans up as it does every hour. */
const start = async (env: Parameters<typeof kit.restart>[0] = {}) => {
  await kit.restart(env);
  kit.ctx.licence.askWith(async () => word);
  await kit.ctx.cleanup.start();
  await clock.jump('1h');
};
beforeEach(async () => {
  word = NOTHING;
  await start({ LICENCE_OPEN_UNTIL: undefined, LICENCE_TEST_PURCHASES: false });
});
/** A day as somebody writes it into the settings: it begins at midnight. */
const inDays = (days: number) => new Date(`${iso(plus(clock.now(), `${days}d`)).slice(0, 10)}T00:00:00.000Z`);
/** With a clean-up on every day between 10:00 and 20:00, when somebody would be told that the end is near. */
const until = async (when: Date) => {
  while (plus(clock.now(), '8h') < when) await clock.jump('8h');
  await clock.to(when);
};

/** Their phones are switched off, so that nothing but the licence happens in all these days. */
const signIn = async (name: string) => {
  const who = await kit.user(name, { licence: 'trial' });
  await who.phone.offline();
  return who;
};
const family = async () => {
  const seats = {
    ayse: { role: 'owner', licence: 'trial' },
    mehmet: { role: 'adult', licence: 'trial' },
  } as const;
  const { ayse, mehmet } = await kit.family({ members: seats });
  for (const { phone } of [ayse, mehmet]) await phone.offline();
  return { ayse, mehmet };
};
const licenceOf = (who: TestUser) => who.get('/me/licence');
const isOff = async (viewer: TestMember, other: TestMember) => {
  const { members } = await viewer.get('/');
  return members.find(({ id }: { id: string }) => id === other.id).presence.off;
};
const told = async (who: TestUser, type: string) => {
  const { items } = await who.get('/notifications');
  return items.filter((item: { type: string }) => item.type === type);
};

describe('until the day that is set', () => {
  test('everybody has everything, and the seven days begin only then, at the hour of the first sign-in', async () => {
    const day = inDays(20);
    await start({ LICENCE_OPEN_UNTIL: day });
    const { ayse, mehmet } = await family();
    const [first, second] = [await licenceOf(ayse.user), await licenceOf(mehmet.user)];
    expect(first).toMatchObject({ state: 'trial', renews: false, kind: null });
    const ends = new Date(first.until);
    expect(ends >= plus(day, '7d') && ends < plus(day, '8d')).toBe(true);
    // Not at midnight, when it would wake them up, and not both in the same second.
    const { trialStartedAt } = await rowOf(ayse.user);
    expect(iso(ends).slice(11)).toBe(iso(trialStartedAt).slice(11));
    expect(second.until > first.until).toBe(true);

    // Nobody hears a word about paying, not even on the days on which their own seven would be over.
    await until(plus(ends, '-3d'));
    expect(await licenceOf(ayse.user)).toEqual(first);
    expect(await isOff(ayse, mehmet)).toBe(false);
    for (const { user } of [ayse, mehmet]) expect(await told(user, 'licence.ending')).toEqual([]);

    // Then it goes as it always does: two words before the end, and one to the family.
    await until(plus(ends, '-1m'));
    expect(await told(ayse.user, 'licence.ending')).toHaveLength(2);
    expect(await told(mehmet.user, 'member.off')).toEqual([]);
    await clock.advance('1m');
    expect(await licenceOf(ayse.user)).toMatchObject({ state: 'ended', until: first.until });
    expect(await told(mehmet.user, 'member.off')).toHaveLength(1);
  });

  test('and whoever comes after it has seven days like everybody', async () => {
    await start({ LICENCE_OPEN_UNTIL: inDays(2) });
    await clock.jump('3d');
    const selin = await signIn('Selin');
    expect(await licenceOf(selin)).toMatchObject({ state: 'trial', until: iso(plus(clock.now(), '7d')) });
  });
});

describe('when the setting changes', () => {
  test('whoever was switched off is on again, and the family no longer reads that they are off', async () => {
    const { ayse, mehmet } = await family();
    await kit.ctx.licence.grant(ayse.email);
    await clock.jump('8d');
    expect(await isOff(ayse, mehmet)).toBe(true);
    await mehmet.get('/feed').fails('licence_required');
    const began = (await rowOf(mehmet.user)).trialStartedAt;
    kit.clear();

    await start({ LICENCE_OPEN_UNTIL: inDays(20) });
    expect(await isOff(ayse, mehmet)).toBe(false);
    await mehmet.get('/feed');
    await ayse.phone.online();
    expect(ayse.phone.received.map(({ type }) => type)).not.toContain('member.off');
    await ayse.phone.offline();
    // When they came for the first time is not touched.
    expect((await rowOf(mehmet.user)).trialStartedAt).toEqual(began);
  });

  test('a later day is told at once, and what somebody has read is never taken back', async () => {
    await start({ LICENCE_OPEN_UNTIL: inDays(10) });
    const selin = await signIn('Selin');
    const before = await licenceOf(selin);
    const later = plus(new Date(before.until), '10d');
    await start({ LICENCE_OPEN_UNTIL: plus(inDays(20), '-1h') < later ? inDays(20) : inDays(19) });
    const now = await licenceOf(selin);
    expect(now).toEqual({ ...before, until: iso(later) });
    expect(kit.events(selin, 'licence.changed').at(-1)).toMatchObject({ data: { until: iso(later) } });

    for (const LICENCE_OPEN_UNTIL of [inDays(5), undefined]) {
      await start({ LICENCE_OPEN_UNTIL });
      expect(await licenceOf(selin)).toEqual(now);
    }
    const deniz = await signIn('Deniz');
    expect(await licenceOf(deniz)).toMatchObject({ until: iso(plus(clock.now(), '7d')) });
  });

  test('the testers of the shops still find the page that sells', async () => {
    const email = 'buy@review.fambrella.online';
    const REVIEW_ACCOUNTS = [{ email, code: '482913', ended: true }];
    await start({ REVIEW_ACCOUNTS, LICENCE_OPEN_UNTIL: inDays(20) });
    await kit.ctx.licence.begin(email, { used: true });
    const kate = await kit.user('Kate', { email, licence: 'trial' });
    await start();
    expect(await licenceOf(kate)).toMatchObject({ state: 'ended' });
  });
});

describe('a test card', () => {
  const year = (id: string, isTest: boolean) => {
    return { id, boughtAt: clock.now(), counts: true, store: 'play' as const, isTest };
  };

  test('buys half an hour, and after that everything is still free', async () => {
    await start({ LICENCE_OPEN_UNTIL: inDays(20), LICENCE_TEST_PURCHASES: true });
    const selin = await signIn('Selin');
    const free = await licenceOf(selin);
    await until(plus(new Date(`${iso(clock.now()).slice(0, 10)}T08:00:00.000Z`), '1d'));
    const bought = { ...NOTHING, paidUntil: plus(clock.now(), '30m'), store: 'play' as const };
    word = { ...bought, givesAccess: true };
    const active = { state: 'active', until: iso(bought.paidUntil) };
    expect(await selin.post('/me/licence/refresh')).toMatchObject(active);
    word = bought;
    await clock.advance('3h');
    expect(await licenceOf(selin)).toEqual(free);
    // Nothing was going to be switched off.
    expect(await told(selin, 'licence.ending')).toEqual([]);
  });

  test('buys nothing any more once the test is over, but nobody is switched off without a word', async () => {
    await start({ LICENCE_TEST_PURCHASES: true });
    const [selin, deniz] = [await signIn('Selin'), await signIn('Deniz')];
    const free = await licenceOf(deniz);
    word = { ...NOTHING, years: [year('test1', true)] };
    await selin.post('/me/licence/refresh');
    word = { ...NOTHING, years: [year('test2', true), year('real', false)] };
    await deniz.post('/me/licence/refresh');
    await clock.jump('20d');
    expect(await licenceOf(selin)).toMatchObject({ state: 'active', kind: 'year' });

    word = NOTHING;
    const now = clock.now();
    await start({ LICENCE_TEST_PURCHASES: false });
    const { state, until: ends } = await licenceOf(selin);
    expect(state).toBe('trial');
    expect(new Date(ends) >= plus(now, '7d')).toBe(true);
    // What was paid with real money stays, from the end of the free days on.
    const real = plus(new Date(free.until), '365d');
    expect(await licenceOf(deniz)).toMatchObject({ state: 'active', kind: 'year', until: iso(real) });
    // Seven days once, and not again every hour.
    await until(plus(new Date(ends), '-1m'));
    expect(await told(selin, 'licence.ending')).toHaveLength(2);
    await clock.advance('1m');
    expect(await licenceOf(selin)).toMatchObject({ state: 'ended', until: ends });
  });
});

test('the server says at every start that one of the two is on', async () => {
  const lines = async (env: Parameters<typeof start>[0]) => {
    const before = kit.logged().length;
    await start(env);
    return kit.logged().slice(before);
  };
  const both = await lines({ LICENCE_OPEN_UNTIL: inDays(9), LICENCE_TEST_PURCHASES: true });
  expect(both).toContain('LICENCE_OPEN_UNTIL is on');
  expect(both).toContain('LICENCE_TEST_PURCHASES is on');
  expect(await lines({ LICENCE_OPEN_UNTIL: inDays(-1) })).toContain('LICENCE_OPEN_UNTIL is over');
  expect(await lines({ LICENCE_OPEN_UNTIL: undefined, LICENCE_TEST_PURCHASES: false })).not.toContain(
    'LICENCE_',
  );
});

async function rowOf(who: TestUser) {
  const { licenceId } = await licenceOf(who);
  const row = await kit.ctx.db.query.licences.findFirst({ where: eq(licences.id, licenceId) });
  if (!row) throw new Error('Everybody has a licence');
  return row;
}
