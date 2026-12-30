import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit } from '../../testing/kit.ts';
import { conversation, joinLater, leave, openWith, read, say, text } from './testing.ts';
import { directId } from './view.ts';

const kit = await createKit();

describe('writing', () => {
  test('the family conversation is there from the first day, with the id of the family', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });

    expect(await ayse.get('/conversations')).toEqual({
      items: [
        {
          id: ayse.familyId,
          kind: 'family',
          memberIds: [ayse.id, can.id],
          former: [],
          last: null,
          unread: 0,
          muted: false,
          blocked: false,
          writable: true,
          notice: null,
        },
      ],
    });
  });

  test('everybody has the message at once, on every open screen', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });

    const now = kit.clock.now().toISOString();
    const sent = await say(ayse, ayse.familyId, '  Akşama mantı var\r\nhepinizi bekliyorum ');

    expect(sent).toMatchObject({
      conversationId: ayse.familyId,
      fromId: ayse.id,
      kind: 'text',
      body: 'Akşama mantı var\nhepinizi bekliyorum',
      voice: null,
      at: now,
      deletedAt: null,
      removed: false,
      deliveredTo: [],
      readBy: [],
    });
    for (const one of [ayse, mehmet, can]) {
      expect(kit.events(one, 'chat.message')).toMatchObject([{ data: { message: sent } }]);
    }
    expect(await conversation(can, ayse.familyId)).toMatchObject({ last: { id: sent.id }, unread: 1 });
    expect(await conversation(ayse, ayse.familyId)).toMatchObject({ last: { id: sent.id }, unread: 0 });
  });

  test('sending the same message again changes nothing, also when both arrive at once', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const path = `/conversations/${ayse.familyId}/messages`;
    const draft = text('Yoldayım');

    const [first, second] = await Promise.all([ayse.post(path, draft), ayse.post(path, draft)]);
    await kit.clock.advance('10m');
    const third = await ayse.post(path, { ...draft, body: 'Something else' });

    expect(second.at).toBe(first.at);
    expect(third).toMatchObject({ id: draft.id, body: 'Yoldayım', at: first.at });
    expect(await read(mehmet, ayse.familyId)).toEqual(['Yoldayım']);
    expect(kit.pushes(mehmet, 'chat.message')).toHaveLength(1);
    // Nobody can take the id of somebody else's message.
    await mehmet.post(path, draft).fails('conflict');
  });

  test('the order is the same for everybody, whatever the clock of a phone says', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });

    // Written in the same moment for our clock, and by a phone whose clock is years behind.
    await Promise.all(['1', '2', '3', '4', '5'].map((body) => say(ayse, ayse.familyId, body)));
    await mehmet.post(`/conversations/${ayse.familyId}/messages`, {
      ...text('from the past'),
      at: '2001-01-01T00:00:00.000Z',
    });

    const mine = await read(ayse, ayse.familyId);
    expect(mine).toHaveLength(6);
    expect(mine.at(-1)).toBe('from the past');
    expect(await read(mehmet, ayse.familyId)).toEqual(mine);
    const { items } = await ayse.get(`/conversations/${ayse.familyId}/messages`);
    expect(new Set(items.map((message: Json) => message.at)).size).toBe(6);
  });

  test('the rest of the server hears of a message once', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const heard: unknown[] = [];
    kit.ctx.bus.on('chat.sent', (event) => void heard.push(event));
    const path = `/conversations/${ayse.familyId}/messages`;
    const draft = text('Siren');

    const { at } = await ayse.post(path, draft);
    await ayse.post(path, draft);

    const { familyId, id: fromId } = ayse;
    const where = { familyId, conversationId: familyId, messageId: draft.id };
    expect(heard).toEqual([{ ...where, fromId, text: 'Siren', at: new Date(at) }]);
  });

  test('older messages come page by page', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    for (const body of ['1', '2', '3', '4', '5']) await say(ayse, ayse.familyId, body);
    const path = `/conversations/${ayse.familyId}/messages`;

    const newest = await ayse.get(path, { limit: 2 });
    const older = await ayse.get(path, { limit: 2, before: newest.nextBefore });
    const oldest = await ayse.get(path, { limit: 2, before: older.nextBefore });

    const pages = [newest, older, oldest].map(({ items }) => items.map((one: Json) => one.body));
    expect(pages).toEqual([['5', '4'], ['3', '2'], ['1']]);
    expect(oldest.nextBefore).toBeNull();
  });

  test('a text may be long but not endless, and never empty', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const path = `/conversations/${ayse.familyId}/messages`;

    expect((await say(ayse, ayse.familyId, 'ş'.repeat(4000))).body).toHaveLength(4000);
    expect((await say(ayse, ayse.familyId, 'a\0b')).body).toBe('ab');
    await ayse.post(path, text('ş'.repeat(4001))).fails('invalid_request');
    await ayse.post(path, text(' \n ')).fails('invalid_request');
    await ayse.post(path, { id: randomUUID(), kind: 'voice', body: 'x' }).fails('invalid_request');
  });

  test('a phone that comes back with a whole evening is slowed down, not refused for good', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const path = `/conversations/${ayse.familyId}/messages`;
    for (let i = 0; i < 60; i += 1) await say(ayse, ayse.familyId, String(i));

    const problem = await ayse.post(path, text('60')).fails('rate_limited');

    await kit.clock.advance(`${problem.details.retryAfterSec}s`);
    await say(ayse, ayse.familyId, '60');
  });
});

