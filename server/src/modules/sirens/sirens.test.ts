import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
  closeContacts,
  conversationMembers,
  conversations,
  safetySettings,
  type SirenState,
} from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';
import { stories } from '../sos/testing.ts';

const kit = await createKit();
const { alarms, end, from, help, listed, received } = stories(kit);
const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', can: 'child', nermin: 'elder' } as const;

const ring = (who: TestMember, others: TestMember[], more: Json = {}): Promise<Json> =>
  Promise.resolve(
    who.post('/sirens', {
      id: randomUUID(),
      memberIds: others.map((other) => other.id),
      message: 'Beni ara',
      ...more,
    }),
  );
/** What the one who sounded it reads about everybody. */
const states = async (who: TestMember, id: string): Promise<SirenState[]> => {
  const { items } = await who.get('/sirens');
  return items.find((siren: Json) => siren.id === id).targets.map((target: Json) => target.state);
};
const sirensOn = (who: TestMember | TestUser) => kit.pushes(who, 'siren.start');
const stopsOn = (who: TestMember | TestUser) => received(who).filter(({ type }) => type === 'siren.stop');
/** Only these may ring this person. */
const allow = (who: TestMember, sirenAllow: 'close' | 'nobody') =>
  kit.ctx.db.insert(safetySettings).values({ memberId: who.id, sirenAllow, updatedAt: kit.clock.now() });

async function block(who: TestMember, other: TestMember): Promise<void> {
  const [memberA, memberB] = [who.id, other.id].sort();
  const createdAt = kit.clock.now();
  const conversationId = randomUUID();
  const { familyId } = who;
  await kit.ctx.db
    .insert(conversations)
    .values({ id: conversationId, familyId, kind: 'direct', memberA, memberB, createdAt });
  await kit.ctx.db
    .insert(conversationMembers)
    .values({ conversationId, memberId: who.id, blockedAt: createdAt });
}

