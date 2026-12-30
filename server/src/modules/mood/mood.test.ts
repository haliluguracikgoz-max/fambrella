import { describe, expect, test } from 'vitest';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';
import { createKit } from '../../testing/kit.ts';
import { joinLater, leave } from '../../testing/later.ts';

// One server with its own empty database for this file. It is Monday, 1 March 2027, noon in Istanbul, and the clock
// goes on from one test to the next.
const kit = await createKit();
const ZONE = 'Europe/Istanbul';
const today = () => localDay(kit.clock.now(), ZONE);
const noonTomorrow = () => kit.clock.to(momentOf(addDays(today(), 1), '12:00', ZONE));

describe('choosing a face', () => {
  test('the whole family sees it at once', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const day = today();

    const mood = await ayse.put('/mood', { day, level: 4, note: '  Güzel bir gün ' });

    expect(mood).toMatchObject({ memberId: ayse.id, day, level: 4, note: 'Güzel bir gün' });
    expect(await mehmet.get('/moods', { from: day, to: day })).toEqual({ items: [mood] });
    expect(kit.events(mehmet, 'mood.changed')).toMatchObject([{ data: { memberId: ayse.id, day } }]);
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('changing it on the same day replaces it, and the feed mentions it once', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const day = today();

    await ayse.put('/mood', { day, level: 4, note: 'İyi' });
    await ayse.put('/mood', { day, level: 5, note: '' });

    expect((await ayse.get('/moods', { from: day, to: day })).items).toMatchObject([
      { level: 5, note: null },
    ]);
    expect((await ayse.get('/feed')).items).toMatchObject([
      { type: 'mood.set', actorId: ayse.id, subjectId: ayse.id, data: { day, level: 5, note: null } },
    ]);
    expect((await ayse.get('/today')).myMood).toMatchObject({ level: 5 });
  });

  test('a face can be taken back, and nothing of it is left', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const day = today();
    await ayse.put('/mood', { day, level: 1 });
    kit.clear();

    await ayse.delete(`/moods/${day}`);
    await ayse.delete(`/moods/${day}`);

    expect((await mehmet.get('/moods', { from: day, to: day })).items).toEqual([]);
    expect((await mehmet.get('/feed')).items).toEqual([]);
    expect(kit.events(mehmet).map((event) => event.type)).toEqual(['feed.changed', 'mood.changed']);
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('what waited on a phone without internet never replaces a newer choice', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const day = today();
    const morning = kit.clock.now();
    await kit.clock.advance('3h');
    await ayse.put('/mood', { day, level: 4 });

    expect(await ayse.put('/mood', { day, level: 2, at: morning })).toMatchObject({ level: 4 });
    expect((await ayse.get('/moods', { from: day, to: day })).items).toMatchObject([{ level: 4 }]);

    // A clock that is a few minutes slow does not make somebody's next tap an old one.
    const slow = plus(kit.clock.now(), '-5m');
    expect(await ayse.put('/mood', { day, level: 3, at: slow })).toMatchObject({ level: 3 });
  });

  test('only the last seven days are open, in the time zone of the person', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', timezone: 'Pacific/Auckland' } },
    });
    await noonTomorrow();
    const day = today();

    await ayse.put('/mood', { day: addDays(day, -6), level: 3 });
    const problem = await ayse.put('/mood', { day: addDays(day, -7), level: 3 }).fails('invalid_request');
    expect(problem.message).toBe('Yalnızca son yedi gün için seçebilirsin.');
    await ayse.put('/mood', { day: addDays(day, 1), level: 3 }).fails('invalid_request');

    // At noon in Istanbul it is already late in the evening in Auckland; four hours later it is tomorrow there.
    await kit.clock.advance('4h');
    await john.put('/mood', { day: addDays(day, 1), level: 3 });
  });

  test('nobody outside the family learns that it exists', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const day = today();

    await kemal.user.get(`/families/${ayse.familyId}/moods`, { from: day, to: day }).fails('not_found');
    await kemal.user.put(`/families/${ayse.familyId}/mood`, { nonsense: true }).fails('not_found');
    await kemal.user.delete(`/families/${ayse.familyId}/moods/${day}`).fails('not_found');
  });

  test('a period has an end', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await ayse.get('/moods', { from: addDays(today(), -91), to: today() });
    await ayse.get('/moods', { from: addDays(today(), -92), to: today() }).fails('invalid_request');
  });
});