describe('got it, read it', () => {
  test('sent, delivered and read, each told once', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    await can.phone.offline();

    const { id, at } = await say(ayse, ayse.familyId, 'Neredesiniz?');

    // The phone of Mehmet confirmed by itself; the app is not needed for that.
    const status = (data: Json) => ({ data: { conversationId: ayse.familyId, ...data } });
    expect(kit.events(ayse, 'chat.status')).toMatchObject([
      status({ memberId: mehmet.id, deliveredUpTo: at, readUpTo: null }),
    ]);
    const mine = async () => (await conversation(ayse, ayse.familyId)).last;
    expect(await mine()).toMatchObject({ deliveredTo: [mehmet.id], readBy: [] });

    kit.clear();
    await can.phone.online();
    for (let i = 0; i < 3; i += 1) {
      await mehmet.post(`/conversations/${ayse.familyId}/read`, { messageId: id });
    }

    expect(kit.events(ayse, 'chat.status')).toMatchObject([
      status({ memberId: can.id, deliveredUpTo: at, readUpTo: null }),
      status({ memberId: mehmet.id, deliveredUpTo: at, readUpTo: at }),
    ]);
    expect(await mine()).toMatchObject({ deliveredTo: [mehmet.id, can.id], readBy: [mehmet.id] });
  });

  test('reading never goes back, and a stranger cannot read for somebody', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const first = await say(ayse, ayse.familyId, 'Bir');
    const second = await say(ayse, ayse.familyId, 'İki');
    const path = `/conversations/${ayse.familyId}/read`;

    await mehmet.post(path, { messageId: second.id });
    await mehmet.post(path, { messageId: first.id });

    expect(await conversation(mehmet, ayse.familyId)).toMatchObject({ unread: 0 });
    await mehmet.post(path, { messageId: randomUUID() }).fails('not_found');
    await kemal.user.post(`/families/${ayse.familyId}${path}`, { messageId: first.id }).fails('not_found');
    await kemal.post(`/conversations/${kemal.familyId}/read`, { messageId: first.id }).fails('not_found');
  });

  test('two phones of one person agree', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const tablet = await kit.user('Mehmet', { email: mehmet.email });
    const { id } = await say(ayse, ayse.familyId, 'Ekmek al');
    expect(kit.pushes(tablet, 'chat.message')).toHaveLength(1);

    kit.clear();
    await mehmet.post(`/conversations/${ayse.familyId}/read`, { messageId: id });

    // The tablet hears that it was read and takes the notification away.
    expect(kit.events(tablet, 'chat.status')).toMatchObject([{ data: { memberId: mehmet.id } }]);
    expect(tablet.phone.received).toMatchObject([{ type: 'cancel', data: { tag: `chat:${ayse.familyId}` } }]);

    // What is written on one of them appears on the other, without a notification.
    kit.clear();
    await say(mehmet, ayse.familyId, 'Tamam');
    expect(kit.events(tablet, 'chat.message')).toHaveLength(1);
    expect(tablet.phone.received).toEqual([]);
  });
});