describe('Zeynep does not hear her phone', () => {
  test('Ayşe makes it ring, sees that it does, and reads the answer', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id, targets } = await ring(ayse, [zeynep]);

    expect(targets).toEqual([{ memberId: zeynep.id, state: 'sent', at: at() }]);
    expect(sirensOn(zeynep)).toMatchObject([
      {
        title: 'Ayşe sana sesleniyor',
        body: 'Beni ara',
        priority: 'critical',
        notify: {
          channel: 'siren',
          tag: `siren:${id}`,
          link: `/member/${ayse.id}`,
          sound: 'urgent',
          face: { name: 'Ayşe' },
          actions: [{ id: 'answer', label: 'Buradayım', kind: 'server' }],
        },
        data: { sirenId: id, round: 1, fromName: 'Ayşe', message: 'Beni ara', ringSec: 60 },
      },
    ]);
    expect(await states(ayse, id)).toEqual(['ringing']);
    expect(kit.events(ayse, 'siren.changed').at(-1)).toMatchObject({ data: { id, memberId: ayse.id } });

    const [siren] = sirensOn(zeynep);
    if (!siren) throw new Error('No siren');
    expect(await zeynep.phone.press(siren, 'answer')).toBe('Duyduğunu bildirdik');
    expect(await states(ayse, id)).toEqual(['answered']);
    expect(kit.pushes(ayse)).toMatchObject([
      { type: 'siren.answered', title: 'Zeynep: Buradayım', priority: 'normal' },
    ]);
    // Nobody else is bothered with it.
    expect(received(mehmet)).toEqual([]);
    expect(kit.events(mehmet)).toEqual([]);
    expect((await mehmet.get('/sirens')).items).toEqual([]);
  });

  test('without a message it says at least that somebody is waiting', async () => {
    const { ayse, zeynep, can } = await kit.family({ members: FAMILY });
    await ring(ayse, [zeynep], { message: null });
    await ring(ayse, [can], { message: undefined });
    for (const child of [zeynep, can]) {
      expect(sirensOn(child)).toMatchObject([{ body: 'Senden haber bekliyor', data: { message: null } }]);
    }
  });

  test('within ten seconds it is clear who has to be called instead', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    mehmet.phone.canRing = false;
    await nermin.phone.offline();
    const { id } = await ring(ayse, [mehmet, zeynep, nermin]);
    expect(await states(ayse, id)).toEqual(['failed', 'ringing', 'sent']);
    await kit.clock.advance('10s');
    expect(await states(ayse, id)).toEqual(['failed', 'ringing', 'unreachable']);
  });

  test('a phone that has it and says nothing about ringing did not ring', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    // The new phone is the main one. The old tablet at home rings, and that helps nobody.
    const pocket = await kit.user('Zeynep', { email: zeynep.email });
    pocket.phone.canRing = false;
    const { id } = await ring(ayse, [zeynep]);
    await kit.clock.advance('10s');
    expect(sirensOn(zeynep)).toHaveLength(1);
    expect(await states(ayse, id)).toEqual(['failed']);
    // She hears the tablet after all, and then her pocket has to be quiet.
    await zeynep.phone.confirm(sirensOn(zeynep)[0]!, 'answered');
    expect(await states(ayse, id)).toEqual(['answered']);
    expect(received(pocket).at(-1)).toMatchObject({ type: 'cancel', data: { tag: `siren:${id}` } });
    expect(received(zeynep).filter(({ type }) => type === 'cancel')).toEqual([]);
  });

  test('whoever has not answered is rung twice more, and then never again', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    await ring(ayse, [mehmet, zeynep]);
    // One answer does not silence the others.
    await mehmet.phone.press(sirensOn(mehmet)[0]!, 'answer');
    await kit.clock.advance('119s');
    expect(sirensOn(zeynep)).toHaveLength(1);
    await kit.clock.advance('1s');
    expect(sirensOn(zeynep).map(({ data }) => data['round'])).toEqual([1, 2]);
    await kit.clock.advance('1h');

    expect(sirensOn(zeynep).map(({ data }) => data['round'])).toEqual([1, 2, 3]);
    expect(sirensOn(mehmet)).toHaveLength(1);
    // The list in the app says it once.
    expect(await listed(zeynep)).toEqual([{ type: 'siren.start', title: 'Ayşe sana sesleniyor' }]);
  });

  test('a phone that comes back within ten minutes still rings', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    for (const { phone } of [mehmet, zeynep]) await phone.offline();
    const { id } = await ring(ayse, [mehmet, zeynep]);
    await kit.clock.advance('9m');
    await zeynep.phone.online();
    expect(sirensOn(zeynep).at(-1)).toMatchObject({ data: { sirenId: id } });
    expect(await states(ayse, id)).toEqual(['unreachable', 'ringing']);
    await kit.clock.advance('2m');
    await mehmet.phone.online();
    expect(sirensOn(mehmet)).toEqual([]);
  });

  test('two sirens of the same person are one call: one answer is enough, and only the newer one goes on', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const first = await ring(ayse, [zeynep]);
    await kit.clock.advance('30s');
    const second = await ring(ayse, [zeynep], { message: 'Eve gel' });
    await kit.clock.advance('90s');
    expect(sirensOn(zeynep).map(({ data }) => [data['sirenId'], data['round']])).toEqual([
      [first.id, 1],
      [second.id, 1],
    ]);
    await zeynep.phone.press(sirensOn(zeynep)[1]!, 'answer');
    expect(await states(ayse, first.id)).toEqual(['answered']);
    expect(await states(ayse, second.id)).toEqual(['answered']);
    expect(kit.pushes(ayse, 'siren.answered')).toHaveLength(1);
    await kit.clock.advance('10m');
    expect(sirensOn(zeynep)).toHaveLength(2);
  });
});

test('a phone answers with its receipt and with the button at the same moment, and Ayşe hears it once', async () => {
  const { ayse, zeynep } = await kit.family({ members: FAMILY });
  const { id } = await ring(ayse, [zeynep]);
  const [siren] = sirensOn(zeynep);
  await Promise.all([zeynep.phone.press(siren!, 'answer'), zeynep.phone.confirm(siren!, 'answered')]);
  await kit.settle();
  expect(await states(ayse, id)).toEqual(['answered']);
  expect(kit.pushes(ayse, 'siren.answered')).toHaveLength(1);
});

