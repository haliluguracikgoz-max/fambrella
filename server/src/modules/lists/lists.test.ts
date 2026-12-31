import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { notificationPrefs } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';

// It is Monday, 1 March 2027, noon in Istanbul.
const kit = await createKit();

/** A time on the clock of a phone, some minutes ago or ahead. */
const minutes = (count: number) => new Date(kit.clock.now().getTime() + count * 60_000).toISOString();

const all = async (who: TestMember): Promise<Json[]> => (await who.get('/lists')).items;
const listOf = async (who: TestMember, kind: 'shopping' | 'tasks'): Promise<Json> =>
  (await all(who)).find((list) => list.kind === kind);
/** The lines as one reads them: "Süt 2", "✓ Ekmek". */
const lines = async (who: TestMember, id: string): Promise<string[]> =>
  (await all(who))
    .find((list) => list.id === id)
    ?.items.map((item: Json) =>
      [item.doneAt && '✓', item.text, item.amount].filter((part) => part).join(' '),
    );
const texts = (who: TestMember) => kit.pushes(who).map(({ title, body }) => `${title} | ${body}`);

/** A family with its two lists, and how its members write on them. */
async function family() {
  const people = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', can: 'child', nermin: 'elder' },
  });
  const market: string = (await listOf(people.ayse, 'shopping')).id;
  const tasks: string = (await listOf(people.ayse, 'tasks')).id;
  return { ...people, market, tasks };
}
const write = (who: TestMember, list: string, text: string, more: object = {}) =>
  who.post(`/lists/${list}/items`, { text, ...more });

const leaves = async (who: TestMember) => kit.ctx.accounts.leave(await who.me(), { removed: false });

describe('lists', () => {
  test('a new family finds one to shop and one for what there is to do, in its language', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    expect((await all(ayse)).map(({ kind, title, items }) => [kind, title, items])).toEqual([
      ['shopping', 'Market', []],
      ['tasks', 'Yapılacaklar', []],
    ]);
    expect(await all(can)).toEqual(await all(ayse));
    const { john } = await kit.family({ members: { john: { role: 'owner', lang: 'en' } } });
    expect((await all(john)).map(({ title }) => title)).toEqual(['Groceries', 'To do']);
  });

  test('anybody adds one, gives it another name and deletes it, and all see it at once', async () => {
    const { ayse, can } = await family();
    kit.clear();
    const id = randomUUID();
    const list = await can.post('/lists', { id, kind: 'shopping', title: 'Doğum günü' });
    const changedAt = kit.clock.now().toISOString();
    expect(list).toEqual({ id, kind: 'shopping', title: 'Doğum günü', changedAt, items: [] });
    expect(await can.post('/lists', { id, kind: 'shopping', title: 'Doğum günü' })).toEqual(list);
    expect(kit.events(ayse, 'list.changed')).toMatchObject([{ data: { listId: id } }]);

    const renamed = await ayse.patch(`/lists/${id}`, { title: '  Can  7 yaşında ', at: minutes(0) });
    expect(renamed.title).toBe('Can 7 yaşında');
    // This phone was offline and is only now heard: its word is older.
    expect((await can.patch(`/lists/${id}`, { title: 'Parti', at: minutes(-5) })).title).toBe(renamed.title);

    await can.delete(`/lists/${id}`);
    await can.delete(`/lists/${id}`);
    expect((await all(ayse)).map(({ title }) => title)).toEqual(['Market', 'Yapılacaklar']);
    await write(ayse, id, 'Balon').fails('not_found');
    await ayse.post('/lists', { id, kind: 'shopping', title: 'Doğum günü' }).fails('not_found');
  });

  test('one that arrives twice at the same moment is made once', async () => {
    const { ayse, can } = await family();
    kit.clear();
    const body = { id: randomUUID(), kind: 'tasks', title: 'Okul' };
    const [first, second] = await Promise.all([1, 2].map(() => can.post('/lists', body)));
    expect(second).toEqual(first);
    expect((await all(ayse)).map(({ title }) => title)).toEqual(['Market', 'Yapılacaklar', 'Okul']);
    expect(kit.events(ayse, 'list.changed')).toHaveLength(1);
  });

  test('another family finds nothing here', async () => {
    const { ayse, market } = await family();
    const { id } = await write(ayse, market, 'Süt');
    const { john } = await kit.family({ members: { john: 'owner' } });
    const own = (await listOf(john, 'shopping')).id;
    await write(john, market, 'Bira').fails('not_found');
    await john.patch(`/lists/${market}`, { title: 'Bizim' }).fails('not_found');
    await john.delete(`/lists/${market}`).fails('not_found');
    await john.patch(`/lists/${market}/items/${id}`, { done: true }).fails('not_found');
    await john.patch(`/lists/${own}/items/${id}`, { done: true }).fails('not_found');
    await john.delete(`/lists/${own}/items/${id}`).fails('not_found');
    await john.post(`/lists/${market}/clear-done`, {}).fails('not_found');
    await john.post('/lists', { id: market, kind: 'shopping', title: 'Bizim' }).fails('not_found');
    // The id of a line elsewhere brings nothing over.
    await write(john, own, 'Süt', { id }).fails('not_found');
    const guest = john.user.get(`/families/${ayse.familyId}/lists`);
    await guest.fails('not_found');
    expect(await lines(ayse, market)).toEqual(['Süt']);
  });
});