describe('a low mood', () => {
  test('is mentioned to the close contacts, once a day and in their language', async () => {
    const { ayse, john, can } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, can: 'child' },
    });
    const day = today();

    // For the owner that is the first adult, for everybody else the owner.
    await ayse.put('/mood', { day, level: 2 });
    await kit.clock.advance('10m');
    await ayse.put('/mood', { day, level: 1 });
    await ayse.put('/mood', { day, level: 4 });
    await ayse.put('/mood', { day, level: 1 });
    await kit.clock.advance('10m');

    expect(kit.pushes(john)).toMatchObject([
      {
        type: 'mood.low',
        title: "Ayşe isn't feeling great today",
        body: 'A call or a short message might help.',
        memberId: ayse.id,
        notify: {
          channel: 'mood',
          sound: 'soft',
          link: `/member/${ayse.id}`,
          face: { name: 'Ayşe' },
          actions: [{ kind: 'dial', label: 'Call', phone: '+90 555 000 00 01' }],
        },
      },
    ]);
    expect(kit.pushes(can)).toEqual([]);
    expect(kit.pushes(ayse)).toEqual([]);

    await noonTomorrow();
    await ayse.put('/mood', { day: today(), level: 2 });
    await kit.clock.advance('10m');
    expect(kit.pushes(john)).toHaveLength(2);
  });

  test('waits two minutes: a slip of the finger worries nobody, and a note goes along', async () => {
    const { ayse, zeynep, can } = await kit.family({
      members: { ayse: 'owner', zeynep: 'adult', can: 'child' },
    });
    const day = today();

    await zeynep.put('/mood', { day, level: 1 });
    await can.put('/mood', { day, level: 1 });
    await kit.clock.advance('1m');
    expect(kit.pushes(ayse)).toEqual([]);
    await zeynep.put('/mood', { day, level: 5 });
    await can.put('/mood', { day, level: 1, note: 'Başım ağrıyor' });
    await kit.clock.advance('10m');

    expect(kit.pushes(ayse)).toMatchObject([
      { memberId: can.id, title: 'Can bugün pek iyi değil', body: 'Başım ağrıyor' },
    ]);
  });

  test('disappears from their phones when the day turns out better', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.put('/mood', { day: today(), level: 2 });
    await kit.clock.advance('10m');
    const [push] = kit.pushes(ayse);

    await can.put('/mood', { day: today(), level: 4 });

    expect(ayse.phone.received.at(-1)).toMatchObject({ type: 'cancel', data: { tag: push?.notify?.tag } });
  });

  test('reaches a phone that was offline when it comes back', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await ayse.phone.offline();

    await can.put('/mood', { day: today(), level: 1 });
    await kit.clock.advance('2h');
    expect(kit.pushes(ayse)).toEqual([]);

    await ayse.phone.online();
    expect(kit.pushes(ayse)).toMatchObject([{ type: 'mood.low', memberId: can.id }]);
  });

  test('of another day is not mentioned any more', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.put('/mood', { day: addDays(today(), -1), level: 1 });
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

describe('the daily question', () => {
  test('is asked by the phone itself until there is an answer', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await noonTomorrow();
    kit.clear();
    expect(await ayse.get('/mood-reminder')).toEqual({ enabled: false, at: '20:00' });

    await ayse.put('/mood-reminder', { enabled: true, at: '21:30' });

    expect(ayse.phone.received).toMatchObject([{ type: 'config.changed' }]);
    const { reminders } = await ayse.phone.get('/config');
    expect(reminders).toHaveLength(7);
    // Never past midnight: then the answer would belong to the next day.
    expect(reminders[0]).toMatchObject({
      kind: 'mood',
      at: momentOf(today(), '21:30', ZONE).toISOString(),
      expiresAt: momentOf(addDays(today(), 1), '00:00', ZONE).toISOString(),
      title: 'Bugün nasıl geçti?',
      link: '/mood',
    });

    await ayse.put('/mood', { day: today(), level: 5 });
    const later = (await ayse.phone.get('/config')).reminders;
    expect(later).toHaveLength(6);
    expect(later[0].at).toBe(momentOf(addDays(today(), 1), '21:30', ZONE).toISOString());
  });
});

describe('who comes and who goes', () => {
  test('somebody new sees no mood from before they joined', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const day = today();
    await ayse.put('/mood', { day, level: 2, note: 'Yorgunum' });
    await kit.clock.advance('1h');
    const zeynep = await joinLater(kit, ayse, 'Zeynep', 'adult');

    expect((await zeynep.get('/moods', { from: day, to: day })).items).toEqual([]);
    await ayse.put('/mood', { day, level: 4 });
    expect((await zeynep.get('/moods', { from: day, to: day })).items).toMatchObject([{ level: 4 }]);
  });

  test('whoever leaves takes their moods along', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const day = today();
    await can.put('/mood', { day, level: 1 });

    await leave(kit, can);

    await kit.clock.advance('10m');
    expect(kit.pushes(ayse)).toEqual([]);
    expect((await ayse.get('/moods', { from: day, to: day })).items).toEqual([]);
    expect((await ayse.get('/feed')).items).toEqual([]);
    expect((await kit.ctx.privacy.export(can.userId)).moods).toEqual([]);
  });
});
