import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json, TestMember } from '../../testing/kit.ts';
import { createStories } from '../meds/story.ts';

const { kit, at, day: dayOf, agree, family, add, doses, answer } = await createStories();

/**
 * Nermin has chosen nobody, so it is Ayşe, the owner. Her app is off, and Mehmet, the next adult, stands in for her when
 * there is an alarm. He is somebody whom nobody has chosen: about the health of Nermin he learns as little as Can does.
 */
async function house() {
  const people = await family({
    members: {
      ayse: { role: 'owner', licence: 'trial' },
      can: 'child',
      mehmet: 'adult',
      nermin: 'elder',
    },
  });
  const { nermin } = people;
  await agree(nermin);
  await nermin.put(`/members/${nermin.id}/health-card`, {
    ...CARD,
    includeMeds: true,
    showOnLockScreen: true,
  });
  await nermin.put(`/members/${nermin.id}/safety`, {
    ...(await nermin.get(`/members/${nermin.id}/safety`)),
    siren: { allow: 'close' },
  });
  await add(nermin, nermin, { stock: { left: 20, perDose: 1 } });
  // The trial of Ayşe is over.
  await kit.clock.jump('8d');
  await kit.clock.to(at('12:00', 9));
  kit.clear();
  return people;
}
const CARD = { bloodType: 'A+', allergies: ['Penisilin'], conditions: [], notes: null, birthDate: null };
/** Everything that could tell somebody that she takes something, or what is wrong with her. */
const HEALTH = /ilaç|ilac|doz|tablet|kutu|tansiyon|sağlık|penisilin|A\+|pill|dose|"med\./i;

const contactsOf = async (reader: TestMember, person: TestMember) => {
  const { members } = await reader.get('');
  const { closeContactIds, alarmContactIds } = members.find((one: Json) => one.id === person.id);
  return { close: closeContactIds, alarm: alarmContactIds };
};
const ring = async (by: TestMember, person: TestMember) => {
  const { targets } = await by.post('/sirens', { id: randomUUID(), memberIds: [person.id] });
  return targets[0].state;
};
const typesOf = (person: TestMember) => kit.pushes(person).map(({ type }) => type);