describe('lines', () => {
  test('are written, ticked, changed, moved and removed', async () => {
    const { ayse, mehmet, market } = await family();
    const milk = await write(ayse, market, ' Süt ', { amount: '2' });
    expect(milk).toEqual({
      id: milk.id,
      text: 'Süt',
      amount: '2',
      assigneeId: null,
      dueAt: null,
      doneAt: null,
      doneBy: null,
      position: 1,
      changedAt: kit.clock.now().toISOString(),
    });
    const bread = await write(ayse, market, 'Ekmek');
    await write(ayse, market, 'Yumurta', { amount: '10' });
    expect(await lines(mehmet, market)).toEqual(['Süt 2', 'Ekmek', 'Yumurta 10']);

    const ticked = await mehmet.patch(`/lists/${market}/items/${milk.id}`, { done: true, at: minutes(0) });
    expect(ticked).toMatchObject({ doneAt: minutes(0), doneBy: mehmet.id });
    await mehmet.patch(`/lists/${market}/items/${bread.id}`, { text: 'Tam buğday ekmeği', position: 9 });
    expect(await lines(ayse, market)).toEqual(['✓ Süt 2', 'Yumurta 10', 'Tam buğday ekmeği']);

    await ayse.patch(`/lists/${market}/items/${milk.id}`, { done: false });
    await ayse.delete(`/lists/${market}/items/${bread.id}`);
    await ayse.delete(`/lists/${market}/items/${bread.id}`);
    expect(await lines(mehmet, market)).toEqual(['Süt 2', 'Yumurta 10']);
  });

  test('the same request again changes nothing and disturbs nobody', async () => {
    const { ayse, mehmet, market } = await family();
    const body = { id: randomUUID(), amount: '2', at: minutes(-1) };
    const first = await write(ayse, market, 'Süt', body);
    kit.clear();
    expect(await write(ayse, market, 'Süt', body)).toEqual(first);
    const tick = { done: true, at: minutes(0) };
    const ticked = await mehmet.patch(`/lists/${market}/items/${first.id}`, tick);
    expect(await mehmet.patch(`/lists/${market}/items/${first.id}`, tick)).toEqual(ticked);
    expect(kit.events(ayse, 'list.changed')).toHaveLength(1);
  });

  test('a line sent twice without a time is written once, and never undoes what came between', async () => {
    const { ayse, mehmet, market } = await family();
    const body = { id: randomUUID(), amount: '2' };
    const [first, second] = await Promise.all([1, 2].map(() => write(ayse, market, 'Süt', body)));
    expect(second).toEqual(first);
    expect(kit.events(mehmet, 'list.changed')).toHaveLength(1);
    const path = `/lists/${market}/items/${body.id}`;
    const changed = await mehmet.patch(path, { amount: '3' });
    expect(await write(ayse, market, 'Süt', body)).toEqual(changed);
    await mehmet.delete(path);
    expect(await write(ayse, market, 'Süt', body)).toBeNull();
    expect(await lines(mehmet, market)).toEqual([]);
  });

  test('a line sent twice by a phone whose clock is ahead is written once as well', async () => {
    const { ayse, mehmet, market } = await family();
    for (const minutesAhead of [5, 90]) {
      const body = { id: randomUUID(), amount: '2', at: minutes(minutesAhead) };
      const [first, second] = await Promise.all([1, 2].map(() => write(ayse, market, 'Süt', body)));
      expect(second).toEqual(first);
      const path = `/lists/${market}/items/${body.id}`;
      await kit.clock.advance('1m');
      const changed = await mehmet.patch(path, { amount: '3', at: minutes(0) });
      await kit.clock.advance('10m');
      expect(await write(ayse, market, 'Süt', body)).toEqual(changed);
      await mehmet.delete(path);
    }
  });

  test('what is ticked is cleared away, and comes back when it is ticked again', async () => {
    const { ayse, mehmet, market } = await family();
    const items = [];
    for (const text of ['Süt', 'Ekmek', 'Yumurta']) items.push(await write(ayse, market, text));
    const [milk, bread, eggs] = items.map(({ id }) => `/lists/${market}/items/${id}`);
    await ayse.patch(`${milk}`, { done: true });
    await ayse.patch(`${bread}`, { done: true });
    // Mehmet put the bread back a moment before; Ayşe could not know.
    await mehmet.patch(`${bread}`, { done: false });
    await kit.clock.advance('1s');
    const itemIds = items.slice(0, 2).map(({ id }) => id);
    const list = await ayse.post(`/lists/${market}/clear-done`, { itemIds, at: minutes(0) });
    expect(list.items.map(({ text }: Json) => text)).toEqual(['Ekmek', 'Yumurta']);

    await kit.clock.advance('1s');
    await ayse.patch(`${milk}`, { done: true, at: minutes(0) });
    expect(await lines(mehmet, market)).toEqual(['✓ Süt', 'Ekmek', 'Yumurta']);
    await ayse.patch(`${eggs}`, { done: true });
    await kit.clock.advance('1s');
    await ayse.post(`/lists/${market}/clear-done`, {});
    expect(await lines(mehmet, market)).toEqual(['Ekmek']);
  });

  test('makes no sense: no words, a wrong day, far too long', async () => {
    const { ayse, market } = await family();
    const add = (more: object) => ayse.post(`/lists/${market}/items`, more).fails('invalid_request');
    await add({});
    await add({ text: '  ' });
    await add({ text: 'Süt', dueAt: '2027-02-30' });
    await add({ text: 'Süt', amount: 'x'.repeat(41) });
    await add({ text: 'x'.repeat(201) });
  });
});