describe('it ends', () => {
  test('whoever sounded it ends it everywhere, also on a phone that has not heard it yet', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    await nermin.phone.offline();
    const at = from();
    const { id } = await ring(ayse, [mehmet, zeynep, nermin]);
    await mehmet.phone.press(sirensOn(mehmet)[0]!, 'answer');
    await kit.clock.advance('24s');
    expect(await ayse.post(`/sirens/${id}/stop`)).toMatchObject({ id, stoppedAt: at('24s') });

    expect(stopsOn(zeynep)).toMatchObject([{ notify: null, data: { sirenId: id } }]);
    // His siren was over with his answer.
    expect(stopsOn(mehmet)).toEqual([]);
    await kit.clock.advance('9m');
    await nermin.phone.online();
    expect(sirensOn(nermin)).toEqual([]);
    expect(sirensOn(zeynep)).toHaveLength(1);
    // Stopping it twice does nothing twice.
    kit.clear();
    await ayse.post(`/sirens/${id}/stop`);
    expect(received(zeynep)).toEqual([]);
  });

  test('stopping it is the last word, even when the siren itself is still on its way', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await ring(ayse, [zeynep]);
    // The link breaks without a word, so the server cannot know what has arrived.
    zeynep.phone.vanish();
    await kit.clock.advance('2m');
    await ayse.post(`/sirens/${id}/stop`);
    const stop = kit.clock.now();
    await zeynep.phone.online();
    const [last] = stopsOn(zeynep);
    const second = sirensOn(zeynep).find(({ data }) => data['round'] === 2);
    expect(last?.data).toEqual({ sirenId: id });
    expect(last?.expiresAt.getTime()).toBeGreaterThan(stop.getTime() + 10 * 60_000);
    if (second) expect(received(zeynep).indexOf(second)).toBeLessThan(received(zeynep).indexOf(last!));
  });

  test('"Buradayım" in the app is an answer like the one on the card', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const tablet = await kit.user('Zeynep', { email: zeynep.email, kind: 'tablet' });
    const { id } = await ring(ayse, [zeynep]);
    expect(await zeynep.post(`/sirens/${id}/stop`)).toMatchObject({ targets: [{ state: 'answered' }] });
    expect(await states(ayse, id)).toEqual(['answered']);
    expect(received(tablet).at(-1)).toMatchObject({ type: 'cancel', data: { tag: `siren:${id}` } });
  });

  test('nobody else ends it or finds it', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await ring(ayse, [zeynep]);
    await mehmet.post(`/sirens/${id}/stop`).fails('not_found');
    await mehmet.post(`/sirens/${randomUUID()}/stop`).fails('not_found');
    expect(await states(ayse, id)).toEqual(['ringing']);
  });

  test('afterwards one line for each person says how it went, to the two it concerns', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await ring(ayse, [mehmet, zeynep]);
    const lines = async (who: TestMember) =>
      (await who.get('/feed')).items.map(({ type, actorId, subjectId, data }: Json) => [
        type,
        actorId,
        subjectId,
        data,
      ]);
    // It is not over yet.
    expect(await lines(ayse)).toEqual([]);
    await mehmet.phone.press(sirensOn(mehmet)[0]!, 'answer');
    await kit.clock.advance('10m');

    const said = (answered: boolean) => ({ sirenId: id, message: 'Beni ara', answered });
    const [his, hers] = [
      ['siren.rung', ayse.id, mehmet.id, said(true)],
      ['siren.rung', ayse.id, zeynep.id, said(false)],
    ];
    expect(await lines(ayse)).toEqual([hers, his]);
    expect(await lines(mehmet)).toEqual([his]);
    expect(await lines(zeynep)).toEqual([hers]);
    expect(await lines(nermin)).toEqual([]);

    // She finds the card an hour later. Her line changes, it does not come twice.
    await zeynep.phone.confirm(sirensOn(zeynep)[0]!, 'answered');
    expect(await lines(ayse)).toEqual([['siren.rung', ayse.id, zeynep.id, said(true)], his]);
  });
});