describe('private conversations', () => {
  test('there is one per pair, nobody else learns of it, and the other one only with the first message', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const id = await openWith(ayse, mehmet);
    expect(await openWith(mehmet, ayse)).toBe(id);
    expect(id).toMatch(/^.{8}-.{4}-5.{3}-[89ab].{3}-.{12}$/);
    expect((await mehmet.get('/conversations')).items).toHaveLength(1);

    const { id: messageId } = await say(ayse, id, 'Hediyeyi aldın mı?');

    expect((await mehmet.get('/conversations')).items[1]).toMatchObject({
      id,
      kind: 'direct',
      memberIds: [ayse.id, mehmet.id],
      unread: 1,
      writable: true,
    });
    expect((await can.get('/conversations')).items).toHaveLength(1);
    expect(kit.events(can)).toEqual([]);
    expect(kit.pushes(can)).toEqual([]);
    for (const attempt of [
      can.get(`/conversations/${id}/messages`),
      can.post(`/conversations/${id}/messages`, text('Ben de buradayım')),
      can.post(`/conversations/${id}/read`, { messageId }),
      can.patch(`/conversations/${id}`, { muted: true }),
      can.delete(`/messages/${messageId}`),
    ]) {
      await attempt.fails('not_found');
    }
  });

  test('whoever has no internet can write to somebody for the first time', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    // The phone makes the id by itself, and we see whom it means.
    const id = directId(mehmet.id, ayse.id);
    expect(await read(ayse, id)).toEqual([]);
    await say(ayse, id, 'Anahtarı unuttum');

    expect(await read(mehmet, id)).toEqual(['Anahtarı unuttum']);
    expect(await openWith(mehmet, ayse)).toBe(id);
    await can.get(`/conversations/${id}/messages`).fails('not_found');
    // Somebody can be blocked before the first word.
    expect(await can.patch(`/conversations/${directId(can.id, mehmet.id)}`, { blocked: true })).toMatchObject(
      {
        kind: 'direct',
        blocked: true,
      },
    );

    const neverMet = directId(ayse.id, can.id);
    await leave(kit, can);
    await ayse.get(`/conversations/${neverMet}/messages`).fails('not_found');
    await ayse.get(`/conversations/${directId(ayse.id, ayse.id)}/messages`).fails('not_found');
  });

  test('the id of a pair never changes, because the app makes it too', () => {
    const [one, other] = ['0b0e7a52-31c4-4d0a-8d8e-5a3f1c2b4d6f', 'f2c1d3e4-5a6b-4c7d-9e8f-102938475665'];
    expect(directId(one, other)).toBe('8d1e9e2f-fc22-57dd-9a0b-2e88c89d0c32');
    expect(directId(other, one)).toBe(directId(one, other));
  });

  test('not with oneself and not with somebody from another family', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });

    await ayse.post('/conversations', { memberId: ayse.id }).fails('invalid_request');
    await ayse.post('/conversations', { memberId: kemal.id }).fails('not_found');
  });

  test('blocking ends it for both, and the other one is told nothing about it', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(mehmet, ayse);
    const { id: messageId } = await say(mehmet, id, 'Cevap ver');
    await say(mehmet, id, 'Neden cevap vermiyorsun?');
    kit.clear();

    const blocked = await ayse.patch(`/conversations/${id}`, { blocked: true });
    await ayse.post(`/conversations/${id}/read`, { messageId });

    expect(blocked).toMatchObject({ blocked: true, writable: false, unread: 0 });
    // Not even that it was read since then.
    expect(await conversation(mehmet, id)).toMatchObject({
      blocked: false,
      writable: false,
      last: { readBy: [] },
    });
    const { items } = await mehmet.get(`/conversations/${id}/messages`);
    expect(items.at(-1)).toMatchObject({ id: messageId, readBy: [] });
    expect(kit.events(mehmet)).toEqual([]);

    const problem = await mehmet.post(`/conversations/${id}/messages`, text('Alo')).fails('forbidden');
    expect(problem.message).toBe('Bu konuşmaya artık yazılamıyor.');
    await ayse.post(`/conversations/${id}/messages`, text('Alo')).fails('forbidden');
    await mehmet.screen.say({ type: 'typing', conversationId: id });
    expect(kit.events(ayse, 'chat.typing')).toEqual([]);

    // The family conversation is not touched, and it can be undone.
    await say(mehmet, ayse.familyId, 'Akşam görüşürüz');
    await ayse.patch(`/conversations/${id}`, { blocked: false });
    await say(mehmet, id, 'Teşekkürler');
  });

  test('nobody can block the family', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await ayse.patch(`/conversations/${ayse.familyId}`, { blocked: true }).fails('invalid_request');
  });
});