test('whoever we have suspended writes nothing and gives nobody anything to do, but ticks and tidies up', async () => {
  const { ayse, mehmet, can, market, tasks } = await family();
  const milk = await write(ayse, market, 'Süt');
  const room = await write(ayse, tasks, 'Odanı topla');
  await kit.ctx.accounts.suspend(mehmet.userId);

  const refused = await write(mehmet, market, 'Yine ben').fails('forbidden');
  expect(refused.message).toContain('hesabını kısıtladık');
  await mehmet.post('/lists', { kind: 'tasks', title: 'Yine ben' }).fails('forbidden');
  await mehmet.patch(`/lists/${market}`, { title: 'Yine ben' }).fails('forbidden');
  await mehmet.patch(`/lists/${market}/items/${milk.id}`, { text: 'Yine ben' }).fails('forbidden');
  await mehmet.patch(`/lists/${market}/items/${milk.id}`, { amount: 'yine ben' }).fails('forbidden');
  await mehmet.patch(`/lists/${tasks}/items/${room.id}`, { assigneeId: can.id }).fails('forbidden');

  await mehmet.patch(`/lists/${tasks}/items/${room.id}`, { assigneeId: mehmet.id, dueAt: '2027-03-02' });
  await mehmet.patch(`/lists/${tasks}/items/${room.id}`, { assigneeId: null });
  await mehmet.patch(`/lists/${market}/items/${milk.id}`, { done: true });
  await mehmet.post(`/lists/${market}/clear-done`, {});
  expect(await lines(ayse, market)).toEqual([]);
  expect(await lines(ayse, tasks)).toEqual(['Odanı topla']);
});