describe('who may do it', () => {
  test('no child to another child, everybody else to everybody', async () => {
    const { ayse, zeynep, can, nermin } = await kit.family({ members: FAMILY });
    const { targets } = await ring(zeynep, [ayse, can, nermin]);
    expect(targets.map(({ state }: Json) => state)).toEqual(['sent', 'not_allowed', 'sent']);
    expect(received(can)).toEqual([]);
    expect(kit.events(can)).toEqual([]);
    expect((await can.get('/sirens')).items).toEqual([]);
    expect((await zeynep.get('/sirens')).refusedBy).toEqual([can.id]);
    expect((await ayse.get('/sirens')).refusedBy).toEqual([]);
    // Afterwards nothing tells him that somebody has tried.
    await kit.clock.advance('10m');
    expect((await can.get('/feed')).items).toEqual([]);
  });

  test('everybody chooses for their own phone', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    await allow(mehmet, 'nobody');
    await allow(nermin, 'close');
    await kit.ctx.db.insert(closeContacts).values({ memberId: nermin.id, contactId: zeynep.id, position: 0 });

    const hers = await ring(ayse, [mehmet, nermin]);
    expect(hers.targets.map(({ state }: Json) => state)).toEqual(['not_allowed', 'not_allowed']);
    expect((await ring(zeynep, [nermin])).targets).toMatchObject([{ state: 'sent' }]);
    // The app says so before anybody tries.
    expect((await ayse.get('/sirens')).refusedBy).toEqual([mehmet.id, nermin.id]);
    expect((await zeynep.get('/sirens')).refusedBy).toEqual(expect.arrayContaining([mehmet.id]));
    expect(sirensOn(mehmet)).toEqual([]);
    expect(sirensOn(nermin)).toHaveLength(1);
  });

  test('five an hour from one person to another, in all their families together', async () => {
    const first = await kit.family({ members: { ayse: 'owner', zeynep: 'child', mehmet: 'adult' } });
    const { ayse, zeynep, mehmet } = first;
    const second = await kit.family({
      name: 'Demir',
      members: { ayse: { role: 'owner', user: ayse.user }, zeynep: { role: 'child', user: zeynep.user } },
    });
    for (const _ of [1, 2, 3]) {
      await ring(ayse, [zeynep]);
      await kit.clock.advance('1m');
    }
    for (const _ of [4, 5]) await ring(second.ayse, [second.zeynep]);
    kit.clear();

    // The others are not held up by it.
    const { targets } = await ring(ayse, [zeynep, mehmet]);
    expect(targets.map(({ state }: Json) => state)).toEqual(['limited', 'sent']);
    expect(sirensOn(zeynep)).toEqual([]);
    const failure = await ayse
      .post('/sirens', { id: randomUUID(), memberIds: [zeynep.id], message: null })
      .fails('rate_limited');
    expect(failure).toEqual({
      code: 'rate_limited',
      message: 'Aynı kişiye saatte en fazla 5 kez siren çalabilirsin. Şimdi aramayı dene.',
      details: { retryAfterSec: 57 * 60 },
    });
    // Somebody else still can, and an hour after the first one she can too.
    expect((await ring(mehmet, [zeynep])).targets).toMatchObject([{ state: 'sent' }]);
    await kit.clock.advance('57m');
    expect((await ring(ayse, [zeynep])).targets).toMatchObject([{ state: 'sent' }]);
  });

  test('the words of somebody she has blocked are not shown, the siren still comes', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    await block(zeynep, mehmet);
    const { id } = await ring(mehmet, [ayse, zeynep], { message: 'Konuşmamız lazım' });

    expect(sirensOn(zeynep)).toMatchObject([
      { title: 'Mehmet sana sesleniyor', body: 'Senden haber bekliyor', data: { message: null } },
    ]);
    expect(sirensOn(ayse)).toMatchObject([{ body: 'Konuşmamız lazım' }]);
    expect((await zeynep.get('/sirens')).items).toMatchObject([{ id, message: null }]);
    await kit.clock.advance('10m');
    expect(JSON.stringify(await zeynep.get('/feed'))).not.toContain('Konuşmamız');
    expect(JSON.stringify(await listed(zeynep))).not.toContain('Konuşmamız');
    // He cannot tell from it that he is blocked.
    expect((await mehmet.get('/sirens')).items).toMatchObject([{ id, message: 'Konuşmamız lazım' }]);
    expect((await mehmet.get('/feed')).items).toHaveLength(2);
  });

  test('the same call twice is one siren, and nobody sounds one at themselves', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const body = { id: randomUUID(), memberIds: [zeynep.id], message: null };
    await Promise.all([ayse.post('/sirens', body), ayse.post('/sirens', body)]);
    expect(sirensOn(zeynep)).toHaveLength(1);
    await mehmet.post('/sirens', body).fails('conflict');
    await ayse.post('/sirens', { ...body, id: randomUUID(), memberIds: [ayse.id] }).fails('invalid_request');
    await ayse.post('/sirens', { ...body, id: randomUUID(), memberIds: [] }).fails('invalid_request');
  });

  test('whoever we have suspended rings nobody, but answers and still gets help', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    await kit.ctx.accounts.suspend(mehmet.userId);
    await mehmet
      .post('/sirens', { id: randomUUID(), memberIds: [zeynep.id], message: null })
      .fails('forbidden');
    expect(sirensOn(zeynep)).toEqual([]);

    const { id } = await ring(ayse, [mehmet]);
    await mehmet.post(`/sirens/${id}/stop`);
    expect(await states(ayse, id)).toEqual(['answered']);
    await help(mehmet);
    expect(alarms(ayse)).toHaveLength(1);
  });

  test('nobody reaches somebody of another family', async () => {
    const { zeynep } = await kit.family({ members: FAMILY });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    await kemal
      .post('/sirens', { id: randomUUID(), memberIds: [zeynep.id], message: null })
      .fails('not_found');
    expect(received(zeynep)).toEqual([]);
  });
});

