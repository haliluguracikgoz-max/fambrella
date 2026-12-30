import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { closeContacts } from '../../db/schema/index.ts';
import type { Json, TestMember } from '../../testing/kit.ts';
import { createStories, PILL, states } from './story.ts';

const { kit, at, agree, family, add, doses, answer, ringing } = await createStories();
const { emergencies } = kit.ctx;

/**
 * Nermin takes medicines. Ayşe and Mehmet are her close contacts, Elif cares for her. At 12:50 she calls for help
 * without a sound, and only Ayşe is to know. For Mehmet and Elif her phone has lost its connection.
 */
async function hiding(medicine = {}) {
  const people = await family({
    members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder', elif: 'caregiver' },
  });
  const { ayse, mehmet, nermin } = people;
  await agree(nermin);
  await kit.ctx.db.insert(closeContacts).values([
    { memberId: nermin.id, contactId: ayse.id, position: 0 },
    { memberId: nermin.id, contactId: mehmet.id, position: 1 },
  ]);
  await add(nermin, nermin, medicine);
  await kit.clock.to(at('12:50'));
  await emergencies.choose(await nermin.me(), { to: [ayse.id], contacts: 'all' });
  await emergencies.start({
    sosId: randomUUID(),
    userId: nermin.userId,
    deviceId: nermin.phone.deviceId,
    kind: 'silent',
    at: kit.clock.now(),
    point: null,
  });
  await kit.settle();
  kit.clear();
  return people;
}

async function safeAgain(person: TestMember) {
  const running = await emergencies.running(person.userId);
  await emergencies.end(running?.sosId ?? '');
  await kit.settle();
}

const feedOf = async (person: TestMember) =>
  (await person.get('/feed')).items.map((entry: Json) => entry.type);

describe('during a silent SOS', () => {
  test('a missed dose is told to whoever was left out, as with a phone that is gone', async () => {
    const { ayse, mehmet, elif, nermin } = await hiding();
    await kit.clock.to(at('13:31'));
    const message = { type: 'dose.missed', title: 'Nermin ilacını almamış görünüyor' };
    expect(kit.pushes(ayse, 'dose.missed')).toMatchObject([
      { ...message, body: 'Tansiyon ilacı, saat 13:00. Belki yalnızca işaretlemeyi unuttu.' },
    ]);
    // Without this message he would know that something else is going on, and her phone must not seem to be there.
    expect(kit.pushes(mehmet, 'dose.missed')).toMatchObject([
      { ...message, body: 'Tansiyon ilacı, saat 13:00. Telefonuna ulaşılamıyordu, almış olabilir.' },
    ]);
    for (const person of [mehmet, elif]) {
      expect(await feedOf(person)).toContain('dose.missed');
      expect(states(await doses(person, nermin))).toEqual(['13:00 missed']);
    }
  });

  test('what she answers reaches only those who know, and all others when it is over', async () => {
    const { ayse, mehmet, elif, nermin } = await hiding();
    await kit.clock.to(at('13:05'));
    kit.clear();
    const [dose] = await doses(nermin);
    expect(await answer(nermin, dose, 'taken')).toMatchObject({ state: 'taken', by: nermin.id });

    for (const person of [nermin, ayse]) {
      expect(states(await doses(person, nermin))).toEqual(['13:00 taken']);
      expect(kit.events(person, 'med.changed')).toHaveLength(1);
    }
    for (const person of [mehmet, elif]) {
      expect(await doses(person, nermin)).toMatchObject([{ state: 'due', at: null, by: null }]);
      expect(kit.events(person, 'med.changed')).toEqual([]);
    }
    // Her own phone has understood, and the file with her data does not mention that anything is held back.
    await expect(ringing(nermin, '13:00')).rejects.toThrow('Nothing rings');
    const file = JSON.stringify(await kit.ctx.privacy.export(nermin.userId));
    expect(file).toContain('"state":"taken"');
    expect(file).not.toMatch(/held|missedToldTo/);

    // Half an hour after the time it is missed, but only for them.
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse, 'dose.missed')).toEqual([]);
    expect(await feedOf(ayse)).not.toContain('dose.missed');
    expect(kit.pushes(mehmet, 'dose.missed')).toMatchObject([
      { body: 'Tansiyon ilacı, saat 13:00. Telefonuna ulaşılamıyordu, almış olabilir.' },
    ]);
    for (const person of [mehmet, elif]) {
      expect(await feedOf(person)).toContain('dose.missed');
      expect(states(await doses(person, nermin))).toEqual(['13:00 missed']);
    }

    // It is over. Her phone seems to come back and to bring its answer.
    await kit.clock.to(at('14:00'));
    kit.clear();
    await safeAgain(nermin);
    await kit.clock.advance('10m');
    for (const person of [mehmet, elif, ayse, nermin]) {
      expect(await doses(person, nermin)).toMatchObject([
        { state: 'taken', at: at('13:05').toISOString(), by: nermin.id },
      ]);
      expect(await feedOf(person)).not.toContain('dose.missed');
    }
    expect(kit.pushes(mehmet, 'dose.taken')).toMatchObject([
      {
        title: 'Nermin ilacını zamanında almış',
        body: 'Tansiyon ilacı, saat 13:05. Telefonu çevrimdışıydı, haber şimdi geldi.',
      },
    ]);
    // She had known all the time.
    expect(kit.pushes(ayse, 'dose.taken')).toEqual([]);
  });

  test('she can take an answer back, and then nothing was held', async () => {
    const { ayse, mehmet, nermin } = await hiding();
    await kit.clock.to(at('13:05'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    await kit.clock.advance('1m');
    expect(await answer(nermin, dose, 'due')).toMatchObject({ state: 'due', at: null });
    expect((await ringing(nermin, '13:00')).reminder.title).toBe(PILL.name);
    await safeAgain(nermin);
    await kit.clock.to(at('13:31'));
    for (const person of [ayse, mehmet]) expect(kit.pushes(person, 'dose.missed')).toHaveLength(1);
  });

  test('what somebody else says needs no phone of hers and reaches everybody', async () => {
    const { ayse, mehmet, elif, nermin } = await hiding({ stock: { left: 6, perDose: 1 } });
    await kit.clock.to(at('13:31'));
    kit.clear();
    const [dose] = await doses(elif, nermin);
    await answer(elif, dose, 'taken');
    await kit.clock.advance('5m');
    for (const person of [ayse, mehmet]) {
      expect(states(await doses(person, nermin))).toEqual(['13:00 late']);
      expect(kit.pushes(person, 'dose.taken')).toMatchObject([{ title: 'Nermin ilacını aldı' }]);
      expect(kit.pushes(person, 'med.low')).toMatchObject([{ title: 'Nermin: Tansiyon ilacı azalıyor' }]);
    }
  });
});