describe('without internet', () => {
  test('two people change the same line: every field keeps the last word, in whatever order it is heard', async () => {
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const { ayse, mehmet, can, market } = await family();
      const { id } = await write(ayse, market, 'Süt', { at: minutes(-60) });
      const path = `/lists/${market}/items/${id}`;
      const changes = [
        () => ayse.patch(path, { text: 'Yulaf sütü', amount: '1', at: minutes(-30) }),
        () => mehmet.patch(path, { amount: '3', at: minutes(-20) }),
        () => can.patch(path, { done: true, at: minutes(-25) }),
      ];
      for (const index of order) await changes[index]?.();
      expect(await lines(ayse, market)).toEqual(['✓ Yulaf sütü 3']);
    }
  });

  test('a line that somebody needed after it was removed is still there', async () => {
    const { ayse, mehmet, market } = await family();
    const { id } = await write(ayse, market, 'Süt', { at: minutes(-60) });
    const path = `/lists/${market}/items/${id}`;
    expect(await mehmet.patch(path, { amount: '2', at: minutes(-10) })).toMatchObject({ amount: '2' });
    await ayse.delete(`${path}?at=${minutes(-20)}`);
    expect(await lines(ayse, market)).toEqual(['Süt 2']);
    // The other way round it is gone, and an older change does not bring it back.
    await ayse.delete(`${path}?at=${minutes(-5)}`);
    expect(await mehmet.patch(path, { text: 'Keçi sütü', at: minutes(-8) })).toBeNull();
    expect(await lines(ayse, market)).toEqual([]);
    // "Geri al" is a word later than the removal.
    await ayse.patch(path, { text: 'Süt', at: minutes(-4) });
    expect(await lines(mehmet, market)).toEqual(['Süt 2']);
  });

  test('two people write the same thing: it is there once, with what both of them said', async () => {
    const { ayse, mehmet, can, market } = await family();
    await write(mehmet, market, 'Süt', { at: minutes(-9) });
    const own = randomUUID();
    const mine = await write(ayse, market, 'SÜT', { id: own, amount: '2', at: minutes(-8) });
    expect(mine).toMatchObject({ text: 'Süt', amount: '2' });
    const again = await write(ayse, market, 'SÜT', { id: own, amount: '2', at: minutes(-8) });
    expect(again).toEqual(mine);
    expect(await lines(can, market)).toEqual(['Süt 2']);
    await write(can, market, 'Süt', { amount: '1', at: minutes(-7) });
    expect(await lines(can, market)).toEqual(['Süt 2', 'Süt 1']);
  });

  test('a tick on the line that gave way counts, taking it off again does not harm the other one', async () => {
    const { ayse, mehmet, market } = await family();
    const [first, second] = [randomUUID(), randomUUID()];
    await write(mehmet, market, 'Süt', { at: minutes(-9) });
    await write(ayse, market, 'Süt', { id: first, at: minutes(-8) });
    await ayse.delete(`/lists/${market}/items/${first}?at=${minutes(-7)}`);
    expect(await lines(mehmet, market)).toEqual(['Süt']);
    // What she calls something else after all is her own line again.
    await write(ayse, market, 'Süt', { id: second, at: minutes(-6) });
    await ayse.patch(`/lists/${market}/items/${second}`, { text: 'Ayran', at: minutes(-5) });
    expect(await lines(mehmet, market)).toEqual(['Süt', 'Ayran']);
    const third = randomUUID();
    await write(ayse, market, 'süt', { id: third, at: minutes(-4) });
    await ayse.patch(`/lists/${market}/items/${third}`, { done: true, at: minutes(-3) });
    expect(await lines(mehmet, market)).toEqual(['✓ Süt', 'Ayran']);
  });

  test('two rooms to tidy are two things to do', async () => {
    const { ayse, mehmet, can, tasks } = await family();
    await write(ayse, tasks, 'Odanı topla', { assigneeId: can.id });
    await write(ayse, tasks, 'Odanı topla');
    await write(mehmet, tasks, 'odanı topla');
    expect(await lines(ayse, tasks)).toEqual(['Odanı topla', 'Odanı topla']);
  });

  test('a phone whose clock is far ahead does not have the last word for ever', async () => {
    const { ayse, mehmet, market } = await family();
    const { id } = await write(ayse, market, 'Süt', { at: minutes(600) });
    await kit.clock.advance('1m');
    await mehmet.patch(`/lists/${market}/items/${id}`, { text: 'Ayran', at: minutes(0) });
    expect(await lines(ayse, market)).toEqual(['Ayran']);
  });
});