describe('whoever stands in for the owner', () => {
  test('hears first of an alarm and of an empty battery, and everybody can see that', async () => {
    const { ayse, mehmet, can, nermin } = await house();
    for (const reader of [mehmet, can, nermin]) {
      expect(await contactsOf(reader, nermin)).toEqual({ close: [ayse.id], alarm: [mehmet.id] });
    }
    await nermin.phone.beat({ battery: { pct: 12, charging: false } });
    expect(typesOf(mehmet)).toEqual(['safety.battery']);
    expect(typesOf(can)).toEqual([]);

    const { items } = await can.post('/checkins', { memberIds: [nermin.id] });
    await nermin.post(`/checkins/${items[0].id}/answer`, { answer: 'help' });
    expect(typesOf(mehmet)).toEqual(['safety.battery', 'checkin.help']);
  });

  test('hears of a missed dose what the others hear: that she does not answer', async () => {
    const { ayse, mehmet, can, nermin } = await house();
    await kit.clock.to(at('13:31', 9));
    for (const person of [mehmet, can]) {
      expect(kit.pushes(person)).toMatchObject([{ type: 'member.silent', title: 'Nermin yanıt vermiyor' }]);
    }
    const [dose] = await doses(nermin, nermin, dayOf(9));
    await answer(nermin, dose, 'taken');
    await kit.clock.advance('2m');
    for (const person of [mehmet, can]) {
      expect(typesOf(person)).toEqual(['member.silent', 'member.silent']);
      expect(JSON.stringify([person.phone.received, person.screen.events])).not.toMatch(HEALTH);
    }
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('hears neither of an empty box nor of a bad day', async () => {
    const { mehmet, can, nermin } = await house();
    await add(nermin, nermin, { name: 'Kalp ilacı', times: ['11:00'], stock: { left: 3, perDose: 1 } });
    await nermin.put('/mood', { day: dayOf(9), level: 1, note: 'Başım dönüyor' });
    // The round in the morning finds the box.
    await kit.clock.to(at('10:05', 10));
    expect(kit.pushes(nermin, 'med.low')).toHaveLength(1);
    for (const type of ['med.low', 'mood.low']) {
      for (const person of [mehmet, can]) expect(kit.pushes(person, type)).toEqual([]);
    }
  });

  test('cannot open the medicines, the doses or the card, and finds nothing of them anywhere', async () => {
    const { mehmet, can, nermin } = await house();
    await kit.clock.to(at('13:31', 9));
    const [dose] = await doses(nermin, nermin, dayOf(9));
    const [{ id: medId }] = (await nermin.get('/meds')).items;
    for (const person of [mehmet, can]) {
      expect((await person.get('/meds')).items).toEqual([]);
      expect((await person.get('/meds', { memberId: nermin.id })).items).toEqual([]);
      expect((await person.get('/doses', { memberId: nermin.id })).items).toEqual([]);
      await answer(person, dose, 'taken').fails('not_found');
      await person.patch(`/meds/${medId}`, { name: 'Vitamin' }).fails('not_found');
      await person.get(`/members/${nermin.id}/health-card`).fails('forbidden');
      const { items: feed } = await person.get('/feed');
      const pages = [
        feed,
        await person.get('/today'),
        await person.get(''),
        await person.phone.get('/config'),
      ];
      // These two are there for everybody, and empty.
      const read = JSON.stringify(pages).replace('"doses":[]', '').replace('"nextDose":null', '');
      expect(read).not.toMatch(HEALTH);
    }
  });

  test('may not ring her, neither with a siren nor with a loud question', async () => {
    const { mehmet, can, nermin } = await house();
    for (const person of [mehmet, can]) {
      expect(await ring(person, nermin)).toBe('not_allowed');
      expect((await person.get('/sirens')).refusedBy).toContain(nermin.id);
    }
    await mehmet.post('/checkins', { memberIds: [nermin.id] });
    await kit.clock.advance('10m');
    expect(kit.pushes(nermin, 'checkin.ask').map(({ priority }) => priority)).not.toContain('critical');
  });

  test('does not stand on the card of the locked phone', async () => {
    const { ayse, nermin } = await house();
    const { healthCard } = await nermin.phone.get('/config');
    expect(healthCard.contacts).toMatchObject([{ name: 'Ayşe', phone: (await ayse.me()).phone }]);
  });

  test('steps back when the owner has paid, and everything is as it was before', async () => {
    const { ayse, mehmet, can, nermin } = await house();
    await kit.ctx.licence.set(ayse.user.email, { yearsUntil: at('12:00', 300) });
    await kit.settle();
    kit.clear();
    expect(await contactsOf(mehmet, nermin)).toEqual({ close: [ayse.id], alarm: [ayse.id] });

    await nermin.put('/mood', { day: dayOf(9), level: 1, note: null });
    await nermin.phone.beat({ battery: { pct: 12, charging: false } });
    await kit.clock.to(at('13:31', 9));
    expect(typesOf(ayse).toSorted()).toEqual(['dose.missed', 'mood.low', 'safety.battery']);
    expect((await ayse.get('/doses', { memberId: nermin.id })).items).not.toEqual([]);
    expect(await ring(ayse, nermin)).toBe('sent');
    for (const person of [mehmet, can]) {
      expect(kit.pushes(person)).toEqual([]);
      expect((await person.get('/meds', { memberId: nermin.id })).items).toEqual([]);
      expect(await ring(person, nermin)).toBe('not_allowed');
    }
  });
});

test('who comes second for the owner sees nothing of the owner either', async () => {
  const { ayse, mehmet, kemal } = await family({
    members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, kemal: 'adult' },
  });
  await agree(ayse);
  await add(ayse, ayse);
  await kit.clock.jump('8d');
  await kit.clock.to(at('12:00', 9));
  kit.clear();
  expect(await contactsOf(kemal, ayse)).toEqual({ close: [mehmet.id], alarm: [kemal.id] });
  await kit.clock.to(at('13:31', 9));
  expect(typesOf(kemal)).toEqual(['member.silent']);
  expect((await kemal.get('/meds', { memberId: ayse.id })).items).toEqual([]);
});
