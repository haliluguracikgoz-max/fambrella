import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { LANGS, notificationPrefs } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { conversation, leave, openWith, read, readers, say } from './testing.ts';

const kit = await createKit();

describe('a notification', () => {
  test('one per conversation, always with the newest message', async () => {
    const { ayse, mehmet } = await kit.family({
      name: 'Bizimkiler',
      members: { ayse: 'owner', mehmet: 'adult' },
    });
    const id = ayse.familyId;

    await say(mehmet, id, 'Ekmek\nvar mı?');
    await say(mehmet, id, 'Süt de alayım mı?');

    expect(kit.pushes(ayse)).toMatchObject([
      {
        type: 'chat.message',
        title: 'Bizimkiler',
        // The phone writes the name of the face in front of it, so it does not stand here as well.
        body: 'Ekmek var mı?',
        priority: 'normal',
        data: { conversationId: id, unread: 1 },
        notify: {
          channel: 'chat',
          tag: `chat:${id}`,
          link: `/chat/${id}`,
          face: { name: 'Mehmet' },
          actions: [
            { id: 'reply', label: 'Yanıtla', input: 'text' },
            { id: 'read', label: 'Okundu olarak işaretle' },
          ],
        },
      },
      {
        body: 'Süt de alayım mı?',
        data: { conversationId: id, unread: 2 },
        notify: { tag: `chat:${id}`, note: '1 okunmamış mesaj daha' },
      },
    ]);
    expect(kit.pushes(ayse)[0]?.notify).not.toHaveProperty('note');
    expect(kit.pushes(mehmet)).toEqual([]);
    // Chat is not repeated in the list of notifications.
    expect(kit.events(ayse, 'notification.added')).toEqual([]);
  });

  test('a private one is titled with the name, and everybody reads it in their language', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' } },
    });
    const id = await openWith(ayse, john);

    await say(ayse, id, 'مرحبا');
    await say(ayse, id, 'Merhaba');
    await say(ayse, id, 'Hello');

    expect(kit.pushes(john).map(({ title, body, notify }) => [title, body, notify?.note])).toEqual([
      ['Ayşe', 'مرحبا', undefined],
      ['Ayşe', 'Merhaba', '1 more unread message'],
      ['Ayşe', 'Hello', '2 more unread messages'],
    ]);
  });

  test('says in every language who wrote only once: as the face', async () => {
    const { mehmet, ...others } = await kit.family({
      name: 'Bizimkiler',
      members: { mehmet: 'owner', ...readers },
    });
    await say(mehmet, mehmet.familyId, 'Ekmek var mı?');
    await say(mehmet, mehmet.familyId, 'Süt de alayım mı?');

    const notes = LANGS.map((lang) => {
      const { title, body, notify } = kit.pushes(others[lang]).at(-1) ?? {};
      expect([lang, title, body]).toEqual([lang, 'Bizimkiler', 'Süt de alayım mı?']);
      expect(notify?.face?.name).toBe('Mehmet');
      return notify?.note;
    });
    expect(new Set(notes).size).toBe(LANGS.length);
    for (const note of notes) expect(note).not.toMatch(/Mehmet|Süt|\n/);
  });

  test('a very long text is cut between two letters', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);

    await say(ayse, id, '👨‍👩‍👧‍👦'.repeat(300));

    const body = kit.pushes(mehmet)[0]?.body ?? '';
    expect(body.endsWith('👨‍👩‍👧‍👦…')).toBe(true);
    expect(body.length).toBeLessThanOrEqual(301);
  });

  test('a phone that was off gets one, and the others learn when it arrived', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await mehmet.phone.offline();
    await say(ayse, id, 'Bir');
    await say(ayse, id, 'İki');
    await kit.clock.jump('30h');
    expect((await conversation(ayse, id)).last.deliveredTo).toEqual([]);

    await mehmet.phone.online();

    expect(kit.pushes(mehmet)).toMatchObject([
      { body: 'İki', data: { unread: 2 }, notify: { note: '1 okunmamış mesaj daha' } },
    ]);
    const { items } = await ayse.get(`/conversations/${id}/messages`);
    expect(items).toMatchObject([{ deliveredTo: [mehmet.id] }, { deliveredTo: [mehmet.id] }]);
  });
});

describe('without opening the app', () => {
  test('a reply is sent once, and what it answers counts as read', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await say(ayse, id, 'Neredesin?');
    const [push] = kit.pushes(mehmet);
    if (!push) throw new Error('No notification');
    kit.clear();

    await mehmet.phone.press(push, 'reply', '  Köprüdeyim ');
    await mehmet.phone.press(push, 'reply', '  Köprüdeyim ');

    expect(await read(ayse, id)).toEqual(['Neredesin?', 'Köprüdeyim']);
    expect(kit.events(ayse, 'chat.status')).toMatchObject([
      { data: { memberId: mehmet.id, readUpTo: expect.any(String) } },
      { data: { memberId: ayse.id, readUpTo: null } },
    ]);
    expect(kit.pushes(ayse).map((one) => one.body)).toEqual(['Köprüdeyim']);
    // The answered notification disappears.
    expect(mehmet.phone.received).toMatchObject([{ type: 'cancel', data: { tag: `chat:${id}` } }]);
  });

  test('an empty reply sends nothing', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await say(ayse, id, 'Neredesin?');
    const [push] = kit.pushes(mehmet);
    if (!push) throw new Error('No notification');

    await mehmet.phone.press(push, 'reply', '   ');

    expect(await read(ayse, id)).toEqual(['Neredesin?']);
  });

  test('a reply longer than a message arrives as far as it fits', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await say(ayse, id, 'Neredesin?');
    const [push] = kit.pushes(mehmet);
    if (!push) throw new Error('No notification');

    await mehmet.phone.press(push, 'reply', 'Köprü'.repeat(1000));

    expect((await read(ayse, id)).at(-1)).toBe('Köprü'.repeat(800));
  });

  test('marked as read, but only up to the message that was shown', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await say(ayse, id, 'Bir');
    await say(ayse, id, 'İki');
    const [first, second] = kit.pushes(mehmet);
    if (!first || !second) throw new Error('No notification');
    kit.clear();

    await mehmet.phone.press(first, 'read');
    expect((await conversation(mehmet, id)).unread).toBe(1);
    expect(mehmet.phone.received).toEqual([]);

    await mehmet.phone.press(second, 'read');
    expect((await conversation(mehmet, id)).unread).toBe(0);
    expect(mehmet.phone.received).toMatchObject([{ type: 'cancel' }]);
  });

  test('the button of somebody who has left does nothing any more', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await say(ayse, ayse.familyId, 'Neredesin?');
    const [push] = kit.pushes(mehmet);
    if (!push) throw new Error('No notification');
    kit.clear();

    await leave(kit, mehmet);

    expect(mehmet.phone.received.map(({ type }) => type)).toContain('cancel');
    await expect(mehmet.phone.press(push, 'reply', 'Alo')).rejects.toThrow('gone');
    expect(await read(ayse, ayse.familyId)).toEqual(['Neredesin?']);
  });
});