describe('who has to do it', () => {
  test('is told once, with everything that was written within a minute', async () => {
    const { ayse, mehmet, can, tasks } = await family();
    const give = (text: string, more = {}) => write(ayse, tasks, text, { assigneeId: can.id, ...more });
    await give('Odanı topla');
    await kit.clock.advance('30s');
    const { id } = await give('Çöpü çıkar');
    await kit.clock.advance('50s');
    expect(texts(can)).toEqual([]);
    await kit.clock.advance('10s');
    expect(texts(can)).toEqual(['Ayşe sana 2 görev verdi | Odanı topla, Çöpü çıkar']);
    expect(kit.pushes(can)[0]?.notify).toMatchObject({
      channel: 'lists',
      link: `/lists/${tasks}`,
      face: { name: 'Ayşe' },
    });

    // Another day or another word is not new work.
    await ayse.patch(`/lists/${tasks}/items/${id}`, { text: 'Çöpleri çıkar', dueAt: '2027-03-02' });
    await kit.clock.advance('5m');
    expect(texts(can)).toHaveLength(1);
    expect([...texts(ayse), ...texts(mehmet)]).toEqual([]);
  });

  test('is told at last, even if there is always something new', async () => {
    const { ayse, can, tasks } = await family();
    for (let i = 1; i <= 8; i += 1) {
      await write(ayse, tasks, `İş ${i}`, { assigneeId: can.id });
      await kit.clock.advance('40s');
    }
    expect(texts(can)).toEqual(['Ayşe sana 8 görev verdi | İş 1, İş 2, İş 3, İş 4 ve 4 tane daha']);
  });

  test('reads several things with the comma of their language', async () => {
    const { ayse, layla } = await kit.family({
      members: { ayse: 'owner', layla: { role: 'adult', lang: 'ar' } },
    });
    const { id } = await listOf(ayse, 'tasks');
    for (const text of ['خبز', 'حليب']) await write(ayse, id, text, { assigneeId: layla.id });
    await kit.clock.advance('1m');
    expect(kit.pushes(layla).map(({ body }) => body)).toEqual(['خبز، حليب']);
  });

  test('hears nothing of what is done, taken back, given to somebody else or taken by themselves', async () => {
    const { ayse, mehmet, can, tasks } = await family();
    const give = async (text: string) =>
      `/lists/${tasks}/items/${(await write(ayse, tasks, text, { assigneeId: can.id })).id}`;
    await can.patch(await give('Odanı topla'), { done: true });
    await ayse.delete(await give('Çöpü çıkar'));
    await ayse.patch(await give('Köpeği gezdir'), { assigneeId: mehmet.id });
    await write(can, tasks, 'Ödev', { assigneeId: can.id });
    await kit.clock.advance('2m');
    expect(texts(can)).toEqual([]);
    expect(texts(mehmet)).toEqual(['Ayşe sana bir görev verdi | Köpeği gezdir']);
  });

  test('hears about each list by itself, and about several people in one sentence', async () => {
    const { ayse, mehmet, nermin, market, tasks } = await family();
    await write(ayse, market, 'Süt', { amount: '2', assigneeId: mehmet.id });
    await write(nermin, market, 'Kuruyemiş', { amount: '500 g', assigneeId: mehmet.id });
    await write(ayse, tasks, 'Kombi servisini ara', { dueAt: '2027-03-02', assigneeId: mehmet.id });
    await kit.clock.advance('1m');
    expect(texts(mehmet).toSorted()).toEqual([
      'Ayşe sana bir görev verdi | Kombi servisini ara · Yarın',
      'Senden 2 şey isteniyor | Süt 2, Kuruyemiş 500 g',
    ]);
    await write(ayse, market, 'Ekmek', { assigneeId: mehmet.id });
    await kit.clock.advance('1m');
    expect(texts(mehmet)[2]).toBe('Ayşe senden bir şey istiyor | Ekmek');
  });

  test('may switch these messages off', async () => {
    const { ayse, can, tasks } = await family();
    await kit.ctx.db.insert(notificationPrefs).values({ memberId: can.id, lists: false });
    await write(ayse, tasks, 'Odanı topla', { assigneeId: can.id });
    await kit.clock.advance('1m');
    expect(texts(can)).toEqual([]);
  });

  // The list itself shows it to everybody. A message or a line that did not come would tell them of the silent SOS.
  test('hears as always from somebody whose silent SOS leaves them out', async () => {
    const { ayse, mehmet, can, nermin, market, tasks } = await family();
    await kit.ctx.emergencies.choose(await nermin.me(), { to: [ayse.id], contacts: 'all' });
    const { userId, phone } = nermin;
    const more = { deviceId: phone.deviceId, kind: 'silent' as const, at: kit.clock.now(), point: null };
    await kit.ctx.emergencies.start({ sosId: randomUUID(), userId, ...more });
    await kit.settle();
    kit.clear();

    const give = (who: TestMember, text: string, to: TestMember) =>
      write(who, market, text, { assigneeId: to.id });
    await give(nermin, 'Süt', ayse);
    await give(nermin, 'Süt', mehmet);
    await give(can, 'Ekmek', mehmet);
    const { id } = await write(nermin, tasks, 'Çiçekleri sula');
    await nermin.patch(`/lists/${tasks}/items/${id}`, { done: true });
    await kit.clock.advance('1m');
    expect(texts(ayse)).toEqual(['Nermin senden bir şey istiyor | Süt']);
    expect(texts(mehmet)).toEqual(['Senden 2 şey isteniyor | Süt, Ekmek']);
    const done = async (who: TestMember) =>
      (await who.get('/feed')).items.filter(({ type }: Json) => type === 'task.done').length;
    expect([await done(ayse), await done(mehmet)]).toEqual([1, 1]);
  });

  test('must be in this family, and whoever leaves has nothing to do any more', async () => {
    const { ayse, mehmet, can, tasks } = await family();
    const { john } = await kit.family({ members: { john: 'owner' } });
    await write(ayse, tasks, 'Odanı topla', { assigneeId: john.id }).fails('not_found');
    const { id } = await write(ayse, tasks, 'Çöpü çıkar', { assigneeId: mehmet.id });
    const done = await write(ayse, tasks, 'Fatura');
    await mehmet.patch(`/lists/${tasks}/items/${done.id}`, { done: true });
    kit.clear();
    await leaves(mehmet);
    expect((await listOf(can, 'tasks')).items).toMatchObject([
      { id, assigneeId: null },
      { id: done.id, doneBy: null },
    ]);
    expect(kit.events(can, 'list.changed')).toHaveLength(1);
    // Written before that without internet, heard only now.
    const late = await write(ayse, tasks, 'Köpeği gezdir', { assigneeId: mehmet.id });
    expect(late).toMatchObject({ text: 'Köpeği gezdir', assigneeId: null });
    await kit.clock.advance('2m');
    expect(texts(mehmet)).toEqual([]);
  });
});

