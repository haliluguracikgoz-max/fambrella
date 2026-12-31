import { describe, expect, test } from 'vitest';
import { notificationPrefs } from '../../db/schema/index.ts';
import type { TestMember } from '../../testing/kit.ts';
import { onClock } from './doses.ts';
import { createStories, PILL, states } from './story.ts';

const { kit, day, at, agree, family, home, fullHouse, add, doses, answer, ringing } = await createStories();

describe('a dose', () => {
  test('comes, is due and is taken', async () => {
    const { nermin } = await home();
    const med = await add(nermin, nermin, { note: 'Tok karnına' });

    expect(med).toEqual({
      ...PILL,
      id: expect.any(String),
      memberId: nermin.id,
      startDate: day(),
      endDate: null,
      note: 'Tok karnına',
      stock: null,
      active: true,
      waiting: false,
    });
    expect(await doses(nermin)).toEqual([
      {
        id: expect.any(String),
        medId: med.id,
        memberId: nermin.id,
        name: 'Tansiyon ilacı',
        dose: '1 tablet',
        note: 'Tok karnına',
        day: day(),
        time: '13:00',
        dueAt: at('13:00').toISOString(),
        state: 'upcoming',
        at: null,
        by: null,
      },
    ]);

    await kit.clock.to(at('13:05'));
    const [dose] = await doses(nermin);
    expect(dose.state).toBe('due');
    expect(await answer(nermin, dose, 'taken')).toMatchObject({
      state: 'taken',
      at: at('13:05').toISOString(),
      by: nermin.id,
    });
    expect((await nermin.get('/today')).doses).toMatchObject([{ id: dose.id, state: 'taken' }]);
  });

  test('that is over when the medicine is added is not asked for', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['09:00', '21:00'] });
    expect(states(await doses(nermin))).toEqual(['21:00 upcoming']);
    expect(states(await doses(nermin, nermin, day(1)))).toEqual(['09:00 upcoming', '21:00 upcoming']);
  });

  test('is told to nobody when it is taken on time or skipped', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '15:00'] });
    await kit.clock.to(at('13:20'));
    const [first, second] = await doses(nermin);
    await answer(nermin, first, 'taken');
    await kit.clock.to(at('15:20'));
    await answer(nermin, second, 'skipped');
    await kit.clock.to(at('18:00'));
    expect(states(await doses(nermin))).toEqual(['13:00 taken', '15:00 skipped']);
    expect(kit.pushes(ayse)).toEqual([]);
    expect((await ayse.get('/feed')).items).toEqual([]);
  });

  test('is on screens at once, also on those of the caregiver', async () => {
    const { elif, nermin } = await fullHouse();
    const med = await add(nermin, nermin);
    await kit.clock.to(at('13:01'));
    kit.clear();
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    for (const person of [elif, nermin]) {
      expect(kit.events(person, 'med.changed').map((event) => event.data)).toEqual([
        { id: med.id, memberId: nermin.id },
      ]);
    }
  });
});

