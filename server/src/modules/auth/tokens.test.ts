import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { refreshTokens, sessions } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

const kit = await createKit({ env: BEHIND_PROXY });
const { newPhone, screens, native } = createPhones(kit);

/** Somebody who has just signed in, and what their phone does with the tokens. */
async function signedIn(email: string) {
  const phone = newPhone();
  const first = await phone.signIn(email);
  const renew = ({ refreshToken }: Json) => phone.app.post('/auth/refresh', { refreshToken });
  const signOut = ({ refreshToken }: Json) => phone.app.post('/auth/logout', { refreshToken });
  return { phone, first, renew, signOut };
}
const cleanUp = async () => {
  await kit.ctx.cleanup.start();
  await kit.settle();
};
const isSignedIn = async (tokens: Json) => (await screens(tokens).get('/me').raw()).statusCode === 200;
const isProtected = async (tokens: Json) => (await native(tokens).get('/config').raw()).statusCode === 200;

describe('staying signed in', () => {
  test('the access lasts half an hour, and the phone renews it for as long as it is used', async () => {
    const { first, renew } = await signedIn('ayse@example.com');
    await kit.clock.advance('29m');
    expect(await isSignedIn(first)).toBe(true);
    await kit.clock.advance('1m');
    await screens(first).get('/me').fails('unauthorized');

    let tokens = first;
    for (let i = 0; i < 5; i += 1) {
      tokens = await renew(tokens);
      expect(await isSignedIn(tokens)).toBe(true);
      await kit.clock.advance('8h');
    }
  });

  test('an answer that was lost on the way costs nobody the sign-in', async () => {
    const { first, renew } = await signedIn('mehmet@example.com');

    // The phone asked three times and heard only the last answer.
    await renew(first);
    await renew(first);
    const heard = await renew(first);
    const next = await renew(heard);
    expect(await isSignedIn(next)).toBe(true);

    // An answer that was believed lost and came late is as good, as long as nobody has gone on with another one.
    const late = await renew(next);
    await renew(next);
    expect(await isSignedIn(await renew(late))).toBe(true);
  });

  test('two calls at the same moment are answered both', async () => {
    const { first, renew } = await signedIn('can@example.com');
    const [one, other] = await Promise.all([renew(first), renew(first)]);
    expect(await isSignedIn(one)).toBe(true);
    expect(await isSignedIn(await renew(other))).toBe(true);
  });

  test('a phone that lay in a drawer for more than a year goes on where it was', async () => {
    const { first, renew } = await signedIn('nermin@example.com');
    const second = await renew(first);
    // This answer never arrived, and then the phone was off.
    await renew(second);
    await kit.clock.jump('400d');
    await cleanUp();

    const back = await renew(second);
    expect(await isSignedIn(back)).toBe(true);
    expect(await isProtected(first)).toBe(true);
    await renew(back);
  });

  test('a phone that keeps losing the answer has to wait a little, and is not signed out for it', async () => {
    const { first, renew } = await signedIn('kemal@example.com');
    for (let i = 0; i < 20; i += 1) await renew(first);
    await renew(first).fails('rate_limited');
    await kit.clock.advance('1m');
    expect(await isSignedIn(await renew(first))).toBe(true);
  });

  test('only what is still needed is kept', async () => {
    const { first, renew } = await signedIn('elif@example.com');
    let tokens = first;
    for (let i = 0; i < 4; i += 1) tokens = await renew(tokens);
    await renew(tokens);
    await kit.clock.jump('31d');
    await cleanUp();

    const { user } = first;
    const left = await kit.ctx.db
      .select({ number: refreshTokens.number })
      .from(refreshTokens)
      .innerJoin(sessions, eq(sessions.id, refreshTokens.sessionId))
      .where(eq(sessions.userId, user.id));
    // The one that was used last and the one that came after it.
    expect(new Set(left.map(({ number }) => number))).toEqual(new Set([5, 6]));
    expect(await isSignedIn(await renew(tokens))).toBe(true);
  });
});

describe('a refresh token that was copied', () => {
  test('is worth nothing once the phone has gone on, and ends the sign-in', async () => {
    const { first, renew } = await signedIn('zeynep@example.com');
    const second = await renew(first);
    const third = await renew(second);

    await renew(first).fails('unauthorized');

    // Nobody knows which of the two is the thief, so both are out. The protection of the phone goes on.
    expect(await isSignedIn(third)).toBe(false);
    await renew(third).fails('unauthorized');
    expect(await isProtected(first)).toBe(true);
  });

  test('lets the thief in until the phone asks the next time, and then nobody', async () => {
    const { first, renew } = await signedIn('burak@example.com');
    const stolen = await renew(first);
    const mine = await renew(first);
    expect(await isSignedIn(stolen)).toBe(true);

    await renew(mine);
    await renew(stolen).fails('unauthorized');
    expect(await isSignedIn(stolen)).toBe(false);
    expect(await isSignedIn(mine)).toBe(false);
  });

  test('closes the open screens at once', async () => {
    const ayse = await kit.user('Ayşe');
    expect(ayse.screen.connected).toBe(true);
    const { app } = newPhone();
    const { refreshToken } = ayse.tokens;
    const second = await app.post('/auth/refresh', { refreshToken });
    await app.post('/auth/refresh', { refreshToken: second.refreshToken });
    await app.post('/auth/refresh', { refreshToken }).fails('unauthorized');

    expect(ayse.screen.connected).toBe(false);
    expect(ayse.phone.connected).toBe(true);
  });

  test('that we never gave out opens nothing and breaks nothing', async () => {
    const { first, phone } = await signedIn('derya@example.com');
    await phone.app.post('/auth/refresh', { refreshToken: 'x'.repeat(43) }).fails('unauthorized');
    await phone.app.post('/auth/logout', { refreshToken: 'x'.repeat(43) });
    expect(await isSignedIn(first)).toBe(true);
  });
});

describe('signing out', () => {
  test('ends the screens and the native part of this phone, and may be said twice', async () => {
    const { first, renew, signOut } = await signedIn('ece@example.com');
    const second = await renew(first);

    await signOut(second);
    await signOut(second);

    expect(await isSignedIn(second)).toBe(false);
    expect(await isProtected(first)).toBe(false);
    await renew(second).fails('unauthorized');
  });

  test('works with any token the phone ever had, also when it is asked for a new code', async () => {
    const { first, renew, signOut } = await signedIn('fatma@example.com');
    const second = await renew(first);
    await renew(second);
    await renew(first).fails('unauthorized');
    expect(await isProtected(first)).toBe(true);
    await kit.clock.jump('400d');
    await cleanUp();

    await signOut(second);
    expect(await isProtected(first)).toBe(false);
  });

  test('with a token from before does not end a later sign-in on the same phone', async () => {
    const { phone, first, signOut } = await signedIn('selin@example.com');
    await kit.clock.advance('1h');
    const again = await phone.signIn('selin@example.com');

    await signOut(first);
    expect(await isSignedIn(again)).toBe(true);
    expect(await isProtected(again)).toBe(true);
  });
});
