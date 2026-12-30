import { expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';

const kit = await createKit({ env: { APP_ENV: 'development' } });

test('in development the clock can be set and what is due is run by hand', async () => {
  const { ctx, clock } = kit;
  if (!ctx.dev) throw new Error('there should be a development part');
  const { can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  await can.phone.offline();
  const next = await ctx.dev.jobs.nextAt();
  if (!next) throw new Error('nothing is planned');
  ctx.dev.setTime(next);
  expect(clock.now()).toEqual(next);
  expect(await ctx.dev.jobs.runDue()).toBeGreaterThan(0);
  expect(ctx.dev.unconfirmed()).toBe(0);
});

test('mails are kept, the newest first, with their kind and the code', async () => {
  const { ctx } = kit;
  const reader = { lang: 'en', timezone: 'Europe/London' } as const;
  const words = { key: 'common.buttonExpired' } as const;
  const content = { reader, subject: words, preview: words, title: words, paragraphs: [words] };
  await ctx.mailer.send({ ...content, kind: 'otp', to: 'ayse@example.com', key: 'otp:1', code: '123456' });
  await ctx.mailer.send({ ...content, kind: 'sos', to: 'can@example.com', key: 'sos:1' });
  expect(ctx.dev?.mails()).toMatchObject([
    { kind: 'sos', to: 'can@example.com', code: null, at: kit.clock.now() },
    { kind: 'otp', to: 'ayse@example.com', code: '123456' },
  ]);
});
