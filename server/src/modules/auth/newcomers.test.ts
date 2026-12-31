import { beforeEach, expect, test } from 'vitest';
import { mailSends } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

/** As many mails as we may send for nothing. */
const kit = await createKit({ env: { ...BEHIND_PROXY, MAIL_DAILY_LIMIT: 100 } });
const { ctx, clock } = kit;
const { newPhone } = createPhones(kit);

/** To this time of the same day in UTC, or of one so many days later. */
const at = (time: string, daysLater = 0) => {
  const then = new Date(clock.now().toISOString().replace(/T.*/, `T${time}:00Z`));
  return clock.jump(`${(then.getTime() - clock.now().getTime()) / 1000 + daysLater * 86_400}s`);
};
/** Every test begins with a new day on which nobody has asked for anything. */
beforeEach(async () => {
  await at('09:00', 2);
  kit.clear();
});

let number = 0;
/** Addresses that nobody has an account with. */
const stranger = () => `new${(number += 1)}@example.com`;
async function ask(email: string, ip: string) {
  const { statusCode, body } = await newPhone({ ip }).app.post('/auth/otp', { email, lang: 'tr' }).raw();
  await kit.settle();
  return { statusCode, body, code: kit.mails(email).at(-1)?.code };
}
/** How many of those who ask, one after the other, get a code. */
async function codes(count: number, ip: (i: number) => string, email = stranger): Promise<number> {
  let sent = 0;
  for (let i = 0; i < count; i += 1) if ((await ask(email(), ip(i))).code) sent += 1;
  return sent;
}
/** From places that have nothing to do with each other. */
const far = (i: number) => `203.${i}.113.7`;

test('a stranger who asks for one address after the other shuts out neither others who are new nor themselves', async () => {
  const ayse = await kit.user('Ayşe');
  const [home, near] = ['198.51.100.7', '198.51.100.8'];

  expect(await codes(12, () => home)).toBe(10);
  const { statusCode, body, code } = await ask(stranger(), home);
  expect(statusCode).toBe(200);
  const { newcomersFrom } = JSON.parse(body);
  expect(newcomersFrom).toMatch(/:00.000Z$/);
  // Ten in 24 hours.
  expect(Date.parse(newcomersFrom) - clock.now().getTime()).toBeLessThanOrEqual(2.4 * 3_600_000 + 60_000);
  expect(code).toBeUndefined();

  // From the same street five more, from anywhere else as before, and whoever has an account from everywhere.
  expect(await codes(7, () => near)).toBe(5);
  expect(await codes(1, far)).toBe(1);
  const phone = newPhone({ ip: home });
  await phone.signIn(ayse.email);

  await clock.to(newcomersFrom);
  expect((await ask(stranger(), home)).code).toMatch(/^\d{6}$/);
});

test('strangers from everywhere get a part of the day, spread over its hours, and the rest is for those with an account', async () => {
  const known = [];
  for (let i = 0; i < 45; i += 1) known.push(await kit.user(`Can${i}`));

  expect(await codes(30, far)).toBe(20);
  for (const time of ['15:00', '21:00']) {
    await at(time);
    expect(await codes(8, far)).toBe(5);
  }
  // Their day is over with 40 mails, also when ten of them were for others.
  for (const [i, { email }] of known.slice(0, 10).entries())
    expect((await ask(email, far(i))).code).toBeDefined();
  await at('23:30');
  const refused = await ask(stranger(), far(1));
  expect(refused.code).toBeUndefined();
  expect(JSON.parse(refused.body).newcomersFrom).toMatch(/T00:00:00.000Z$/);

  let got = 0;
  for (const [i, { email }] of known.slice(10).entries()) if ((await ask(email, far(i))).code) got += 1;
  expect(got).toBe(35);
});

test('what is left over is not for one caller alone, however many accounts they know', async () => {
  await ctx.db
    .insert(mailSends)
    .values(Array.from({ length: 40 }, () => ({ kind: 'invite', sentAt: clock.now() })));
  const known: string[] = [];
  for (let i = 0; i < 10; i += 1) known.push((await kit.user(`Elif${i}`)).email);

  const answers = [];
  for (const email of known) answers.push((await ask(email, '198.51.100.9')).statusCode);
  expect(answers).toEqual([...Array(8).fill(200), 429, 429]);
  expect((await ask(known[9] ?? '', '192.0.2.4')).code).toMatch(/^\d{6}$/);
});

test('no answer tells who has an account, also when only they get a code', async () => {
  await ctx.db
    .insert(mailSends)
    .values(Array.from({ length: 40 }, () => ({ kind: 'invite', sentAt: clock.now() })));
  const { email } = await kit.user('Zeynep');
  const other = stranger();
  const phone = newPhone();
  const steps = [
    (one: string) => phone.app.post('/auth/otp', { email: one, lang: 'tr' }).raw(),
    (one: string) => phone.app.post('/auth/otp', { email: one, lang: 'tr' }).raw(),
    (one: string) => phone.enter(one, '000000').raw(),
  ];
  for (const step of steps) {
    const [mine, theirs] = [await step(email), await step(other)];
    expect([mine.statusCode, mine.body]).toEqual([theirs.statusCode, theirs.body]);
  }
  await kit.settle();
  expect(kit.mails(email)).toHaveLength(1);
  expect(kit.mails(other)).toEqual([]);
});

test('nor can one count how many are left: a code counts the same whoever it is for', async () => {
  const { email } = await kit.user('Kemal');
  const roomAfter = async (one: string) => {
    await clock.jump('2d');
    await ask(one, '198.51.100.20');
    return codes(10, () => '198.51.100.20');
  };
  expect(await roomAfter(email)).toBe(await roomAfter(stranger()));
});

test('when only the mails of an SOS are left, everybody hears that no code can be sent', async () => {
  const { email } = await kit.user('Nermin');
  await ctx.db
    .insert(mailSends)
    .values(Array.from({ length: 80 }, () => ({ kind: 'otp', sentAt: clock.now() })));
  const answers = [await ask(email, far(1)), await ask(stranger(), far(1))];
  expect(answers.map(({ statusCode }) => statusCode)).toEqual([503, 503]);
  expect(answers[0]?.body).toBe(answers[1]?.body);
  expect(kit.errors()).toHaveLength(2);
});
