import { afterEach, expect, test } from 'vitest';
import { mailSends } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import type { MailKind } from './index.ts';

const kit = await createKit({ env: { MAIL_DAILY_LIMIT: 10, MAIL_MONTHLY_LIMIT: 100 } });
const { ctx, clock } = kit;

const words = { key: 'common.buttonExpired' } as const;
let number = 0;
const send = (kind: MailKind, lang: 'en' | 'ar' = 'en') => {
  number += 1;
  return ctx.mailer.send({
    kind,
    to: 'ayse@example.com',
    key: `test:${number}`,
    reader: { lang, timezone: 'Europe/Istanbul' },
    subject: words,
    preview: words,
    title: words,
    paragraphs: [words],
  });
};
const sent = (count: number, sentAt = clock.now()) =>
  ctx.db.insert(mailSends).values(Array.from({ length: count }, () => ({ kind: 'otp', sentAt })));

afterEach(async () => {
  kit.clear();
  await ctx.db.delete(mailSends);
});

test('codes and invitations stop early, so that the copy of an SOS always gets through', async () => {
  await sent(3);
  await send('invite');
  await sent(2);
  await expect(send('invite')).rejects.toMatchObject({ code: 'mail_unavailable' });
  await send('otp');
  await send('otp');
  await expect(send('otp')).rejects.toMatchObject({ code: 'mail_unavailable' });
  for (let i = 0; i < 5; i += 1) await send('sos');
  expect(kit.mails('ayse@example.com').map((mail) => mail.kind)).toEqual([
    'invite',
    'otp',
    'otp',
    ...Array.from({ length: 5 }, () => 'sos'),
  ]);
  expect(kit.errors()).toHaveLength(2);
});

test('a new day in UTC begins with a full quota, a new month as well', async () => {
  await sent(8);
  await clock.to(new Date('2027-03-02T00:00:01.000Z'));
  await send('otp');
  await sent(80);
  await clock.to(new Date('2027-03-04T00:00:01.000Z'));
  await expect(send('otp')).rejects.toMatchObject({ code: 'mail_unavailable' });
  expect(kit.errors()).toHaveLength(1);
  await clock.to(new Date('2027-04-01T00:00:01.000Z'));
  await send('otp');
});

test('a mail that could not be sent uses up nothing', async () => {
  await sent(7);
  kit.mailProblem = '429 daily_quota_exceeded';
  await expect(send('otp')).rejects.toMatchObject({ code: 'mail_unavailable' });
  kit.mailProblem = null;
  expect(kit.errors()).toMatchObject([{ kind: 'otp', reason: '429 daily_quota_exceeded' }]);
  await send('otp');
});

test('Arabic reads from right to left', async () => {
  await send('sos', 'ar');
  await send('sos');
  const [arabic, english] = kit.mails('ayse@example.com');
  expect(arabic?.html).toContain('dir="rtl"');
  expect(english?.html).not.toContain('dir="rtl"');
});
