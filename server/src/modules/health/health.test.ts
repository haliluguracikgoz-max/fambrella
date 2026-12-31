import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { emergencyContacts, healthCards } from '../../db/schema/index.ts';
import type { TestMember } from '../../testing/kit.ts';
import { silentSos } from '../../testing/later.ts';
import { createStories } from '../meds/story.ts';

const { kit, day, agree, refuse, family, home, fullHouse, add, leave, cleanUp } = await createStories();

const NOTHING = {
  bloodType: null,
  allergies: [],
  conditions: [],
  notes: null,
  birthDate: null,
  includeMeds: true,
  showOnLockScreen: false,
};
const FACTS = {
  bloodType: 'A+',
  allergies: ['Arı sokması'],
  conditions: ['Astım'],
  notes: 'Spreyim çantamın ön cebinde',
  birthDate: '1985-06-12',
};

/** What an answer says beyond the facts when there is no plan. */
const AROUND = { waiting: false, asked: null, medicines: [], contacts: expect.any(Array) as unknown };

const cardOf = (by: TestMember, person = by) => by.get(`/members/${person.id}/health-card`);
const write = (by: TestMember, person: TestMember, change: object = {}) =>
  by.put(`/members/${person.id}/health-card`, { ...NOTHING, ...change });
/** What somebody reads who finds the locked phone. */
const lockScreen = async (person: TestMember) => (await person.phone.get('/config')).healthCard;
const contact = (person: TestMember, position: number, name: string, phone: string, relation: string) =>
  kit.ctx.db.insert(emergencyContacts).values({ memberId: person.id, position, name, phone, relation });

