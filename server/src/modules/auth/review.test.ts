import { expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

const [withPlan, without] = [
  { email: 'play@review.fambrella.online', code: '482913', plus: true },
  { email: 'play-free@review.fambrella.online', code: '570246', plus: false },
];
const kit = await createKit({ env: { ...BEHIND_PROXY, REVIEW_ACCOUNTS: [withPlan, without] } });
const { ctx, clock } = kit;
const { newPhone, screens } = createPhones(kit);

const signedIn: { userId: string; plus: boolean }[] = [];
ctx.bus.on('review.signedIn', async (event) => {
  // Whatever is prepared for them is there when the app asks for it.
  await ctx.db.execute('select pg_sleep(0.1)');
  signedIn.push(event);
});

test('whoever tests the app for a shop signs in with a code that never changes, without any mail', async () => {
  const phone = newPhone();
  // As often as somebody likes, and right after each other.
  for (let i = 0; i < 40; i += 1) await phone.app.post('/auth/otp', { email: withPlan.email, lang: 'en' });
  const { user } = await phone.enter('Play@Review.Fambrella.online', '482913');
  expect(user).toMatchObject({ email: withPlan.email });
  expect(signedIn).toEqual([{ userId: user.id, plus: true }]);

  await clock.advance('30d');
  const another = newPhone();
  expect((await another.enter(withPlan.email, '482913')).user.id).toBe(user.id);
  const free = await newPhone().enter(without.email, '570246');
  expect(signedIn.slice(1)).toEqual([
    { userId: user.id, plus: true },
    { userId: free.user.id, plus: false },
  ]);
  expect(await ctx.accounts.isReview(user.id)).toBe(true);

  await ctx.mailer.send({
    kind: 'sos',
    to: withPlan.email,
    reader: { lang: 'en', timezone: 'UTC' },
    key: 'x',
    subject: { key: 'auth.codeTitle' },
    preview: { key: 'auth.codeTitle' },
    title: { key: 'auth.codeTitle' },
    paragraphs: [],
  });
  expect(kit.mails(withPlan.email)).toEqual([]);
});

test('nobody else has such a code, and nobody else is one of them', async () => {
  const phone = newPhone();
  await phone.enter(without.email, withPlan.code).fails('code_invalid');
  await phone.enter('other@review.fambrella.online', withPlan.code).fails('code_expired');
  await phone.app.post('/auth/otp', { email: 'other@review.fambrella.online', lang: 'en' });
  expect(kit.mails('other@review.fambrella.online')).toEqual([]);

  const { user } = await phone.signIn('ayse@example.com');
  expect(await ctx.accounts.isReview(user.id)).toBe(false);
  await phone.code('mehmet@example.com');
  await phone.enter('mehmet@example.com', withPlan.code).fails('code_invalid');
});

test('a stranger who guesses shuts out themselves and none of the testers', async () => {
  const stranger = newPhone();
  for (const triesLeft of [4, 3, 2, 1, 0]) {
    const refused = await stranger.enter(withPlan.email, '000000').fails('code_invalid');
    expect(refused.details).toEqual({ triesLeft });
  }
  for (const code of ['000000', withPlan.code]) {
    expect((await stranger.enter(withPlan.email, code).fails('rate_limited')).details).toEqual({
      retryAfterSec: 120,
    });
  }
  await newPhone().enter(withPlan.email, withPlan.code);
  await clock.advance('10m');
  await stranger.enter(withPlan.email, withPlan.code);
});

test('after their account was deleted they begin anew', async () => {
  const phone = newPhone();
  const before = await phone.enter(withPlan.email, withPlan.code);
  await screens(before).get('/me');
  await ctx.accounts.delete(before.user.id);
  await screens(before).get('/me').fails('unauthorized');
  const after = await phone.enter(withPlan.email, withPlan.code);
  expect(after.user.id).not.toBe(before.user.id);
  expect(await ctx.accounts.isReview(after.user.id)).toBe(true);
});
