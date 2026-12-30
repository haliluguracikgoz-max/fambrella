import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { meds, notifications } from '../../db/schema/index.ts';
import type { Json, TestMember } from '../../testing/kit.ts';
import { createStories, PILL, states } from './story.ts';

const { kit, day, at, agree, refuse, family, home, fullHouse, add, doses, answer, leave, cleanUp } =
  await createStories();

describe('who may', () => {
  test('see and change: the person, admins and caregivers', async () => {
    const { ayse, nermin, elif } = await fullHouse();
    const med = await add(ayse, nermin);
    await kit.clock.to(at('13:05'));
    for (const person of [ayse, elif, nermin]) {
      expect((await person.get('/meds')).items).toMatchObject([{ id: med.id }]);
      const [dose] = await doses(person, nermin);
      expect(await person.patch(`/meds/${med.id}`, { note: person.name })).toMatchObject({
        note: person.name,
      });
      await answer(person, dose, 'taken');
      await kit.clock.advance('1m');
      await answer(person, dose, 'due');
      await kit.clock.advance('1m');
    }
  });

  test('nothing: whoever is neither close nor caring', async () => {
    const { ayse, mehmet, nermin, can } = await fullHouse();
    const med = await add(ayse, nermin, { stock: { left: 10, perDose: 1 } });
    await kit.clock.to(at('13:05'));
    const [dose] = await doses(ayse, nermin);
    for (const person of [mehmet, can]) {
      expect((await person.get('/meds')).items).toEqual([]);
      expect((await person.get('/meds', { memberId: nermin.id })).items).toEqual([]);
      expect(await doses(person, nermin)).toEqual([]);
      expect((await person.get('/today')).doses).toEqual([]);
      await person.patch(`/meds/${med.id}`, { note: 'x' }).fails('not_found');
      await person.delete(`/meds/${med.id}`).fails('not_found');
      await person.post(`/meds/${med.id}/restock`, { add: 1 }).fails('not_found');
      await answer(person, dose, 'taken').fails('not_found');
      await add(person, nermin).fails('forbidden');
      expect(kit.events(person, 'med.changed')).toEqual([]);
    }
  });

  test('look, but not change: a close contact', async () => {
    // For the owner that is the first adult.
    const { ayse, nermin, john } = await family({
      members: { john: 'owner', ayse: 'adult', nermin: 'elder' },
    });
    await agree(john);
    const med = await add(john, john, { stock: { left: 10, perDose: 1 } });
    await kit.clock.to(at('13:05'));
    expect((await ayse.get('/meds')).items).toMatchObject([{ id: med.id }]);
    const [dose] = await doses(ayse, john);
    await answer(ayse, dose, 'taken').fails('forbidden');
    await ayse.patch(`/meds/${med.id}`, { note: 'x' }).fails('forbidden');
    await ayse.post(`/meds/${med.id}/restock`, { add: 1 }).fails('forbidden');
    await ayse.delete(`/meds/${med.id}`).fails('forbidden');
    expect((await nermin.get('/meds')).items).toEqual([]);
  });

  test('not even know: another family', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin, { stock: { left: 10, perDose: 1 } });
    const [dose] = await doses(nermin);
    const { kemal } = await family({ name: 'Demir', members: { kemal: 'owner' } });
    await kemal.get('/meds', { memberId: nermin.id }).fails('not_found');
    await kemal.get('/doses', { memberId: nermin.id, from: day(), to: day() }).fails('not_found');
    await add(kemal, nermin).fails('not_found');
    await kemal.patch(`/meds/${med.id}`, { note: 'x' }).fails('not_found');
    await kemal.delete(`/meds/${med.id}`).fails('not_found');
    await kemal.post(`/meds/${med.id}/restock`, { add: 1 }).fails('not_found');
    await answer(kemal, dose, 'taken').fails('not_found');
    await kemal.user.get(`/families/${nermin.familyId}/meds`).fails('not_found');
  });

  test('what somebody else changes is told to the person', async () => {
    const { ayse, nermin } = await home();
    const med = await add(ayse, nermin, { times: ['09:00', '21:00'] });
    await ayse.patch(`/meds/${med.id}`, { times: ['10:00', '21:00'] });
    // Nothing new, and the count of the box is not worth a message.
    await ayse.patch(`/meds/${med.id}`, { times: ['10:00', '21:00'] });
    await ayse.patch(`/meds/${med.id}`, { stock: { left: 20, perDose: 1 } });
    await ayse.patch(`/meds/${med.id}`, { active: false });
    await ayse.patch(`/meds/${med.id}`, { active: true });
    await ayse.delete(`/meds/${med.id}`);
    expect(kit.pushes(nermin).map(({ title, body }) => `${title}: ${body}`)).toEqual([
      'Ayşe senin için bir ilaç ekledi: Tansiyon ilacı, 09:00, 21:00',
      'Ayşe bir ilacını değiştirdi: Tansiyon ilacı, 10:00, 21:00',
      'Ayşe bir ilacını bitirdi: Tansiyon ilacı. Artık hatırlatmayacağız.',
      'Ayşe bir ilacını yeniden başlattı: Tansiyon ilacı, 10:00, 21:00',
      'Ayşe bir ilacını sildi: Tansiyon ilacı',
    ]);
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

describe('without a yes', () => {
  const toldTo = async (person: TestMember) => {
    const of = eq(notifications.memberId, person.id);
    const rows = await kit.ctx.db.select({ type: notifications.type }).from(notifications).where(of);
    return rows.map((row) => row.type).sort();
  };

  test('nobody keeps their own medicines', async () => {
    const { ayse } = await family({ members: { ayse: 'owner' } });
    const problem = await add(ayse, ayse).fails('conflict');
    expect(problem.details).toEqual({ consent: 'health' });
    await agree(ayse);
    await add(ayse, ayse);
  });

  test('what somebody entered for another is seen by that one alone, and nothing rings', async () => {
    const { ayse, mehmet, nermin, elif } = await family({
      members: { ayse: 'owner', mehmet: 'admin', nermin: 'elder', elif: 'caregiver' },
    });
    const med = await add(ayse, nermin);
    expect(med.waiting).toBe(true);
    await add(ayse, nermin, { name: 'Magnezyum' });

    expect((await ayse.get('/meds')).items).toMatchObject([{ waiting: true }, { waiting: true }]);
    for (const other of [mehmet, nermin, elif]) {
      expect((await other.get('/meds')).items).toEqual([]);
      expect(kit.events(other, 'med.changed')).toEqual([]);
      await other.patch(`/meds/${med.id}`, { note: 'x' }).fails('not_found');
    }
    expect(await doses(ayse, nermin)).toEqual([]);
    expect((await nermin.phone.get('/config')).reminders).toEqual([]);
    expect(await nermin.get(`/members/${nermin.id}/health-card`)).toMatchObject({
      asked: { by: ayse.id, what: 'medicine' },
      medicines: [],
    });
    // Her own phone asks, once, and does not say what it is about.
    expect(kit.pushes(nermin)).toMatchObject([
      {
        title: 'Ayşe senin için sağlık bilgisi girdi',
        body: 'Saklamamızı istiyor musun? Sen evet diyene kadar onu yalnızca giren kişi görür, hatırlatma da gelmez.',
        notify: { link: '/consent/health' },
      },
    ]);
    // Whoever entered it can still change it.
    await ayse.patch(`/meds/${med.id}`, { times: ['14:00'] });
    await kit.clock.advance('3h');
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('yes: everything starts, and whoever entered it hears so', async () => {
    const { ayse, nermin, elif } = await family({
      members: { ayse: 'owner', nermin: 'elder', elif: 'caregiver' },
    });
    await add(ayse, nermin);
    await add(elif, nermin, { name: 'Magnezyum', times: ['15:00'] });
    kit.clear();
    await agree(nermin);

    expect(states(await doses(nermin))).toEqual(['13:00 upcoming', '15:00 upcoming']);
    expect((await ayse.get('/meds')).items).toMatchObject([{ waiting: false }, { waiting: false }]);
    expect(kit.events(elif, 'med.changed')).toHaveLength(2);
    expect((await nermin.phone.get('/config')).reminders).toHaveLength(14);
    for (const author of [ayse, elif]) {
      expect(kit.pushes(author)).toMatchObject([
        {
          type: 'health.answer',
          title: 'Nermin onayladı',
          body: 'Girdiğin sağlık bilgileri kaydedildi. İlaç hatırlatmaları başladı.',
        },
      ]);
    }
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse, 'dose.missed')).toHaveLength(1);
  });

  test('no: it is gone, and whoever entered it hears so', async () => {
    const { ayse, nermin } = await family({ members: { ayse: 'owner', nermin: 'elder' } });
    await add(ayse, nermin);
    kit.clear();
    await refuse(nermin);
    expect((await ayse.get('/meds')).items).toEqual([]);
    expect(kit.events(ayse, 'med.changed')).toHaveLength(1);
    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Nermin sağlık bilgilerinin saklanmasını istemiyor',
        body: 'Girdiklerin silindi, ilaç hatırlatması gelmeyecek.',
      },
    ]);
  });

  test('taken back later: nothing is left, not even in what others have read', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { stock: { left: 3, perDose: 1 } });
    await kit.clock.to(at('13:31'));
    // Something was missed, and the box runs low.
    expect((await ayse.get('/feed')).items).toHaveLength(2);
    expect(await toldTo(ayse)).toEqual(['dose.missed', 'med.low']);
    await refuse(nermin);

    expect((await nermin.get('/meds')).items).toEqual([]);
    expect(await doses(nermin)).toEqual([]);
    expect((await nermin.phone.get('/config')).reminders).toEqual([]);
    expect((await ayse.get('/feed')).items).toEqual([]);
    expect(await toldTo(ayse)).toEqual([]);
    kit.clear();
    await kit.clock.advance('2d');
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

describe('the end', () => {
  test('whoever leaves is not watched any more, and soon nothing is left', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await leave(nermin);
    kit.clear();
    await kit.clock.advance('2h');
    expect(kit.pushes(ayse)).toEqual([]);
    expect((await ayse.get('/meds')).items).toEqual([]);

    await cleanUp();
    const rows = await kit.ctx.db.select().from(meds).where(eq(meds.memberId, nermin.id));
    expect(rows).toEqual([]);
  });

  test('the export has every medicine with its doses', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin);
    const { medicines } = (await kit.ctx.privacy.export(nermin.userId)) as { medicines: Json[] };
    expect(medicines).toHaveLength(1);
    expect(medicines[0]).toMatchObject({ id: med.id, name: PILL.name });
    expect(medicines[0].doses).toHaveLength(9);
  });
});
