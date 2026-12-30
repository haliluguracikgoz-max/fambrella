import { beforeEach, expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'dev.test': { name: string };
  }
}

const kit = await createKit({ env: { APP_ENV: 'development' } });
const other = await createKit();

const call = (method: 'GET' | 'POST', path: string, payload?: object, { app } = kit) =>
  app.inject({ method, url: `/v1/dev/${path}`, ...(payload && { payload }) });

const CALLS: ['GET' | 'POST', string, object?][] = [
  ['GET', 'mail?to=ayse@example.com'],
  ['GET', 'clock'],
  ['POST', 'clock', { advanceSec: 60 }],
  ['POST', 'plan', { familyId: crypto.randomUUID(), plan: 'plus' }],
];

test.each(CALLS)('%s /dev/%s exists nowhere but in development', async (method, path, body) => {
  const before = other.clock.now();
  const answer = await call(method, path, body, other);
  const unknown = await call(method, 'nothing', body, other);
  expect(answer.statusCode).toBe(404);
  expect(answer.json()).toEqual(unknown.json());
  expect(other.clock.now()).toEqual(before);
});

test('the newest mail comes first, with the code it shows', async () => {
  const reader = { lang: 'en', timezone: 'Europe/London' } as const;
  const words = { key: 'common.buttonExpired' } as const;
  const content = { reader, subject: words, preview: words, title: words, paragraphs: [words] };
  await kit.ctx.mailer.send({
    ...content,
    kind: 'otp',
    to: 'ayse@example.com',
    key: 'otp:1',
    code: '111111',
  });
  await kit.ctx.mailer.send({ ...content, kind: 'otp', to: 'can@example.com', key: 'otp:2', code: '222222' });
  await kit.ctx.mailer.send({ ...content, kind: 'sos', to: 'ayse@example.com', key: 'sos:1' });

  const hers = (await call('GET', 'mail?to=ayse@example.com')).json();
  expect(hers.items).toMatchObject([
    { kind: 'sos', code: null },
    { kind: 'otp', code: '111111', at: kit.clock.now().toISOString(), subject: expect.any(String) },
  ]);
  expect((await call('GET', 'mail')).json().items).toHaveLength(3);
});

/** What ran, and how many minutes after the start of the test. */
let ran: string[];
let start: number;
const plan = (name: string, minute: number) =>
  kit.ctx.jobs.schedule({
    key: `dev.test:${name}`,
    kind: 'dev.test',
    runAt: new Date(start + minute * 60_000),
    payload: { name },
  });
kit.ctx.jobs.handle('dev.test', async ({ name }) => {
  ran.push(`${name} ${(kit.clock.now().getTime() - start) / 60_000}`);
  if (name === 'first') await plan('follows', 20);
});
beforeEach(() => {
  ran = [];
  start = kit.clock.now().getTime();
});

test('the clock moves, and what is due on the way happens at its own time', async () => {
  await plan('late', 90);
  await plan('second', 30);
  await plan('first', 10);

  const answer = await call('POST', 'clock', { advanceSec: 3600 });

  const end = { now: new Date(start + 3_600_000).toISOString() };
  expect(ran).toEqual(['first 10', 'follows 20', 'second 30']);
  expect(answer.json()).toEqual(end);
  expect((await call('GET', 'clock')).json()).toEqual(end);
});

test('a server that was away does at the end what became due meanwhile', async () => {
  await plan('late', 90);
  await plan('second', 30);
  await plan('early', 10);

  await call('POST', 'clock', { advanceSec: 3600, away: true });

  expect(ran.toSorted()).toEqual(['early 60', 'second 60']);
});

test('two moves at once come one after the other', async () => {
  await Promise.all([call('POST', 'clock', { advanceSec: 60 }), call('POST', 'clock', { advanceSec: 60 })]);
  expect(kit.clock.now().getTime()).toBe(start + 120_000);
});

test('the clock can go back, for a family with a past', async () => {
  const to = new Date(kit.clock.now().getTime() - 7 * 24 * 60 * 60 * 1000);
  expect((await call('POST', 'clock', { to: to.toISOString() })).json()).toEqual({ now: to.toISOString() });
  expect((await call('POST', 'clock', { to: 'yesterday' })).statusCode).toBe(400);
  expect((await call('POST', 'clock', { advanceSec: -1 })).statusCode).toBe(400);
});

test('a family gets the paid plan, for a while', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const { familyId } = ayse;
  const until = new Date(kit.clock.now().getTime() + 24 * 60 * 60 * 1000);

  expect(
    (await call('POST', 'plan', { familyId, plan: 'plus', until: until.toISOString() })).statusCode,
  ).toBe(204);
  expect(await kit.ctx.plan.of(familyId)).toMatchObject({ plan: 'plus', until });
  await kit.clock.advance('25h');
  expect(await kit.ctx.plan.of(familyId)).toMatchObject({ plan: 'free' });

  const nobody = await call('POST', 'plan', { familyId: crypto.randomUUID(), plan: 'plus' });
  expect(nobody.statusCode).toBe(404);
});