test('Bugün shows what is due for me or for nobody, and what I did today', async () => {
  const { ayse, can, tasks } = await family();
  await write(ayse, tasks, 'Kombi servisini ara', { dueAt: '2027-02-26', assigneeId: ayse.id });
  await write(ayse, tasks, 'Çiçekleri sula', { dueAt: '2027-03-01' });
  await write(ayse, tasks, 'Odanı topla', { dueAt: '2027-03-01', assigneeId: can.id });
  await write(ayse, tasks, 'Fatura', { dueAt: '2027-03-02', assigneeId: ayse.id });
  await write(ayse, tasks, 'Balkon kapısı', { assigneeId: ayse.id });
  const today = async (who: TestMember) =>
    (await kit.ctx.today.of(await who.me(), '2027-03-01')).tasks as Json[];
  expect((await today(ayse)).map(({ text }) => text)).toEqual(['Kombi servisini ara', 'Çiçekleri sula']);
  const [, , tidy] = (await listOf(can, 'tasks')).items;
  await can.patch(`/lists/${tasks}/items/${tidy.id}`, { done: true });
  expect(await today(can)).toMatchObject([
    { text: 'Çiçekleri sula', listId: tasks, listTitle: 'Yapılacaklar' },
    { text: 'Odanı topla', doneBy: can.id },
  ]);
  await kit.clock.jump('1d');
  const tomorrow = await kit.ctx.today.of(await can.me(), '2027-03-02');
  expect((tomorrow.tasks as Json[]).map(({ text }) => text)).toEqual(['Çiçekleri sula']);
});