describe('a missed dose', () => {
  test('is told once to the close contacts, half an hour later', async () => {
    const { ayse, mehmet, nermin, can, elif } = await fullHouse();
    const med = await add(nermin, nermin);
    await kit.clock.to(at('13:29'));
    expect(kit.pushes(ayse)).toEqual([]);

    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse)).toMatchObject([
      {
        type: 'dose.missed',
        title: 'Nermin ilacını almamış görünüyor',
        body: 'Tansiyon ilacı, saat 13:00. Belki yalnızca işaretlemeyi unuttu.',
        memberId: nermin.id,
        notify: {
          channel: 'meds',
          link: `/meds/${med.id}`,
          face: { name: 'Nermin' },
          actions: [{ kind: 'dial', label: 'Ara', phone: '+90 555 000 00 02' }],
        },
      },
    ]);
    const entry = {
      type: 'dose.missed',
      subjectId: nermin.id,
      data: { medId: med.id, name: 'Tansiyon ilacı' },
    };
    for (const person of [ayse, elif, nermin]) {
      expect((await person.get('/feed')).items).toMatchObject([entry]);
    }
    // She may still take it: the reminder lies there, without another word.
    expect((await ringing(nermin, '13:00')).reminder.title).toBe('Tansiyon ilacı');

    await kit.clock.to(at('20:00'));
    expect(kit.pushes(ayse)).toHaveLength(1);
    for (const other of [mehmet, can, elif]) expect(kit.pushes(other)).toEqual([]);
    for (const other of [mehmet, can]) expect((await other.get('/feed')).items).toEqual([]);
  });

  test('that is taken later is one more line', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('14:10'));
    kit.clear();
    const [dose] = await doses(nermin);
    expect(await answer(nermin, dose, 'taken')).toMatchObject({
      state: 'late',
      at: at('14:10').toISOString(),
    });

    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toMatchObject([
      { type: 'dose.taken', title: 'Nermin ilacını aldı', body: 'Tansiyon ilacı, saat 14:10.' },
    ]);
    expect((await ayse.get('/feed')).items).toMatchObject([
      { type: 'dose.late', actorId: nermin.id, subjectId: nermin.id, data: { doseId: dose.id } },
      { type: 'dose.missed' },
    ]);
    // The same request again, because its answer was lost.
    await answer(nermin, dose, 'taken', at('14:10'));
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toHaveLength(1);
  });

  test('of several medicines is one message, and so is taking them after all', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { name: 'Antibiyotik' });
    await add(nermin, nermin, { name: 'Magnezyum' });
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Nermin ilaçlarını almamış görünüyor',
        body: 'Antibiyotik ve Magnezyum, saat 13:00. Belki yalnızca işaretlemeyi unuttu.',
        notify: { link: `/member/${nermin.id}` },
      },
    ]);
    kit.clear();
    for (const dose of await doses(nermin)) await answer(nermin, dose, 'taken');
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toMatchObject([
      { title: 'Nermin ilaçlarını aldı', body: 'Antibiyotik ve Magnezyum, saat 13:31.' },
    ]);
  });

  test('that is skipped afterwards needs no more words', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('14:00'));
    kit.clear();
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'skipped');
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(states(await doses(nermin))).toEqual(['13:00 skipped']);
  });

  test('is not told to the one who then ticks it off', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('14:00'));
    kit.clear();
    const [dose] = await doses(ayse, nermin);
    // She has called.
    expect(await answer(ayse, dose, 'taken')).toMatchObject({ state: 'late', by: ayse.id });
    await kit.clock.advance('5m');
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('is told in the language and by the clock of whoever reads it', async () => {
    const { nermin, john } = await family({
      members: { john: { role: 'owner', lang: 'en', timezone: 'Europe/London' }, nermin: 'elder' },
    });
    await agree(nermin);
    await add(nermin, nermin);
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(john)).toMatchObject([
      {
        title: 'Nermin may have missed a dose',
        body: "Tansiyon ilacı at 10:00. Maybe it just wasn't marked as taken.",
      },
    ]);
  });

  test('is not told to somebody who switched these messages off', async () => {
    const { ayse, nermin } = await home();
    await kit.ctx.db.insert(notificationPrefs).values({ memberId: ayse.id, meds: false });
    await add(nermin, nermin);
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse)).toEqual([]);
    // It is still written where they look for it.
    expect((await ayse.get('/feed')).items).toHaveLength(1);
  });

  test('is not found by a server that was away and has only just come back', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    // Nobody was there at half past one, and at twenty to two the server starts.
    await kit.ctx.jobs.cancel(`meds:${nermin.id}`);
    await kit.clock.to(at('13:40'));
    await onClock(kit.ctx, nermin.id, at('13:40'));
    await kit.clock.advance('4m');
    expect(kit.pushes(ayse)).toEqual([]);

    // Now the phones can hand in what they kept.
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken', at('13:10'));
    await kit.clock.advance('1h');
    expect(states(await doses(nermin))).toEqual(['13:00 taken']);
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

describe('two answers', () => {
  const stockOf = async (person: TestMember) => (await person.get('/meds')).items[0].stock.left;

  test('are one dose, taken when it was said first', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { stock: { left: 10, perDose: 1 } });
    await kit.clock.to(at('13:20'));
    const [dose] = await doses(nermin);
    expect(await answer(ayse, dose, 'taken', at('13:20'))).toMatchObject({ counted: true });
    // The phone sends it again when it has not heard the answer.
    expect(await answer(ayse, dose, 'taken', at('13:20'))).toMatchObject({ counted: true });
    // Two people may each have given a tablet, so the second one is told.
    expect(await answer(nermin, dose, 'taken', at('13:02'))).toMatchObject({
      counted: false,
      reason: 'alreadyTaken',
      message: 'Tansiyon ilacı: Ayşe bu dozu zaten alındı olarak işaretledi, saat 13:20.',
      at: at('13:02').toISOString(),
      by: nermin.id,
    });
    expect(await answer(ayse, dose, 'taken', at('13:20'))).toMatchObject({
      counted: false,
      message: 'Tansiyon ilacı: Nermin bu dozu zaten alındı olarak işaretledi, saat 13:02.',
    });
    expect(await doses(nermin)).toMatchObject([
      { state: 'taken', at: at('13:02').toISOString(), by: nermin.id },
    ]);
    expect(await stockOf(nermin)).toBe(9);
  });

  test('that disagree: the last word counts, not the last to arrive', async () => {
    const { nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('13:20'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken', at('13:10'));
    await answer(nermin, dose, 'skipped', at('13:05'));
    expect(states(await doses(nermin))).toEqual(['13:00 taken']);
    await answer(nermin, dose, 'skipped', at('13:15'));
    expect(states(await doses(nermin))).toEqual(['13:00 skipped']);
  });

  test('can be taken back, and then the clock goes on', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('13:02'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    await expect(ringing(nermin, '13:00')).rejects.toThrow('Nothing rings');
    await kit.clock.to(at('13:03'));
    expect(await answer(nermin, dose, 'due')).toMatchObject({ state: 'due', at: null, by: null });
    expect((await ringing(nermin, '13:00')).reminder.title).toBe('Tansiyon ilacı');
    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse, 'dose.missed')).toHaveLength(1);
  });

  test('taken back long after its time: it is missed, and that is said', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('13:02'));
    const [dose] = await doses(nermin);
    await answer(nermin, dose, 'taken');
    await kit.clock.to(at('15:00'));
    await answer(nermin, dose, 'due');
    await kit.clock.advance('1m');
    expect(states(await doses(nermin))).toEqual(['13:00 missed']);
    expect(kit.pushes(ayse, 'dose.missed')).toHaveLength(1);
  });

  test('to a dose of last week come too late', async () => {
    const { nermin } = await home();
    await add(nermin, nermin);
    const [dose] = await doses(nermin);
    await nermin.phone.offline();
    await kit.clock.advance('9d');
    const problem = await answer(nermin, dose, 'taken').fails('gone');
    expect(problem.message).toContain('bir haftadan uzun');
  });

  test('far too early are not taken for the dose of the evening', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['21:00'] });
    const [dose] = await doses(nermin);
    const problem = await answer(nermin, dose, 'taken').fails('conflict');
    expect(problem.details).toEqual({ dueAt: at('21:00').toISOString() });
    expect(problem.message).toBe(
      'Bu dozun saati 21:00, o yüzden işaretlemedik. Zamanı gelince hatırlatacağız.',
    );
    await kit.clock.to(at('18:30'));
    expect(await answer(nermin, dose, 'taken')).toMatchObject({ state: 'taken' });
  });
});
