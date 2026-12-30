import { expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { conversation, openWith, read, say } from './testing.ts';

const kit = await createKit();

/** Ayşe needs help and has left Kemal out. */
const leftOut = new Map<string, Set<string>>();
Object.assign(kit.ctx.emergencies, {
  cutOff: async (userId: string) => leftOut.get(userId) ?? new Set<string>(),
});

const announce = (person: TestMember, kind: 'silent' | 'sos') => ({
  sosId: person.id,
  userId: person.userId,
  members: [{ familyId: person.familyId, memberId: person.id }],
  kind,
  at: kit.clock.now(),
  knownBy: null,
});

async function start(person: TestMember, without: TestMember) {
  leftOut.set(person.userId, new Set([without.id]));
  await kit.ctx.bus.emit('sos.started', announce(person, 'silent'));
  await kit.settle();
}

async function end(person: TestMember) {
  leftOut.delete(person.userId);
  await kit.ctx.bus.emit('sos.ended', { ...announce(person, 'silent'), reason: 'safe' });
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
  await read(direct, (await say(kemal, direct, 'Neredesin?')).id);
  const before = await say(kemal, family, 'Ayşe nerede?');
  await start(ayse, kemal);
  kit.clear();

  await read(family, before.id);
  await read(family, (await say(kemal, family, 'Cevap versin')).id);
  await read(direct, (await say(kemal, direct, 'Neden cevap vermiyorsun?')).id);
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
  await end(ayse);

  // It is over: the marks come now, and only once.
  const news = about(kemal, 'chat.status').map((event) => event.data.conversationId);
  expect(news).toHaveLength(2);
  expect(new Set(news)).toEqual(new Set([direct, family]));
  expect(await marks(kemal, direct)).toEqual([
    [[ayse.id], [ayse.id]],
    [[ayse.id], [ayse.id]],
  ]);
  await end(ayse);
  expect(about(kemal, 'chat.status')).toHaveLength(2);
});

test('what the person writes arrives as always, and so does its end when it is made loud', async () => {
  const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'admin' } });
  const id = await openWith(ayse, kemal);
  const question = await say(kemal, id, 'İyi misin?');
  await start(ayse, kemal);
  kit.clear();

  await ayse.post(`/conversations/${id}/read`, { messageId: question.id });
  await say(ayse, id, 'İyiyim');

  expect(kit.pushes(kemal)).toMatchObject([{ title: 'Ayşe', body: 'İyiyim' }]);
  expect(await read(kemal, id)).toEqual(['İyi misin?', 'İyiyim']);
  expect((await marks(kemal, id)).at(-1)).toEqual([[ayse.id], []]);

  leftOut.delete(ayse.userId);
  await kit.ctx.bus.emit('sos.started', announce(ayse, 'sos'));
  await kit.settle();
  expect((await marks(kemal, id)).at(-1)).toEqual([[ayse.id], [ayse.id]]);
});

test('a deleted message says nothing about who had it', async () => {
  const { ayse, kemal, zeynep } = await kit.family({
    members: { ayse: 'owner', kemal: 'admin', zeynep: 'adult' },
  });
  await start(ayse, kemal);
  const { id } = await say(zeynep, ayse.familyId, 'Geliyorum');
  await ayse.post(`/conversations/${ayse.familyId}/read`, { messageId: id });
  kit.clear();

  await zeynep.delete(`/messages/${id}`);

  expect(kit.events(kemal, 'chat.message')).toMatchObject([
    { data: { message: { id, deliveredTo: [], readBy: [] } } },
  ]);
});
