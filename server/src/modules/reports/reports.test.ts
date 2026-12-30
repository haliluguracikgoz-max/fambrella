import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { reports, users } from '../../db/schema/index.ts';
import type { Client } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { joinLater, leave, openWith, say } from '../chat/testing.ts';
import { closeReport, decide, dueAt, openReports, readFile, readReport, takeBack } from './desk.ts';

const SUPPORT = 'support@example.com';
const kit = await createKit({ env: { MAIL_REPLY_TO: SUPPORT } });

const about = (kind: 'message' | 'photo' | 'member', targetId: string, more: object = {}) => ({
  id: randomUUID(),
  kind,
  targetId,
  reason: 'harassment',
  ...more,
});
const send = async (who: Client, body: { id: string }) => {
  await who.post('/reports', body);
  return body.id;
};
const read = async (id: string) => {
  const found = await readReport(kit.ctx, id);
  if (!found) throw new Error('There is no such report');
  return found;
};

const recording = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from('ftypM4A \0\0\0\0'),
  Buffer.alloc(900, 7),
]);
const picture = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 1]),
  Buffer.from([0xff, 0xda, 0, 4, 1, 1, 9, 9, 9, 9, 0xff, 0xd9]),
]);

async function speak(who: TestMember, conversationId: string) {
  const { userId: ownerId, familyId } = who;
  const file = await kit.ctx.media.store({ kind: 'voice', bytes: recording, ownerId, familyId });
  const voice = { mediaId: file.id, ms: 4000, wave: [10, 20] };
  return who.post(`/conversations/${conversationId}/messages`, { id: randomUUID(), kind: 'voice', voice });
}