describe('somebody cannot be rung at all', () => {
  test('whoever has stopped the protection is out of reach at once', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    await zeynep.phone.post('/pause', { at: kit.clock.now(), paused: true });
    kit.clear();
    const { id, targets } = await ring(ayse, [zeynep]);
    expect(targets).toMatchObject([{ state: 'unreachable' }]);
    await kit.clock.advance('5m');
    expect(sirensOn(zeynep)).toEqual([]);
    expect(await states(ayse, id)).toEqual(['unreachable']);
  });

  test('during a silent SOS: for whoever is left out like a phone without a connection', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
    await nermin.phone.offline();
    await help(zeynep, { kind: 'silent' });
    kit.clear();

    // Zeynep hides from Ayşe, and Nermin has really lost her connection.
    const { id } = await ring(ayse, [zeynep, nermin]);
    expect(await states(ayse, id)).toEqual(['sent', 'sent']);
    await kit.clock.advance('10s');
    expect(await states(ayse, id)).toEqual(['unreachable', 'unreachable']);
    await kit.clock.advance('10m');
    const { items } = await ayse.get('/feed');
    expect(items.map(({ data }: Json) => data.answered)).toEqual([false, false]);
    // Mehmet knows of it, and learns that he must not do this now.
    expect((await ring(mehmet, [zeynep])).targets).toMatchObject([{ state: 'not_allowed' }]);
    // Her open app may look again. That page shows only what she has sounded herself.
    expect(sirensOn(zeynep)).toEqual([]);
  });

  test('a silent SOS that begins while it rings: from then on nothing of her phone gets through', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
    zeynep.phone.vanish();
    const { id } = await ring(ayse, [zeynep]);
    await zeynep.phone.online();
    expect(await states(ayse, id)).toEqual(['ringing']);
    const [siren] = sirensOn(zeynep);
    await help(zeynep, { kind: 'silent' });
    kit.clear();
    // She makes it quiet. Nobody tells her that Ayşe knows, because Ayşe does not.
    expect(await zeynep.phone.press(siren!, 'answer')).toBeUndefined();
    await kit.clock.advance('5m');

    expect(sirensOn(zeynep)).toEqual([]);
    expect(await states(ayse, id)).toEqual(['ringing']);
    expect(kit.pushes(ayse)).toEqual([]);
    await kit.clock.advance('5m');
    expect((await ayse.get('/feed')).items).toMatchObject([{ data: { sirenId: id, answered: false } }]);
  });
});

test('a siren from before the end of a silent SOS never rings: she may be ending it where she hides', async () => {
  const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
  const { id } = await help(zeynep, { kind: 'silent' });
  await ring(ayse, [zeynep]);
  await kit.clock.advance('1m');
  await end(zeynep, id);
  await kit.clock.advance('9m');
  expect(sirensOn(zeynep)).toEqual([]);
  // From now on her phone rings like any other.
  await ring(ayse, [zeynep]);
  expect(sirensOn(zeynep)).toHaveLength(1);
});

test('the file with all data holds what I sounded and what rang here, not what was refused', async () => {
  const { ayse, zeynep, can } = await kit.family({ members: FAMILY });
  await ring(ayse, [zeynep]);
  await kit.clock.advance('1s');
  await ring(zeynep, [can], { message: 'Aşağı gel' });
  const [hers, his] = [await kit.ctx.privacy.export(zeynep.userId), await kit.ctx.privacy.export(can.userId)];
  expect(hers.sirens).toMatchObject([
    { from: 'Zeynep', to: 'Can', message: 'Aşağı gel', state: 'not_allowed' },
    { from: 'Ayşe', to: 'Zeynep', message: 'Beni ara' },
  ]);
  expect(his.sirens).toEqual([]);
});

test('after a month nobody can look up any more who rang whom', async () => {
  const { ayse, zeynep } = await kit.family({ members: FAMILY });
  const { id } = await ring(ayse, [zeynep]);
  await kit.clock.jump('31d');
  await kit.ctx.cleanup.start();
  await kit.settle();
  await ayse.post(`/sirens/${id}/stop`, {}).fails('not_found');
  expect(await kit.ctx.privacy.export(ayse.userId)).toMatchObject({ sirens: [] });
});