test('the feed tells that shopping is done, once a day, and what was done at home', async () => {
  const { ayse, mehmet, market, tasks } = await family();
  const feed = (who: TestMember) =>
    kit.events(who, 'feed.added').map(({ data }) => {
      const { type, data: entry } = data.entry;
      return `${type} ${entry.title ?? entry.text}${entry.count ? ` ${entry.count}` : ''}`;
    });
  kit.clear();
  const tick = async (list: string, text: string) => {
    const { id } = await write(ayse, list, text);
    return () => mehmet.patch(`/lists/${list}/items/${id}`, { done: true });
  };
  const [milk, bread] = [await tick(market, 'Süt'), await tick(market, 'Ekmek')];
  await milk();
  expect(feed(ayse)).toEqual([]);
  await bread();
  await (
    await tick(market, 'Tuz')
  )();
  await (
    await tick(tasks, 'Çöpü çıkar')
  )();
  expect(feed(ayse)).toEqual(['list.done Market 2', 'list.done Market 3', 'task.done Çöpü çıkar']);
  const { items } = await ayse.get('/feed').then(
    (page: Json) => page,
    () => ({ items: null }),
  );
  if (items) expect(items).toHaveLength(2);
});

test('suggests what the family usually writes', async () => {
  const { ayse, mehmet, market, tasks } = await family();
  const bought = async (...texts: string[]) => {
    for (const text of texts) await write(ayse, market, text, { done: true });
    await kit.clock.advance('1s');
    await ayse.post(`/lists/${market}/clear-done`, {});
    await kit.clock.advance('1s');
  };
  await bought('Ekmek', 'süt', 'Ispanak');
  await bought('Süt', 'EKMEK', 'Tuz');
  await bought('Süt');
  const typo = await write(ayse, market, 'Sğt');
  await ayse.delete(`/lists/${market}/items/${typo.id}`);
  await write(ayse, tasks, 'Çöpü çıkar');
  const suggested = async (kind: string) =>
    (await mehmet.get('/lists/suggestions', { kind })).items.map(({ text }: Json) => text);
  expect(await suggested('shopping')).toEqual(['Süt', 'EKMEK', 'Tuz', 'Ispanak']);
  expect(await suggested('tasks')).toEqual(['Çöpü çıkar']);
});

test('a person can take their lines along', async () => {
  const { ayse, mehmet, tasks } = await family();
  await write(mehmet, tasks, 'Fatura');
  await kit.clock.advance('1m');
  await write(ayse, tasks, 'Kombi', { assigneeId: mehmet.id });
  await write(ayse, tasks, 'Çiçekler');
  const { lists } = await kit.ctx.privacy.export(mehmet.userId);
  // Written in the same moment, so they stand in any order.
  expect((lists as Json[]).map(({ list, text }) => `${list}: ${text}`).sort()).toEqual([
    'Yapılacaklar: Fatura',
    'Yapılacaklar: Kombi',
  ]);
});

test('what was ticked a month ago goes by itself, what is off the list half a year later', async () => {
  await kit.ctx.cleanup.start();
  const { ayse, market } = await family();
  await write(ayse, market, 'Süt', { done: true });
  await write(ayse, market, 'Ekmek');
  await kit.clock.jump('29d');
  expect(await lines(ayse, market)).toEqual(['✓ Süt', 'Ekmek']);
  await kit.clock.jump('25h');
  expect(await lines(ayse, market)).toEqual(['Ekmek']);
  const suggested = async () => (await ayse.get('/lists/suggestions')).items.length;
  expect(await suggested()).toBe(2);
  await kit.clock.jump('181d');
  expect(await suggested()).toBe(1);
});
