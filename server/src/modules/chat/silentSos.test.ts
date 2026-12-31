import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { conversation, openWith, read, say } from './testing.ts';

const kit = await createKit();

/** What the module `sos` does when the phone reports one: a silent one goes to `to` alone. Returns its id. */
async function start(person: TestMember, kind: 'silent' | 'sos', to: TestMember[] = []): Promise<string> {
  const { userId, familyId, id: memberId, phone } = person;
  if (to.length > 0) {
    const choice = { to: to.map((one) => one.id), contacts: [] };
    await kit.ctx.emergencies.choose(await person.me(), choice);
  }
  const at = kit.clock.now();
  const { deviceId } = phone;
  const sos = { sosId: randomUUID(), userId, deviceId, kind, at, point: null };
  const { sosId } = await kit.ctx.emergencies.start(sos);
  const members = [{ familyId, memberId }];
  await kit.ctx.bus.emit('sos.started', { sosId, userId, members, kind, at, knownBy: null });
  await kit.settle();
  return sosId;
}

async function end({ userId, familyId, id: memberId }: TestMember, sosId: string) {
  await kit.ctx.emergencies.end(sosId);
  const over = { sosId, userId, members: [{ familyId, memberId }], at: kit.clock.now() };
  await kit.ctx.bus.emit('sos.ended', { ...over, reason: 'safe', knownBy: null });
  await kit.settle();
}

/** Who has got and who has read the messages, the newest first. */
async function marks(who: TestMember, id: string) {
  const { items } = await who.get(`/conversations/${id}/messages`);
  return items.map(({ deliveredTo, readBy }: Json) => [deliveredTo, readBy]);
}

test('for whoever is left out the phone has lost its connection until it is over', async () => {
  const { ayse, kemal, zeynep } = await kit.family({
    members: { ayse: 'owner', kemal: 'admin', zeynep: 'adult' },
  });
  const family = ayse.familyId;
  const direct = await openWith(kemal, ayse);
  const read = async (id: string, messageId: string) => ayse.post(`/conversations/${id}/read`, { messageId });
  const first = await say(kemal, direct, 'Neredesin?');
  await read(direct, first.id);
  const before = await say(kemal, family, 'Ayşe nerede?');
  const sosId = await start(ayse, 'silent', [zeynep]);
  kit.clear();

  await read(family, before.id);
  const wondered = await say(kemal, family, 'Cevap versin');
  await read(family, wondered.id);
  const asked = await say(kemal, direct, 'Neden cevap vermiyorsun?');
  await read(direct, asked.id);
  await ayse.screen.say({ type: 'typing', conversationId: direct });
  await ayse.screen.say({ type: 'typing', conversationId: family });

  // Read before it began. What came since then stays on "sent".
  expect(await marks(kemal, direct)).toEqual([
    [[], []],
    [[ayse.id], [ayse.id]],
  ]);
  expect(await marks(kemal, family)).toEqual([
    [[zeynep.id], []],
    [[ayse.id, zeynep.id], []],
  ]);
  expect((await conversation(kemal, direct)).last).toMatchObject({ deliveredTo: [], readBy: [] });
  const about = (who: TestMember, type: 'chat.status' | 'chat.typing') =>
    kit.events(who, type).filter((event) => event.data.memberId === ayse.id);
  expect(about(kemal, 'chat.status')).toEqual([]);
  expect(about(kemal, 'chat.typing')).toEqual([]);
  // Whoever knows of it sees everything as always.
  expect(about(zeynep, 'chat.typing')).toHaveLength(1);
  expect(await marks(zeynep, family)).toEqual([
    [[ayse.id, zeynep.id], [ayse.id]],
    [[ayse.id, zeynep.id], [ayse.id]],
  ]);

  kit.clear();
  await end(ayse, sosId);

  // It is over: the phone has its connection back and gets the messages, but nobody has read them there yet.
  const news = (id: string) =>
    about(kemal, 'chat.status')
      .filter(({ data }) => data.conversationId === id)
      .map(({ data }) => [data.deliveredUpTo, data.readUpTo]);
  expect(news(direct)).toEqual([[asked.at, first.at]]);
  expect(news(family)).toEqual([[wondered.at, null]]);
  expect(await marks(kemal, direct)).toEqual([
    [[ayse.id], []],
    [[ayse.id], [ayse.id]],
  ]);
  await end(ayse, sosId);
  expect(about(kemal, 'chat.status')).toHaveLength(2);

  // On her own phone they wait as well, so the app says it when she opens the conversation again.
  expect(await conversation(ayse, direct)).toMatchObject({ unread: 1 });
  expect(await conversation(ayse, family)).toMatchObject({ unread: 2 });
  await read(direct, asked.id);
  await read(family, wondered.id);
  expect(news(direct).at(-1)).toEqual([asked.at, asked.at]);
  expect(news(family).at(-1)).toEqual([wondered.at, wondered.at]);
  expect(about(kemal, 'chat.status')).toHaveLength(4);
});

test('what is read in a conversation with somebody who knows of it stays read', async () => {
  const { ayse, zeynep } = await kit.family({
    members: { ayse: 'owner', kemal: 'admin', zeynep: 'adult' },
  });
  const id = await openWith(zeynep, ayse);
  const sosId = await start(ayse, 'silent', [zeynep]);
  const message = await say(zeynep, id, 'Geliyorum');
  await ayse.post(`/conversations/${id}/read`, { messageId: message.id });
  await end(ayse, sosId);
  expect(await marks(zeynep, id)).toEqual([[[ayse.id], [ayse.id]]]);
  expect(await conversation(ayse, id)).toMatchObject({ unread: 0 });
});

test('what the person writes arrives as always, and so does its end when it is made loud', async () => {
  const { ayse, kemal, zeynep } = await kit.family({
    members: { ayse: 'owner', kemal: 'admin', zeynep: 'adult' },
  });
  const id = await openWith(ayse, kemal);
  const question = await say(kemal, id, 'İyi misin?');
  await start(ayse, 'silent', [zeynep]);
  kit.clear();

  await ayse.post(`/conversations/${id}/read`, { messageId: question.id });
  await say(ayse, id, 'İyiyim');
  await ayse.post(`/conversations/${id}/messages`, { id: randomUUID(), kind: 'quick', body: 'Yoldayım' });

  expect(kit.pushes(kemal)).toMatchObject([
    { title: 'Ayşe', body: 'İyiyim' },
    { title: 'Ayşe', body: 'Yoldayım', notify: { note: '1 okunmamış mesaj daha' } },
  ]);
  expect(await read(kemal, id)).toEqual(['İyi misin?', 'İyiyim', 'Yoldayım']);
  expect((await marks(kemal, id)).at(-1)).toEqual([[ayse.id], []]);

  await start(ayse, 'sos');
  expect((await marks(kemal, id)).at(-1)).toEqual([[ayse.id], [ayse.id]]);
});

test('a deleted message says nothing about who had it', async () => {
  const { ayse, kemal, zeynep } = await kit.family({
    members: { ayse: 'owner', kemal: 'admin', zeynep: 'adult' },
  });
  await start(ayse, 'silent', [zeynep]);
  const { id } = await say(zeynep, ayse.familyId, 'Geliyorum');
  await ayse.post(`/conversations/${ayse.familyId}/read`, { messageId: id });
  kit.clear();

  await zeynep.delete(`/messages/${id}`);

  expect(kit.events(kemal, 'chat.message')).toMatchObject([
    { data: { message: { id, deliveredTo: [], readBy: [] } } },
  ]);
});
