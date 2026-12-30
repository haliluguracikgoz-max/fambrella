import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { closeContacts, notifications } from '../../db/schema/index.ts';
import type { TestMember } from '../../testing/kit.ts';
import { silentSos } from '../../testing/later.ts';
import { createStories, states } from './story.ts';

const { kit, day: dayOf, at, agree, family, add, doses, answer } = await createStories();

/** What they read, and nothing else has come. */
const reads = (person: TestMember) => kit.pushes(person).map(({ title, body }) => `${title}: ${body}`);
const BOX = { left: 5, perDose: 1 };
/** Nothing here may say that it is about a medicine, neither in words nor in what only the phone sees. */
const GIVES_AWAY = /ilaç|ilac|doz|tablet|kutu|hatırlat|sağlık|med|dose|pill|stock|health|remind/i;

const chooses = (person: TestMember, ...contacts: TestMember[]) =>
  person.put(`/members/${person.id}/close-contacts`, { memberIds: contacts.map(({ id }) => id) });

/** The trials of whoever has one are over. The others have a licence. */
const trialsEnd = async () => {
  await kit.clock.jump('8d');
  await kit.clock.to(at('12:00', 9));
  kit.clear();
};

describe('Fambrella is off on the phones of all close contacts', () => {
  test('whoever may look after the medicines hears of a missed dose, and that it was taken after all', async () => {
    const { ayse, elif, mehmet, can, nermin } = await family({
      members: {
        ayse: 'owner',
        elif: 'caregiver',
        mehmet: { role: 'adult', licence: 'trial' },
        can: 'child',
        nermin: 'elder',
      },
    });
    await agree(nermin);
    await chooses(nermin, mehmet);
    await trialsEnd();
    const med = await add(ayse, nermin);
    kit.clear();
    await kit.clock.to(at('13:31', 9));
    for (const person of [ayse, elif]) {
      expect(kit.pushes(person)).toMatchObject([
        {
          type: 'dose.missed',
          title: 'Nermin ilacını almamış görünüyor',
          notify: { link: `/meds/${med.id}` },
        },
      ]);
    }
    expect([...reads(mehmet), ...reads(can)]).toEqual([]);

    kit.clear();
    const [dose] = await doses(nermin, nermin, dayOf(9));
    await answer(nermin, dose, 'taken');
    await kit.clock.advance('2m');
    for (const person of [ayse, elif])
      expect(reads(person)).toEqual([expect.stringMatching(/^Nermin ilacını aldı/)]);
    expect([...reads(mehmet), ...reads(can)]).toEqual([]);
  });

  test('they hear of a box that runs low as well', async () => {
    const { ayse, mehmet, can, nermin } = await family({
      members: {
        ayse: 'owner',
        mehmet: { role: 'adult', licence: 'trial' },
        can: 'child',
        nermin: 'elder',
      },
    });
    await agree(nermin);
    await chooses(nermin, mehmet);
    await trialsEnd();
    await add(nermin, nermin, { times: ['11:00'], stock: BOX });
    // The round in the morning finds it.
    await kit.clock.to(at('10:05', 10));
    expect(reads(nermin)).toEqual([expect.stringMatching(/^Tansiyon ilacı azalıyor/)]);
    expect(reads(ayse)).toEqual([expect.stringMatching(/^Nermin: Tansiyon ilacı azalıyor/)]);
    expect([...reads(mehmet), ...reads(can)]).toEqual([]);
  });

  test('one of them whose app is on is enough, and nobody else hears it', async () => {
    const { ayse, elif, mehmet, nermin } = await family({
      members: {
        ayse: 'owner',
        elif: 'adult',
        mehmet: { role: 'adult', licence: 'trial' },
        nermin: 'elder',
      },
    });
    await agree(nermin);
    await chooses(nermin, mehmet, elif);
    await trialsEnd();
    await add(nermin, nermin);
    await kit.clock.to(at('13:31', 9));
    expect(reads(elif)).toEqual([expect.stringMatching(/^Nermin ilacını almamış görünüyor/)]);
    expect([...reads(ayse), ...reads(mehmet)]).toEqual([]);
  });
});