describe('a report', () => {
  test('keeps the message as it was, whatever its author does afterwards', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const conversationId = await openWith(kemal, ayse);
    const { id: messageId, at } = await say(kemal, conversationId, 'Kimse sana inanmaz');

    const id = await send(ayse, about('message', messageId, { note: ' Her gün yazıyor ' }));
    await kemal.delete(`/messages/${messageId}`);
    await leave(kit, kemal);

    expect(await read(id)).toMatchObject({
      kind: 'message',
      reason: 'harassment',
      note: 'Her gün yazıyor',
      reporterId: ayse.userId,
      userId: kemal.userId,
      content: {
        by: 'Ayşe',
        about: 'Kemal',
        message: { id: messageId, where: 'direct', at, body: 'Kimse sana inanmaz', deletedAt: null },
      },
      closedAt: null,
    });
  });

  test('tells nobody in the family, and us nothing but that it is there', async () => {
    const { ayse, kemal, mehmet } = await kit.family({
      members: { ayse: 'owner', kemal: 'admin', mehmet: 'adult' },
    });
    const { id: messageId } = await say(kemal, ayse.familyId, 'Seni bulurum');
    kit.clear();
    const draft = about('message', messageId, { reason: 'danger', note: 'Korkuyorum' });

    await send(ayse, draft);
    // The answer was lost, and the phone asks again.
    await send(ayse, draft);

    for (const one of [ayse, kemal, mehmet]) {
      expect(kit.events(one)).toEqual([]);
      expect(one.phone.received).toEqual([]);
      expect(kit.mails(one.email)).toEqual([]);
    }
    const mails = kit.mails(SUPPORT);
    expect(mails).toHaveLength(1);
    expect(mails[0]?.subject).toBe('DANGER: a message was reported');
    expect(mails[0]?.text).toContain(`node scripts/reports.ts show ${draft.id}`);
    for (const secret of ['Ayşe', 'Kemal', 'Yılmaz', 'Seni bulurum', 'Korkuyorum', messageId]) {
      expect(`${mails[0]?.subject}${mails[0]?.html}${mails[0]?.text}`).not.toContain(secret);
    }
  });

  test('is in nobody’s file of data, and the file says so to everybody', async () => {
    const { ayse, kemal, mehmet } = await kit.family({
      members: { ayse: 'owner', kemal: 'adult', mehmet: 'adult' },
    });
    const id = await send(ayse, about('member', kemal.id));
    const files = await Promise.all(
      [ayse, kemal, mehmet].map(({ userId }) => kit.ctx.privacy.export(userId)),
    );
    expect(new Set(files.map((file) => file.reports)).size).toBe(1);
    expect(files[0]?.reports).toMatch(/^Bildirimler bu dosyada yer almaz\./);
    for (const file of files) expect(JSON.stringify(file)).not.toContain(id);
  });

  test('takes the recording and the photo along', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const spoken = await speak(kemal, ayse.familyId);
    const { id: photoId } = await kit.ctx.media.store({
      kind: 'photo',
      bytes: picture,
      ownerId: kemal.userId,
    });
    await ayse.post('/reports', about('photo', kemal.id)).fails('not_found');
    await kit.ctx.db.update(users).set({ photoId }).where(eq(users.id, kemal.userId));

    const voice = await send(ayse, about('message', spoken.id));
    const photo = await send(ayse, about('photo', kemal.id));
    await kemal.delete(`/messages/${spoken.id}`);
    await kit.ctx.media.remove(photoId);

    expect(await read(voice)).toMatchObject({
      content: { message: { body: null, voiceMs: 4000 } },
      fileSize: recording.length,
    });
    expect(await readFile(kit.ctx, voice)).toMatchObject({ type: 'audio/mp4', bytes: recording });
    expect((await read(photo)).content).toEqual({ by: 'Ayşe', about: 'Kemal' });
    expect(await readFile(kit.ctx, photo)).toMatchObject({ type: 'image/jpeg' });
  });

  test('is possible about somebody who has left, and about words that are already deleted', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const { id: messageId } = await say(kemal, ayse.familyId, 'Bunu görmedin');
    await kemal.delete(`/messages/${messageId}`);
    await leave(kit, kemal);

    const message = await send(ayse, about('message', messageId));
    const person = await send(ayse, about('member', kemal.id));

    expect(await read(message)).toMatchObject({
      userId: kemal.userId,
      content: { message: { body: null, deletedAt: expect.any(String) } },
    });
    expect(await read(person)).toMatchObject({ userId: kemal.userId, others: 1 });
  });

  test('nobody learns with it what they may not see', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const early = await say(ayse, ayse.familyId, 'Henüz kimse yok');
    const secret = await say(ayse, await openWith(ayse, mehmet), 'Can duymasın');
    await leave(kit, mehmet);
    await kit.clock.advance('1m');
    const nermin = await joinLater(kit, ayse.familyId, 'Nermin');

    await can.post('/reports', about('message', secret.id)).fails('not_found');
    await nermin.post('/reports', about('message', early.id)).fails('not_found');
    await nermin.post('/reports', about('member', mehmet.id)).fails('not_found');
    await ayse.post('/reports', about('member', kemal.id)).fails('not_found');
    await ayse.post('/reports', about('member', randomUUID())).fails('not_found');
    await kemal.user.post(`/families/${ayse.familyId}/reports`, about('member', ayse.id)).fails('not_found');
  });

  test('not about oneself, not without a reason, and not without end', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const own = await say(ayse, ayse.familyId, 'Ben');

    await ayse.post('/reports', about('member', ayse.id)).fails('invalid_request');
    await ayse.post('/reports', about('message', own.id)).fails('invalid_request');
    await ayse.post('/reports', about('member', kemal.id, { reason: 'boring' })).fails('invalid_request');
    await ayse
      .post('/reports', about('member', kemal.id, { note: 'x'.repeat(1001) }))
      .fails('invalid_request');

    for (let i = 0; i < 18; i += 1) await send(ayse, about('member', kemal.id));
    await ayse.post('/reports', about('member', kemal.id)).fails('rate_limited');
  });
});