describe('the health card', () => {
  test('is empty at first and keeps what the person writes', async () => {
    const { nermin } = await home();
    expect(await cardOf(nermin)).toEqual({ ...NOTHING, ...AROUND });

    const card = await write(nermin, nermin, {
      ...FACTS,
      allergies: ['Arı sokması', 'arı sokması', 'Penisilin'],
    });
    expect(card).toEqual({
      ...NOTHING,
      ...FACTS,
      allergies: ['Arı sokması', 'Penisilin'],
      ...AROUND,
    });
    expect(await cardOf(nermin)).toEqual(card);
    expect(kit.pushes(nermin)).toEqual([]);

    // A field that somebody has emptied.
    expect(await write(nermin, nermin, { ...FACTS, notes: ' ' })).toMatchObject({ notes: null });
  });

  test('is read by admins and caregivers, and changed by the person and admins', async () => {
    const { ayse, nermin, elif, mehmet, can } = await fullHouse();
    await write(nermin, nermin, FACTS);
    for (const person of [ayse, elif]) expect(await cardOf(person, nermin)).toMatchObject(FACTS);
    await write(ayse, nermin, { ...FACTS, bloodType: 'B+' });
    await write(elif, nermin, FACTS).fails('forbidden');
    for (const person of [mehmet, can]) {
      await cardOf(person, nermin).fails('forbidden');
      await write(person, nermin, FACTS).fails('forbidden');
    }
    expect(await cardOf(nermin)).toMatchObject({ bloodType: 'B+' });
  });

  test('is fetched again by the open pages of those who may read it', async () => {
    const { ayse, nermin, elif, mehmet, can } = await fullHouse();
    kit.clear();
    await write(nermin, nermin, FACTS);
    const event = { data: { id: nermin.id, memberId: nermin.id } };
    for (const person of [ayse, nermin, elif]) {
      expect(kit.events(person, 'health.changed')).toMatchObject([event]);
    }
    for (const person of [mehmet, can]) expect(kit.events(person, 'health.changed')).toEqual([]);

    // The card shows the change to everybody who may read it. A page that did not hear of it would tell them of the
    // silent SOS.
    const over = await silentSos(kit, nermin, [ayse]);
    kit.clear();
    await write(nermin, nermin, { ...FACTS, notes: null });
    for (const person of [ayse, elif]) expect(kit.events(person, 'health.changed')).toHaveLength(1);
    await over();
  });

  test('says itself what else stands on the locked phone', async () => {
    const { ayse, nermin, elif, mehmet } = await fullHouse();
    await add(nermin, nermin, { name: 'Tansiyon ilacı' });
    await write(nermin, nermin, { showOnLockScreen: true });
    const { medicines, contacts } = await lockScreen(nermin);
    // As long as she has chosen nobody it is Ayşe, who is close to her.
    expect(await cardOf(nermin)).toMatchObject({ medicines, contacts: [{ ...contacts[0], id: null }] });

    await contact(nermin, 0, 'Selin', '+90 555 000 00 07', 'Kardeşi');
    for (const person of [nermin, ayse, elif]) {
      const card = await cardOf(person, nermin);
      expect(card.contacts).toMatchObject([
        { name: 'Selin', id: expect.any(String) },
        { name: 'Ayşe', id: null },
      ]);
      expect(card.medicines).toEqual(medicines);
    }
    // An adult decides alone, and whom Mehmet would call is nobody's business.
    await contact(mehmet, 0, 'Kemal', '+90 555 000 00 06', 'Babası');
    for (const person of [ayse, elif]) expect((await cardOf(person, mehmet)).contacts).toBeNull();
  });

  test('does not exist for another family', async () => {
    const { nermin } = await home();
    await write(nermin, nermin, FACTS);
    const { kemal } = await family({ name: 'Demir', members: { kemal: 'owner' } });
    await cardOf(kemal, nermin).fails('not_found');
    await write(kemal, nermin, FACTS).fails('not_found');
  });

  test('tells the person what an admin has changed, and leaves the switches to them', async () => {
    const { ayse, nermin } = await home();
    await write(nermin, nermin, { ...FACTS, includeMeds: false, showOnLockScreen: false });
    const card = await write(ayse, nermin, { ...FACTS, includeMeds: true, showOnLockScreen: true });
    expect(card).toMatchObject({ includeMeds: false, showOnLockScreen: false });
    expect(kit.pushes(nermin)).toMatchObject([
      {
        type: 'health.changed',
        title: 'Ayşe sağlık kartını güncelledi',
        body: 'Bilgiler doğru mu, bir göz at.',
        notify: { link: '/health' },
      },
    ]);
    // The notification itself says nothing about her health.
    expect(JSON.stringify(kit.pushes(nermin))).not.toContain('Astım');
  });

  test('has to make sense', async () => {
    const { nermin } = await home();
    await write(nermin, nermin, { bloodType: 'C+' }).fails('invalid_request');
    for (const birthDate of ['12.06.1985', '2085-06-12', '1785-06-12']) {
      await write(nermin, nermin, { birthDate }).fails('invalid_request');
    }
    // Nobody here is younger than 13.
    const yearsAgo = (years: number, date: string) => `${Number(date.slice(0, 4)) - years}${date.slice(4)}`;
    await write(nermin, nermin, { birthDate: yearsAgo(13, day(1)) }).fails('invalid_request');
    await write(nermin, nermin, { birthDate: yearsAgo(13, day(0)) });
    await write(nermin, nermin, { allergies: Array(31).fill('x').map(String) }).fails('invalid_request');
  });
});