test('whoever we have suspended reads everything, but cannot write', async () => {
  const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
  const family = ayse.familyId;
  const path = `/conversations/${family}/messages`;
  const written = text('Selam');
  await kemal.post(path, written);
  await kit.ctx.accounts.suspend(kemal.userId);
  kit.clear();

  await kemal.post(path, text('Yine ben')).fails('forbidden');
  await kemal.screen.say({ type: 'typing', conversationId: family });
  await say(ayse, family, 'Merhaba');

  expect(kit.events(ayse, 'chat.typing')).toEqual([]);
  expect(await read(kemal, family)).toEqual(['Selam', 'Merhaba']);
  // Their app says why before they write something for nothing. The others learn nothing of it.
  expect(await conversation(kemal, family)).toMatchObject({
    writable: false,
    notice: expect.stringContaining('SOS ve korumanın geri kalanı çalışmaya devam ediyor.'),
  });
  expect(await conversation(ayse, family)).toMatchObject({ writable: true, notice: null });
  // The answer to an earlier message got lost, so the phone sends it again.
  expect(await kemal.post(path, written)).toMatchObject({ body: 'Selam' });
});

describe('coming and going', () => {
  test('somebody who joins later sees only what was written since', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const before = await say(ayse, ayse.familyId, 'Anneme söylemeyin');
    const soonGone = await say(ayse, ayse.familyId, 'Pastayı ben alıyorum');
    await kit.clock.advance('1m');

    const nermin = await joinLater(kit, ayse.familyId, 'Nermin', { role: 'elder' });

    expect(await conversation(nermin, ayse.familyId)).toMatchObject({ last: null, unread: 0 });
    expect(await read(nermin, ayse.familyId)).toEqual([]);
    await nermin.post(`/conversations/${ayse.familyId}/read`, { messageId: before.id }).fails('not_found');
    await nermin.delete(`/messages/${before.id}`).fails('not_found');

    // Nor does the app of the new member hear that the old message was read or deleted.
    kit.clear();
    await mehmet.post(`/conversations/${ayse.familyId}/read`, { messageId: before.id });
    await ayse.delete(`/messages/${soonGone.id}`);
    expect(kit.events(nermin.user)).toEqual([]);

    const welcome = await say(ayse, ayse.familyId, 'Hoş geldin anne');
    expect(await read(nermin, ayse.familyId)).toEqual(['Hoş geldin anne']);
    await nermin.post(`/conversations/${ayse.familyId}/read`, { messageId: welcome.id });
    const { items } = await ayse.get(`/conversations/${ayse.familyId}/messages`);
    expect(items.map((one: Json) => one.readBy)).toEqual([[nermin.id], [], [mehmet.id]]);
  });

  test('somebody who left sees nothing new, and their words keep their name', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const id = await openWith(ayse, mehmet);
    await say(mehmet, ayse.familyId, 'Hoşça kalın');
    await say(ayse, id, 'Kendine iyi bak');
    await leave(kit, mehmet);
    kit.clear();

    await say(ayse, ayse.familyId, 'Gitti');

    expect(kit.events(mehmet)).toEqual([]);
    expect(mehmet.phone.received).toEqual([]);
    await mehmet.get('/conversations').fails('not_found');
    await mehmet.get(`/conversations/${id}/messages`).fails('not_found');

    const former = [{ id: mehmet.id, displayName: 'Mehmet', colorIndex: 1 }];
    const [family, direct] = (await ayse.get('/conversations')).items;
    expect(family).toMatchObject({ memberIds: [ayse.id], former, writable: true });
    // The private one can still be read, with the same sentence as after blocking.
    expect(direct).toMatchObject({ memberIds: [ayse.id, mehmet.id], former, writable: false });
    expect(await read(ayse, id)).toEqual(['Kendine iyi bak']);
    const problem = await ayse.post(`/conversations/${id}/messages`, text('Alo')).fails('forbidden');
    expect(problem.message).toBe('Bu konuşmaya artık yazılamıyor.');
  });

  test('whoever deletes their account takes all their words along', async () => {
    const { ayse, mehmet, kemal } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', kemal: 'adult' },
    });
    const family = ayse.familyId;
    await say(ayse, family, 'Akşam ne yiyoruz?');
    await say(mehmet, family, 'Ben geç kalırım');
    const both = await openWith(mehmet, ayse);
    await say(mehmet, both, 'Hediyeyi aldım');
    kit.clear();

    await kit.ctx.accounts.delete(mehmet.userId);
    await kit.settle();

    expect(await read(kemal, family)).toEqual(['Akşam ne yiyoruz?']);
    expect(await conversation(kemal, family)).toMatchObject({
      memberIds: [ayse.id, kemal.id],
      former: [],
      last: { body: 'Akşam ne yiyoruz?' },
    });
    expect(await conversation(ayse, both)).toBeUndefined();
    await ayse.get(`/conversations/${both}/messages`).fails('not_found');
    // Open screens ask again when they hear this.
    expect(kit.events(kemal, 'family.changed')).not.toEqual([]);
  });

  test('who comes back starts again', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const old = await openWith(ayse, mehmet);
    await say(ayse, old, 'Eski');
    await leave(kit, mehmet);
    await kit.clock.jump('1d');

    const again = await joinLater(kit, ayse.familyId, 'Mehmet', { user: mehmet.user });

    expect((await again.get('/conversations')).items).toHaveLength(1);
    await again.get(`/conversations/${old}/messages`).fails('not_found');
    expect(await openWith(ayse, again)).not.toBe(old);
  });
});