describe('and nobody is left who may see the medicines', () => {
  const house = async () => {
    const people = await family({
      members: {
        ayse: { role: 'owner', licence: 'trial' },
        mehmet: 'adult',
        can: 'child',
        nermin: 'elder',
      },
    });
    const { ayse, nermin } = people;
    await agree(nermin);
    await chooses(nermin, ayse);
    await trialsEnd();
    return people;
  };

  test('the others hear that Nermin does not answer, and not what about', async () => {
    const { ayse, mehmet, can, nermin } = await house();
    await nermin.user.patch('/me', { phone: '+905550000004' });
    await add(nermin, nermin);
    kit.clear();
    await kit.clock.to(at('13:31', 9));
    for (const person of [mehmet, can]) {
      const [push, ...more] = kit.pushes(person);
      expect(more).toEqual([]);
      expect(push).toMatchObject({
        title: 'Nermin yanıt vermiyor',
        body: 'Telefonundaki bir bildirime bir süredir yanıt yok. Onu bir arar mısın?',
        notify: {
          channel: 'safety',
          link: `/member/${nermin.id}`,
          actions: [{ kind: 'dial', phone: '+905550000004' }],
        },
      });
      expect(JSON.stringify(push)).not.toMatch(GIVES_AWAY);
      const [{ type }] = (await person.user.get('/notifications')).items;
      expect(type).not.toMatch(GIVES_AWAY);
      expect((await person.get('/feed')).items).toEqual([]);
    }
    expect(reads(ayse)).toEqual([]);

    kit.clear();
    const [dose] = await doses(nermin, nermin, dayOf(9));
    await answer(nermin, dose, 'taken');
    await kit.clock.advance('2m');
    for (const person of [mehmet, can]) {
      const [push, ...more] = kit.pushes(person);
      expect(more).toEqual([]);
      expect(push).toMatchObject({ title: 'Nermin: aramana gerek kalmadı', body: 'Az önce haber geldi.' });
      expect(JSON.stringify(push)).not.toMatch(GIVES_AWAY);
    }
  });

  test('also when the phone of Nermin says nothing', async () => {
    const { mehmet, nermin } = await house();
    await add(nermin, nermin);
    await nermin.phone.offline();
    kit.clear();
    await kit.clock.to(at('13:31', 9));
    const [push] = kit.pushes(mehmet, 'member.silent');
    expect(push).toMatchObject({
      title: 'Nermin: telefonuna ulaşılamıyor',
      body: 'Kapalı ya da internetsiz olabilir. Arayıp ulaşamazsan ev telefonunu ya da yakınındaki birini dene.',
    });
    expect(JSON.stringify(push)).not.toMatch(GIVES_AWAY);
  });

  test('during a silent SOS nobody who knows of it is asked to call', async () => {
    const { mehmet, can, nermin } = await house();
    await add(nermin, nermin);
    await silentSos(kit, nermin, [mehmet]);
    kit.clear();
    await kit.clock.to(at('13:31', 9));
    expect(kit.pushes(mehmet, 'member.silent')).toEqual([]);
    // For Can the phone of Nermin has lost its connection, and he would notice if nothing came.
    expect(kit.pushes(can, 'member.silent')).toMatchObject([{ title: 'Nermin: telefonuna ulaşılamıyor' }]);
  });

  test('a box that runs low is told to Nermin alone', async () => {
    const { ayse, mehmet, can, nermin } = await house();
    await add(nermin, nermin, { times: ['11:00'], stock: BOX });
    // The round in the morning finds it.
    await kit.clock.to(at('10:05', 10));
    expect(reads(nermin)).toEqual([expect.stringMatching(/^Tansiyon ilacı azalıyor/)]);
    expect([ayse, mehmet, can].flatMap(reads)).toEqual([]);
  });

  test('whoever has become a caregiver meanwhile hears in full words that it was taken', async () => {
    const { mehmet, can, nermin } = await house();
    await add(nermin, nermin);
    await kit.clock.to(at('13:31', 9));
    kit.clear();
    await kit.ctx.db.insert(closeContacts).values({ memberId: nermin.id, contactId: mehmet.id, position: 1 });
    const [dose] = await doses(nermin, nermin, dayOf(9));
    await answer(nermin, dose, 'taken');
    await kit.clock.advance('2m');
    expect(reads(mehmet)).toEqual([expect.stringMatching(/^Nermin ilacını aldı/)]);
    expect(reads(can)).toEqual([expect.stringMatching(/^Nermin: aramana gerek kalmadı/)]);
  });
});