describe('on the locked phone', () => {
  test('nothing can be read before the person wants it', async () => {
    const { nermin } = await home();
    await write(nermin, nermin, FACTS);
    expect(await lockScreen(nermin)).toBeNull();
    kit.clear();
    await write(nermin, nermin, { ...FACTS, showOnLockScreen: true });
    expect(nermin.phone.received).toMatchObject([{ type: 'config.changed' }]);
    expect(await lockScreen(nermin)).not.toBeNull();
    await write(nermin, nermin, FACTS);
    expect(await lockScreen(nermin)).toBeNull();
  });

  test('stands exactly what is on the card, with the medicines of the plan', async () => {
    const { nermin } = await home();
    await contact(nermin, 1, 'Selin', '+90 555 000 00 07', 'Kardeşi');
    await contact(nermin, 0, 'Kemal', '+90 555 000 00 06', 'Eşi');
    await add(nermin, nermin, { name: 'Tansiyon ilacı' });
    await add(nermin, nermin, { name: 'Magnezyum', dose: '1 kapsül', startDate: day(3) });
    await write(nermin, nermin, { ...FACTS, showOnLockScreen: true });
    expect(await lockScreen(nermin)).toEqual({
      name: 'Nermin',
      ...FACTS,
      medicines: [{ name: 'Tansiyon ilacı', dose: '1 tablet' }],
      contacts: [
        { name: 'Kemal', phone: '+90 555 000 00 06', relation: 'Eşi' },
        { name: 'Selin', phone: '+90 555 000 00 07', relation: 'Kardeşi' },
        { name: 'Ayşe', phone: '+90 555 000 00 01', relation: null },
      ],
    });

    // What starts later stands there from then on, and what has ended is gone.
    await nermin.phone.offline();
    await kit.clock.advance('4d');
    expect((await lockScreen(nermin)).medicines).toHaveLength(2);

    await write(nermin, nermin, { ...FACTS, showOnLockScreen: true, includeMeds: false });
    expect((await lockScreen(nermin)).medicines).toEqual([]);
  });

  test('stand the close contacts wherever nobody was chosen', async () => {
    const { ayse, nermin } = await home();
    await write(nermin, nermin, { showOnLockScreen: true });
    const daughter = { name: ayse.name, phone: '+90 555 000 00 01', relation: null };
    expect((await lockScreen(nermin)).contacts).toEqual([daughter]);

    // The neighbour is quicker there. Her daughter does not disappear because of that.
    await contact(nermin, 0, 'Hatice', '+90 555 000 00 07', 'Komşu');
    const neighbour = { name: 'Hatice', phone: '+90 555 000 00 07', relation: 'Komşu' };
    expect((await lockScreen(nermin)).contacts).toEqual([neighbour, daughter]);

    // Chosen herself she stands there once, with the words of whoever chose her.
    await contact(nermin, 1, 'Ayşe', '+90 555 000 00 01', 'Kızı');
    expect((await lockScreen(nermin)).contacts).toEqual([neighbour, { ...daughter, relation: 'Kızı' }]);

    // There is room for three.
    await contact(nermin, 2, 'Dr. Kaya', '+90 555 000 00 06', 'Doktor');
    await contact(nermin, 3, 'Selin', '+90 555 000 00 05', 'Kardeşi');
    expect((await lockScreen(nermin)).contacts).toHaveLength(4);
  });

  test('stand name and contacts without any health data and without a yes', async () => {
    const { ayse } = await family({ members: { ayse: 'owner', nermin: 'elder' } });
    await contact(ayse, 0, 'Mehmet', '+90 555 000 00 09', 'Eşi');
    const problem = await write(ayse, ayse, { ...FACTS, showOnLockScreen: true }).fails('conflict');
    expect(problem.details).toEqual({ consent: 'health' });
    await write(ayse, ayse, { showOnLockScreen: true });
    expect(await lockScreen(ayse)).toEqual({
      name: 'Ayşe',
      bloodType: null,
      allergies: [],
      conditions: [],
      notes: null,
      birthDate: null,
      medicines: [],
      contacts: [
        { name: 'Mehmet', phone: '+90 555 000 00 09', relation: 'Eşi' },
        { name: 'Nermin', phone: '+90 555 000 00 02', relation: null },
      ],
    });
  });
});

