import { expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

const [tester, buyer] = [
  { email: 'play@review.fambrella.online', code: '482913', ended: false },
  { email: 'play-buy@review.fambrella.online', code: '570246', ended: true },
];
const kit = await createKit({ env: { ...BEHIND_PROXY, REVIEW_ACCOUNTS: [tester, buyer] } });
const { ctx, clock } = kit;
const { newPhone, screens } = createPhones(kit);

const signedIn: { userId: string }[] = [];
ctx.bus.on('review.signedIn', async (event) => {
  // Whatever is prepared for them is there when the app asks for it.
  await ctx.db.execute('select pg_sleep(0.1)');
  signedIn.push(event);
});

test('whoever tests the app for a shop signs in with a code that never changes, without any mail', async () => {
  const phone = newPhone();
  // As often as somebody likes, and right after each other.
  for (let i = 0; i < 40; i += 1) await phone.app.post('/auth/otp', { email: tester.email, lang: 'en' });
  const { user } = await phone.enter('Play@Review.Fambrella.online', '482913');
  expect(user).toMatchObject({ email: tester.email });
  expect(signedIn).toEqual([{ userId: user.id }]);

  await clock.advance('30d');
  const another = newPhone();
  expect((await another.enter(tester.email, '482913')).user.id).toBe(user.id);
  // They see everything for ever, also after thirty days.
  expect(await ctx.licence.of(user.id)).toMatchObject({ state: 'active', until: null });
  const other = await newPhone().enter(buyer.email, '570246');
  expect(signedIn.slice(1)).toEqual([{ userId: user.id }, { userId: other.user.id }]);
  // And with this one they see the page that sells.
  expect(await ctx.licence.of(other.user.id)).toMatchObject({ state: 'ended', until: clock.now() });
  expect(await ctx.accounts.isReview(user.id)).toBe(true);

  await ctx.mailer.send({
    kind: 'sos',
    to: tester.email,
    reader: { lang: 'en', timezone: 'UTC' },
    key: 'x',
    subject: { key: 'auth.codeTitle' },
    preview: { key: 'auth.codeTitle' },
    title: { key: 'auth.codeTitle' },
    paragraphs: [],
  });
  expect(kit.mails(tester.email)).toEqual([]);
});

test('nobody else has such a code, and nobody else is one of them', async () => {
  const phone = newPhone();
  await phone.enter(buyer.email, tester.code).fails('code_invalid');
  await phone.enter('other@review.fambrella.online', tester.code).fails('code_expired');
  await phone.app.post('/auth/otp', { email: 'other@review.fambrella.online', lang: 'en' });
  expect(kit.mails('other@review.fambrella.online')).toEqual([]);

  const { user } = await phone.signIn('ayse@example.com');
  expect(await ctx.accounts.isReview(user.id)).toBe(false);
  await phone.code('mehmet@example.com');
  await phone.enter('mehmet@example.com', tester.code).fails('code_invalid');
});

test('a stranger who guesses shuts out themselves and none of the testers', async () => {
  const stranger = newPhone();
  for (const triesLeft of [4, 3, 2, 1, 0]) {
    const refused = await stranger.enter(tester.email, '000000').fails('code_invalid');
    expect(refused.details).toEqual({ triesLeft });
  }
  for (const code of ['000000', tester.code]) {
    expect((await stranger.enter(tester.email, code).fails('rate_limited')).details).toEqual({
      retryAfterSec: 120,
    });
  }
  await newPhone().enter(tester.email, tester.code);
  await clock.advance('10m');
  await stranger.enter(tester.email, tester.code);
});

test('after their account was deleted they begin anew', async () => {
  const phone = newPhone();
  const before = await phone.enter(tester.email, tester.code);
  await screens(before).get('/me');
  await ctx.accounts.delete(before.user.id);
  await screens(before).get('/me').fails('unauthorized');
  const after = await phone.enter(tester.email, tester.code);
  expect(after.user.id).not.toBe(before.user.id);
  expect(await ctx.accounts.isReview(after.user.id)).toBe(true);
});
