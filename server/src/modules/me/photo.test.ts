import { expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { avatarOf, open, picture, sendPhoto } from './testing.ts';

const kit = await createKit();
const { ctx } = kit;

const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });

test('a photo is seen by the family, without the place where it was taken, until the next one', async () => {
  const { ayse, mehmet } = await home();
  const { status, body } = await sendPhoto(kit, ayse.user, picture(1));
  expect(status).toBe(200);
  const first = await avatarOf(mehmet, ayse.id);
  expect(body.user.avatar.photoUrl).toBe(first);
  expect(kit.events(mehmet, 'member.changed')).toMatchObject([{ data: { memberId: ayse.id } }]);
  expect(mehmet.phone.received.some((push) => push.type === 'config.changed')).toBe(true);
  const seen = await open(kit, first ?? '');
  expect(seen.status).toBe(200);
  expect(seen.bytes.includes('28.97')).toBe(false);
  expect(seen.bytes.length).toBeGreaterThan(10);

  await sendPhoto(kit, ayse.user, picture(2));
  const second = await avatarOf(mehmet, ayse.id);
  expect(second).not.toBe(first);
  expect((await open(kit, first ?? '')).status).toBe(404);
  expect((await open(kit, second ?? '')).status).toBe(200);

  await ayse.user.delete('/me/photo');
  await ayse.user.delete('/me/photo');
  expect(await avatarOf(mehmet, ayse.id)).toBeNull();
  expect((await open(kit, second ?? '')).status).toBe(404);
});

test('the address of a photo opens for a week at most, also for somebody who has left, and keeps its path', async () => {
  const { ayse, mehmet } = await home();
  await sendPhoto(kit, ayse.user, picture());
  const opens = async (url: string) => (await open(kit, url)).status === 200;
  const first = (await avatarOf(mehmet, ayse.id)) ?? '';
  await mehmet.post('/leave');

  await kit.clock.jump('3d');
  expect(await opens(first)).toBe(true);
  await kit.clock.jump('4d');
  expect(await opens(first)).toBe(false);
  const next: string = (await ayse.user.get('/me')).user.avatar.photoUrl;
  expect(await opens(next)).toBe(true);
  expect(new URL(next).pathname).toBe(new URL(first).pathname);

  // Some of before lived for two months, and end with the others.
  const now = kit.clock.now();
  kit.clock.set(new Date(now.getTime() - 4 * 86_400_000));
  expect(await opens(next)).toBe(false);
  kit.clock.set(now);
});

test('two phones that change it at the same moment leave one photo behind', async () => {
  const { ayse } = await home();
  const sent = await Promise.all([1, 2, 3].map((mark) => sendPhoto(kit, ayse.user, picture(mark))));
  const now = (await ayse.user.get('/me')).user.avatar.photoUrl;
  const open404 = [];
  for (const { body } of sent) {
    const { photoUrl } = body.user.avatar;
    if (photoUrl !== now) open404.push((await open(kit, photoUrl)).status);
  }
  expect((await open(kit, now)).status).toBe(200);
  expect(new Set(open404)).toEqual(new Set([404]));
});

test('only a picture is a photo, whatever the phone calls it, and not one that is too large', async () => {
  const { ayse } = await home();
  await sendPhoto(kit, ayse.user, picture());
  const { photoUrl } = (await ayse.user.get('/me')).user.avatar;
  const tooLarge = Buffer.concat([picture(), Buffer.alloc(6 * 1024 * 1024)]);
  const evenLarger = Buffer.alloc(9 * 1024 * 1024);
  for (const bytes of [Buffer.from('<script>'), Buffer.alloc(0), tooLarge, evenLarger]) {
    const { status, body } = await sendPhoto(kit, ayse.user, bytes);
    expect([status, body.error.code]).toEqual([400, 'invalid_request']);
  }
  await ayse.user.put('/me/photo', { file: 'me.jpg' }).fails('invalid_request');
  expect((await ayse.user.get('/me')).user.avatar.photoUrl).toBe(photoUrl);
});

test('whoever we have restricted after a report cannot write to others with a photo or a name either', async () => {
  const { ayse } = await home();
  await ayse.user.patch('/me', { displayName: 'Ayşe' });
  await sendPhoto(kit, ayse.user, picture());
  await ctx.accounts.suspend(ayse.userId);
  const { status, body } = await sendPhoto(kit, ayse.user, picture(2));
  expect([status, body.error.code]).toEqual([403, 'forbidden']);
  await ayse.user.patch('/me', { displayName: 'Bak buraya' }).fails('forbidden');
  await ayse.patch(`/members/${ayse.id}`, { displayName: 'Bak buraya' }).fails('forbidden');
  await ayse.patch(`/members/${ayse.id}`, { relation: 'Bak buraya' }).fails('forbidden');
  await ayse.patch('/', { name: 'Bak buraya' }).fails('forbidden');
  // Taking the photo away goes on, and so does everything an SOS needs. The app may send the old name along.
  await ayse.user.delete('/me/photo');
  await ayse.user.patch('/me', { displayName: 'Ayşe', phone: '+905550000009' });
});