describe('quiet', () => {
  test('muted, or chat switched off: nothing is shown, and nobody else can tell', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const id = ayse.familyId;
    expect(await mehmet.patch(`/conversations/${id}`, { muted: true })).toMatchObject({ muted: true });
    await kit.ctx.db.insert(notificationPrefs).values({ memberId: can.id, chat: false });

    const { id: messageId } = await say(ayse, id, 'Kimse yok mu?');

    for (const one of [mehmet, can]) {
      expect(one.phone.received).toMatchObject([{ type: 'chat.message', notify: null, data: { messageId } }]);
    }
    expect((await conversation(ayse, id)).last.deliveredTo).toEqual([mehmet.id, can.id]);
    // It still counts in the app.
    expect(await conversation(mehmet, id)).toMatchObject({ unread: 1, muted: true });

    await mehmet.patch(`/conversations/${id}`, { muted: false });
    await say(ayse, id, 'Alo?');
    expect(kit.pushes(mehmet)).toHaveLength(1);
  });

  test('a private conversation stays loud when the family is muted', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await mehmet.patch(`/conversations/${ayse.familyId}`, { muted: true });

    await say(ayse, await openWith(ayse, mehmet), 'Önemli');

    expect(kit.pushes(mehmet).map((push) => push.body)).toEqual(['Önemli']);
  });
});

describe('somebody whose app is off', () => {
  test('gets nothing, and nothing looks as if they had it, until they have a licence again', async () => {
    const { ayse, mehmet } = await kit.family({
      members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' } },
    });
    const id = await openWith(ayse, mehmet);
    await kit.clock.jump('6d');
    // Who has muted a conversation gets its messages in another way than the others.
    await mehmet.patch(`/conversations/${ayse.familyId}`, { muted: true });
    await mehmet.phone.offline();
    await say(ayse, id, 'Yarın geliyor musun?');
    await kit.clock.jump('2d');
    expect(await mehmet.user.get('/me/licence')).toMatchObject({ state: 'ended' });
    await mehmet.phone.online();
    kit.clear();

    await say(ayse, id, 'Orada mısın?');
    await say(ayse, ayse.familyId, 'Yemek hazır');

    expect(mehmet.phone.received.filter(({ type }) => type === 'chat.message')).toEqual([]);
    const reached = async () =>
      Promise.all([id, ayse.familyId].map(async (one) => (await conversation(ayse, one)).last.deliveredTo));
    expect(await reached()).toEqual([[], []]);
    expect(kit.events(ayse, 'chat.status').filter(({ data }) => data.memberId === mehmet.id)).toEqual([]);

    await kit.ctx.licence.grant(mehmet.user.email);
    expect(await read(mehmet, id)).toEqual(['Yarın geliyor musun?', 'Orada mısın?']);
    expect(await reached()).toEqual([[mehmet.id], []]);
  });
});

describe('a deleted message', () => {
  test('is taken out of the notification, also on a phone that is off', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    await can.phone.offline();
    const { id } = await say(ayse, ayse.familyId, 'Sürpriz parti cumartesi');
    kit.clear();

    await ayse.delete(`/messages/${id}`);
    await can.phone.online();

    const cancel = { type: 'cancel', data: { tag: `chat:${ayse.familyId}` } };
    expect(mehmet.phone.received).toMatchObject([cancel]);
    // His never showed it. That there is nothing to take away, only the phone knows.
    expect(can.phone.received).toMatchObject([cancel]);
  });

  test('an older one leaves the notification alone, because it shows a newer one', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { id } = await say(ayse, ayse.familyId, 'Bir');
    await say(ayse, ayse.familyId, 'İki');
    kit.clear();

    await ayse.delete(`/messages/${id}`);

    expect(mehmet.phone.received).toEqual([]);
    expect((await conversation(mehmet, ayse.familyId)).unread).toBe(1);
  });
});

test('receipts for messages that are gone do no harm', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  await kit.ctx.link.send([ayse.userId], {
    type: 'chat.message',
    priority: 'low',
    expiresAt: new Date(kit.clock.now().getTime() + 60_000),
    familyId: ayse.familyId,
    memberId: ayse.id,
    data: { conversationId: ayse.familyId, messageId: randomUUID() },
  });
  await kit.settle();
  expect(ayse.phone.received).toHaveLength(1);
});