describe('deleting for everyone', () => {
  test('only the author can, and the words are gone everywhere', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { id } = await say(mehmet, ayse.familyId, 'Yanlış grup');
    const problem = await ayse.delete(`/messages/${id}`).fails('forbidden');
    expect(problem.message).toBe('Yalnızca kendi mesajlarını silebilirsin.');
    kit.clear();

    await mehmet.delete(`/messages/${id}`);
    await mehmet.delete(`/messages/${id}`);

    const deletedAt = kit.clock.now().toISOString();
    const gone = { id, body: null, voice: null, deletedAt, removed: false };
    expect(kit.events(ayse, 'chat.message')).toMatchObject([{ data: { message: gone } }]);
    expect(await conversation(ayse, ayse.familyId)).toMatchObject({ last: gone, unread: 0 });
    // Nor can it come back with a late repetition of the same request.
    const path = `/conversations/${ayse.familyId}/messages`;
    expect(await mehmet.post(path, text('Yanlış grup', id))).toMatchObject(gone);
  });
});

describe('typing', () => {
  test('is seen by the others in the conversation, and not more often than needed', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const id = await openWith(ayse, mehmet);

    await ayse.screen.say({ type: 'typing', conversationId: id });
    await ayse.screen.say({ type: 'typing', conversationId: id });
    await can.screen.say({ type: 'typing', conversationId: id });
    await kemal.screen.say({ type: 'typing', conversationId: ayse.familyId });
    await kemal.screen.say({ type: 'typing', conversationId: randomUUID() });

    const typing = [{ data: { conversationId: id, memberId: ayse.id } }];
    expect(kit.events(mehmet, 'chat.typing')).toMatchObject(typing);
    for (const one of [ayse, can, kemal]) expect(kit.events(one, 'chat.typing')).toEqual([]);

    await kit.clock.advance('2s');
    await ayse.screen.say({ type: 'typing', conversationId: id });
    expect(kit.events(mehmet, 'chat.typing')).toHaveLength(2);
  });
});

describe('quick replies', () => {
  test('start in the language of the person and can be changed', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' } },
    });
    const defaults = await ayse.get('/quick-replies');
    expect(defaults.items).toEqual([
      'Yoldayım',
      'Geldim',
      '5 dakikaya oradayım',
      'Seni arayacağım',
      'Tamam',
      'Şu an müsait değilim',
    ]);
    expect((await john.get('/quick-replies')).items[0]).toBe('On my way');

    const items = ['Eve geldim', ' Metrodayım,  çekmiyor ', 'Eve geldim'];
    const changed = { items: ['Eve geldim', 'Metrodayım, çekmiyor'] };
    expect(await ayse.put('/quick-replies', { items })).toEqual(changed);
    expect(await ayse.get('/quick-replies')).toEqual(changed);
    expect((await john.get('/quick-replies')).items).toHaveLength(6);

    const sent = await ayse.post(`/conversations/${ayse.familyId}/messages`, {
      id: randomUUID(),
      kind: 'quick',
      body: 'Eve geldim',
    });
    expect(sent).toMatchObject({ kind: 'quick', body: 'Eve geldim' });

    // Going back to ours, they follow the language again.
    await ayse.put('/quick-replies', defaults);
    await ayse.user.patch('/me', { lang: 'en' }).raw();
    expect(await ayse.put('/quick-replies', { items: [] })).toEqual({ items: [] });
  });
});

test('the file with my data has what I wrote and nothing that others wrote', async () => {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  await say(ayse, ayse.familyId, 'Benden');
  await say(mehmet, ayse.familyId, 'Mehmet’ten');
  await say(ayse, await openWith(ayse, mehmet), 'Yalnız sana');

  const file = await kit.ctx.privacy.export(ayse.userId);

  expect(file.messages).toMatchObject([
    { conversation: 'family', text: 'Benden' },
    { conversation: 'direct', text: 'Yalnız sana' },
  ]);
});
