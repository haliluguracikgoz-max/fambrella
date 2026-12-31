import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { media } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { AppError } from '../errors.ts';
import { plus } from '../time.ts';
import { PER_DAY, roomFrom as from, type Sent } from './daily.ts';

const kit = await createKit();
const { ctx, clock } = kit;
const start = clock.now();
const MEGABYTE = 1024 * 1024;
const kept = { files: 50, bytes: 50 * MEGABYTE };
const roomFrom = (sent: Sent[], file: Pick<Sent, 'kind' | 'size'>) =>
  from(sent, file, new Map([['voice', kept]]));
/** When the file sent so many seconds after the first is a day old. */
const dayAfter = (seconds = 0) => new Date(start.getTime() + 86_400_000 + seconds * 1000);

/** So many files, one after the other within the first minutes. */
const files = (count: number, kind = 'photo', size = 1000, from = start): Sent[] =>
  Array.from({ length: count }, (_, i) => ({ kind, size, createdAt: new Date(from.getTime() + i * 1000) }));
const photo = { kind: 'photo', size: 1000 };
const voice = { kind: 'voice', size: 1000 };

test('after 200 files the next one has to wait until the first is a day old', () => {
  expect(roomFrom(files(199, 'voice'), voice)).toBeNull();
  expect(roomFrom(files(200, 'voice'), voice)).toEqual(dayAfter());
  // Sent before the limit was there: enough of them have to be over.
  expect(roomFrom(files(210, 'voice'), voice)).toEqual(dayAfter(10));
});

test('large files reach the limit sooner, and a small one may still have room', () => {
  const sent = files(PER_DAY.bytes / (10 * MEGABYTE) - 1, 'voice', 10 * MEGABYTE);
  expect(roomFrom(sent, { kind: 'voice', size: 10 * MEGABYTE })).toBeNull();
  expect(roomFrom(sent, { kind: 'voice', size: 11 * MEGABYTE })).toEqual(dayAfter());
  expect(roomFrom(sent, { kind: 'voice', size: 21 * MEGABYTE })).toEqual(dayAfter(1));
});

test('photos never use up what belongs to voices, and get back what voices have had', () => {
  const photos = files(PER_DAY.files - kept.files);
  expect(roomFrom(photos.slice(1), photo)).toBeNull();
  expect(roomFrom(photos, photo)).toEqual(dayAfter());
  for (let count = 0; count < kept.files; count += 1)
    expect(roomFrom([...photos, ...files(count, 'voice')], voice)).toBeNull();
  expect(roomFrom([...photos, ...files(kept.files, 'voice')], voice)).toEqual(dayAfter());

  const voices = files(kept.files, 'voice');
  expect(roomFrom([...voices, ...photos.slice(1)], photo)).toBeNull();

  const large = files((PER_DAY.bytes - kept.bytes) / (5 * MEGABYTE), 'photo', 5 * MEGABYTE);
  expect(roomFrom(large, photo)).toEqual(dayAfter());
  expect(roomFrom(large, { kind: 'voice', size: 3 * MEGABYTE })).toBeNull();
});

/** The first bytes of real ones; the rest does not matter to us. */
const PHOTO = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(40)]);
const VOICE = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A \0\0\0\0'), Buffer.alloc(40)]);

test('whoever has sent too much hears until when, and nobody else has to wait', async () => {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  const store = (ownerId: string, kind: 'photo' | 'voice') =>
    ctx.media.store({ kind, bytes: kind === 'voice' ? VOICE : PHOTO, ownerId });
  const first = clock.now();
  const until = plus(first, '24h');
  const old = files(150, 'photo', 1000, first).map((one) => ({
    ...one,
    id: randomUUID(),
    mime: 'image/png',
    ownerId: ayse.userId,
  }));
  await ctx.db.insert(media).values(old);

  await clock.advance('10h');
  const refused = await store(ayse.userId, 'photo').catch((error: unknown) => error);
  if (!(refused instanceof AppError) || !refused.text) throw new Error('It was taken');
  expect(refused).toMatchObject({ code: 'conflict', details: { until } });
  expect(ctx.t({ lang: 'tr', timezone: 'Europe/Istanbul' }, refused.text.key, refused.text.params)).toBe(
    'Son 24 saatte çok fazla dosya gönderdin. 2 Mart Salı 12:00 itibarıyla yeni bir fotoğraf ekleyebilirsin.',
  );
  await store(ayse.userId, 'voice');
  await store(mehmet.userId, 'photo');

  // What was taken away again takes no room.
  await ctx.media.remove(old[7]!.id);
  await store(ayse.userId, 'photo');
  await expect(store(ayse.userId, 'photo')).rejects.toMatchObject({ code: 'conflict' });
  await clock.to(until);
  await store(ayse.userId, 'photo');
});

test('many at the same moment do not get past the limit together', async () => {
  const { can } = await kit.family({ members: { can: 'owner' } });
  const ownerId = can.userId;
  await ctx.db.insert(media).values(
    files(197, 'voice', 1000, clock.now()).map((one) => ({
      ...one,
      id: randomUUID(),
      mime: 'audio/mp4',
      ownerId,
    })),
  );
  const answers = await Promise.allSettled(
    Array.from({ length: 8 }, () => ctx.media.store({ kind: 'voice', bytes: VOICE, ownerId })),
  );
  expect(answers.filter(({ status }) => status === 'fulfilled')).toHaveLength(3);
});
