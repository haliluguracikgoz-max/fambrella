import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

const listOf = async (person, kind) => (await person.list('/lists')).find((list) => list.kind === kind);
const itemOf = async (person, id) => (await person.list('/lists')).flatMap(({ items }) => items).find((item) => item.id === id);

export default feature(19, 'Shopping and to-do lists', ({ proves }) => {
  proves('Shared lists that update live.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const shopping = await listOf(ayse, 'shopping');
    assert.ok(shopping && (await listOf(ayse, 'tasks')), 'a new family has one of each kind');
    for (const { screen } of [mehmet, zeynep]) await screen.open();
    const milk = await ayse.make(`/lists/${shopping.id}/items`, { text: 'Süt' });
    for (const person of [mehmet, zeynep]) {
      await person.screen.events.next(({ type, data }) => type === 'list.changed' && data.listId === shopping.id, { what: 'the change of the list' });
      assert.equal((await itemOf(person, milk.id)).text, 'Süt');
    }
    await mehmet.patch(`/lists/${shopping.id}/items/${milk.id}`, { done: true });
    const { doneBy, doneAt } = await itemOf(ayse, milk.id);
    assert.equal(doneBy, mehmet.id);
    assert.ok(doneAt);
  });

  proves('Items can have an amount, a person and a due date.', async ({ household, world }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const tasks = await listOf(ayse, 'tasks');
    const { id } = await ayse.make(`/lists/${tasks.id}/items`, { text: 'Ampul al', amount: '2 adet', assigneeId: mehmet.id, dueAt: world.today(1) });
    const { amount, assigneeId, dueAt } = await itemOf(mehmet, id);
    assert.deepEqual([amount, assigneeId, dueAt], ['2 adet', mehmet.id, world.today(1)]);
  });

  proves('Works offline and merges when back online; an older change never undoes a newer one.', async ({ household, world }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const { id: list } = await listOf(ayse, 'shopping');
    const { id: milk } = await ayse.make(`/lists/${list}/items`, { text: 'Süt', at: world.iso() });
    const path = `/lists/${list}/items`;
    const outbox = (person, method, url, body) => person.app.deliver(method, `/families/${person.fid}${url}`, body);

    await world.pass('1 min');
    mehmet.network.lose();
    const bread = randomUUID();
    const waiting = [
      outbox(mehmet, 'POST', path, { id: bread, text: 'Ekmek', at: world.iso() }),
      outbox(mehmet, 'PATCH', `${path}/${milk}`, { text: 'Yarım yağlı süt', done: true, at: world.iso() }),
    ];
    await world.pass('5 min');
    await ayse.patch(`${path}/${milk}`, { text: 'Laktozsuz süt', at: world.iso() });
    await world.pass('5 min');
    mehmet.network.back();
    await Promise.all(waiting);
    for (const person of [ayse, mehmet]) {
      assert.equal((await itemOf(person, bread)).text, 'Ekmek');
      const { text, doneBy } = await itemOf(person, milk);
      assert.equal(text, 'Laktozsuz süt', 'the newer words stay');
      assert.equal(doneBy, mehmet.id, 'and the tick that nobody has touched since counts');
    }
  });

  proves('Assigned people are told; due items appear in Bugün.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const { id: list } = await listOf(ayse, 'tasks');
    for (const text of ['Ampul al', 'Faturayı öde']) {
      await ayse.make(`/lists/${list}/items`, { text, assigneeId: mehmet.id, dueAt: world.today() });
    }
    await world.pass('1.1 min');
    await mehmet.hears('lists', 'Ampul al');
    for (const person of [mehmet, zeynep]) await person.hearsNothing('lists'); // one message for both, and only to him
    assert.equal((await mehmet.get('/today')).tasks.length, 2);
    assert.equal((await zeynep.get('/today')).tasks.length, 0);
  });
});