describe('for whoever reads them', () => {
  test('harm to a child and danger come first, then the oldest', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const ids: string[] = [];
    for (const reason of ['other', 'sexual', 'danger', 'child']) {
      ids.push(await send(ayse, about('member', kemal.id, { reason })));
      await kit.clock.advance('1m');
    }
    const [other, sexual, danger, child] = ids;

    const waiting = (await openReports(kit.ctx)).filter((one) => ids.includes(one.id));

    expect(waiting.map((one) => one.id)).toEqual([danger, child, other, sexual]);
    const hours = waiting.map((one) => (dueAt(one).getTime() - one.createdAt.getTime()) / 3_600_000);
    expect(hours).toEqual([72, 24, 72, 72]);
    expect(waiting[0]).not.toHaveProperty('file');
    expect(kit.mails(SUPPORT).at(-1)?.subject).toBe('HARM TO A CHILD: a person was reported');
  });

  test('one is closed without anything, another suspends the account until that is taken back', async () => {
    const { ayse, kemal, mehmet } = await kit.family({
      name: 'Bizimkiler',
      members: { ayse: 'owner', kemal: 'adult', mehmet: 'adult' },
    });
    const harmless = await send(ayse, about('member', kemal.id));
    const serious = await send(mehmet, about('member', kemal.id));
    // So that the reader knows how easily the family can guess who it was.
    expect((await read(serious)).together).toEqual([{ name: 'Bizimkiler', people: 3 }]);

    expect(await closeReport(kit.ctx, harmless)).toBe(true);
    expect(await closeReport(kit.ctx, harmless)).toBe(false);
    expect((await kemal.me()).suspended).toBe(false);
    kit.clear();
    await decide(kit.ctx, serious, 'suspend');
    await kit.settle();

    expect((await kemal.me()).suspended).toBe(true);
    expect(kit.events(kemal, 'family.changed')).toHaveLength(1);
    expect([...kit.events(ayse), ...kit.events(mehmet)]).toEqual([]);
    expect(await read(harmless)).toMatchObject({ outcome: 'nothing', others: 1 });
    expect(await read(serious)).toMatchObject({ outcome: 'suspended', closedAt: kit.clock.now() });

    expect(await takeBack(kit.ctx, serious)).toBe(true);
    await kit.settle();
    expect((await kemal.me()).suspended).toBe(false);
    expect(await read(serious)).toMatchObject({ outcome: 'nothing' });
  });

  test('a suspension is taken back before the server has come to it: it never happens', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const id = await send(ayse, about('member', kemal.id));
    await decide(kit.ctx, id, 'suspend');
    expect(await takeBack(kit.ctx, id)).toBe(false);
    await kit.settle();
    expect((await kemal.me()).suspended).toBe(false);
    expect(await read(id)).toMatchObject({ outcome: null });
  });

  test('a report outlives the account, but not for ever', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    const decided = await send(ayse, about('member', kemal.id));
    const forgotten = await send(ayse, about('member', kemal.id));
    await closeReport(kit.ctx, decided);
    await kemal.phone.offline();
    await kemal.user.delete('/me', { confirm: true });
    const content = { by: 'Ayşe', about: 'A deleted account' };
    expect(await read(decided)).toMatchObject({ userId: null, content, together: [] });

    const cleanUpAfter = async (time: '89d' | '2d' | '275d') => {
      await kit.clock.jump(time);
      const runAt = kit.clock.now();
      await kit.ctx.jobs.schedule({ key: 'system:cleanup', kind: 'system.cleanup', runAt, payload: {} });
      await kit.settle();
      return Promise.all([decided, forgotten].map(async (id) => (await readReport(kit.ctx, id)) !== null));
    };
    expect(await cleanUpAfter('89d')).toEqual([true, true]);
    expect(await cleanUpAfter('2d')).toEqual([false, true]);
    expect(await cleanUpAfter('275d')).toEqual([false, false]);
    expect(await kit.ctx.db.$count(reports)).toBe(0);
  });
});

test('without an address of ours the report still waits', async () => {
  const quiet = await createKit();
  const { ayse, kemal } = await quiet.family({ members: { ayse: 'owner', kemal: 'adult' } });
  await ayse.post('/reports', about('member', kemal.id));
  expect(await openReports(quiet.ctx)).toHaveLength(1);
});