test('the app of everybody else is off: the dose is missed, and nobody is said to have heard of it', async () => {
  const { ayse, nermin } = await family({
    members: { ayse: { role: 'owner', licence: 'trial' }, nermin: 'elder' },
  });
  await agree(nermin);
  await trialsEnd();
  await add(nermin, nermin);
  await kit.clock.to(at('13:31', 9));
  expect(states(await doses(nermin, nermin, dayOf(9)))).toEqual(['13:00 missed']);
  expect(reads(ayse)).toEqual([]);
  // With a licence again Ayşe hears of the next one, and not that something was taken which nobody had told her about.
  await kit.ctx.licence.set(ayse.user.email, { yearsUntil: at('12:00', 300) });
  await kit.settle();
  kit.clear();
  const [dose] = await doses(nermin, nermin, dayOf(9));
  await answer(nermin, dose, 'taken');
  await kit.clock.advance('2m');
  expect(reads(ayse)).toEqual([]);
});

describe('the app of the person is off themselves', () => {
  const noticeTo = async (person: TestMember) => {
    const rows = await kit.ctx.db
      .select({ title: notifications.title, body: notifications.body })
      .from(notifications)
      .where(eq(notifications.memberId, person.id));
    return rows.map(({ title, body }) => `${title}: ${body}`);
  };
  const house = () =>
    family({
      members: {
        ayse: 'owner',
        elif: 'caregiver',
        can: 'child',
        nermin: { role: 'elder', licence: 'trial' },
      },
    });

  test('whoever may see the medicines reads that the reminders have stopped, and nobody else', async () => {
    const { ayse, elif, can, nermin } = await house();
    await agree(nermin);
    await add(nermin, nermin);
    await kit.clock.jump('8d');
    const rest = 'Nerede olduğu görünmez, sorular ulaşmaz. SOS yine çalışır.';
    for (const person of [ayse, elif]) {
      expect(kit.pushes(person, 'member.off')).toMatchObject([
        {
          title: 'Nermin: Fambrella kapalı',
          body: `İlaç hatırlatmaları durdu. ${rest}`,
          // Hidden on a locked phone, like a missed dose.
          notify: { channel: 'meds', link: `/member/${nermin.id}` },
        },
      ]);
    }
    expect(kit.pushes(can, 'member.off')).toMatchObject([
      { title: 'Nermin: Fambrella kapalı', body: rest, notify: { channel: 'safety' } },
    ]);
  });

  test('not when there is nothing that could remind them', async () => {
    const { ayse, nermin } = await house();
    await agree(nermin);
    const stopped = await add(nermin, nermin);
    await nermin.patch(`/meds/${stopped.id}`, { active: false });
    await add(nermin, nermin, { name: 'Antibiyotik', endDate: dayOf(2) });
    await kit.clock.jump('8d');
    expect(await noticeTo(ayse)).toContain(
      'Nermin: Fambrella kapalı: Nerede olduğu görünmez, sorular ulaşmaz. SOS yine çalışır.',
    );
  });

  test('not when they have never agreed, because only Ayşe knows of the medicine', async () => {
    const { ayse, elif, nermin } = await house();
    await add(ayse, nermin);
    await kit.clock.jump('8d');
    for (const person of [ayse, elif]) {
      expect(JSON.stringify(kit.pushes(person, 'member.off'))).not.toMatch(/ilaç/i);
    }
  });
});