describe('without a yes', () => {
  test('what somebody entered for another is seen by that one alone', async () => {
    const { ayse, mehmet, nermin, elif } = await family({
      members: { ayse: 'owner', mehmet: 'admin', nermin: 'elder', elif: 'caregiver' },
    });
    expect(await write(ayse, nermin, FACTS)).toMatchObject({ ...FACTS, waiting: true });
    expect(await cardOf(ayse, nermin)).toMatchObject({ ...FACTS, waiting: true });
    for (const other of [mehmet, elif]) {
      expect(await cardOf(other, nermin)).toEqual({ ...NOTHING, ...AROUND });
    }
    // She herself learns that something waits for her answer, and not what it says.
    expect(await cardOf(nermin)).toEqual({ ...NOTHING, ...AROUND, asked: { by: ayse.id, what: 'card' } });
    expect(kit.pushes(nermin)).toMatchObject([
      {
        type: 'health.ask',
        title: 'Ayşe senin için sağlık bilgisi girdi',
        notify: { link: '/consent/health' },
      },
    ]);
    expect(kit.events(nermin, 'health.changed')).toHaveLength(1);
    // Entering more on the same day does not ask again.
    await write(ayse, nermin, { ...FACTS, notes: null });
    expect(kit.pushes(nermin)).toHaveLength(1);
  });

  test('yes: what two have entered becomes one card', async () => {
    const { ayse, mehmet, nermin } = await family({
      members: { ayse: 'owner', mehmet: 'admin', nermin: 'elder' },
    });
    await write(ayse, nermin, { bloodType: 'A+', allergies: ['Penisilin'], notes: 'İşitme cihazım var' });
    await kit.clock.advance('1m');
    await write(mehmet, nermin, { allergies: ['penisilin', 'Arı sokması'], birthDate: '1954-02-03' });
    kit.clear();
    await agree(nermin);

    expect(await cardOf(nermin)).toEqual({
      ...NOTHING,
      bloodType: 'A+',
      allergies: ['Penisilin', 'Arı sokması'],
      notes: 'İşitme cihazım var',
      birthDate: '1954-02-03',
      ...AROUND,
    });
    for (const author of [ayse, mehmet]) {
      expect(kit.pushes(author)).toMatchObject([
        { type: 'health.answer', title: 'Nermin onayladı', body: 'Girdiğin sağlık bilgileri kaydedildi.' },
      ]);
    }
  });

  test('no: it is gone, and whoever entered it hears so', async () => {
    const { ayse, nermin } = await family({ members: { ayse: 'owner', nermin: 'elder' } });
    await write(ayse, nermin, FACTS);
    kit.clear();
    await refuse(nermin);
    expect(await cardOf(ayse, nermin)).toEqual({ ...NOTHING, ...AROUND });
    expect(await cardOf(nermin)).toMatchObject({ asked: null });
    expect(kit.pushes(ayse)).toMatchObject([
      { title: 'Nermin sağlık bilgilerinin saklanmasını istemiyor', body: 'Girdiklerin silindi.' },
    ]);
  });

  test('taken back later: only name and contacts can still be read', async () => {
    const { nermin } = await home();
    await add(nermin, nermin);
    await write(nermin, nermin, { ...FACTS, showOnLockScreen: true });
    await refuse(nermin);
    expect(await cardOf(nermin)).toEqual({ ...NOTHING, showOnLockScreen: true, ...AROUND });
    expect(await lockScreen(nermin)).toMatchObject({ name: 'Nermin', bloodType: null, medicines: [] });
    // Agreeing again brings nothing back.
    await agree(nermin);
    expect(await cardOf(nermin)).toMatchObject({ bloodType: null, allergies: [] });
  });
});

describe('the end', () => {
  test('whoever leaves takes the card along', async () => {
    const { nermin } = await home();
    await write(nermin, nermin, { ...FACTS, showOnLockScreen: true });
    const { healthCards: mine } = await kit.ctx.privacy.export(nermin.userId);
    expect(mine).toMatchObject([FACTS]);

    await leave(nermin);
    expect(await lockScreen(nermin)).toBeNull();
    await cleanUp();
    const rows = await kit.ctx.db.select().from(healthCards).where(eq(healthCards.memberId, nermin.id));
    expect(rows).toEqual([]);
  });
});
