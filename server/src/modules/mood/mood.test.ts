import { describe, expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';

// One server with its own empty database for this file. It is Monday, 1 March 2027, noon in Istanbul.
const kit = await createKit();
const TODAY = '2027-03-01';

describe('choosing a face', () => {
  test('the whole family sees it at once', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });

    const mood = await ayse.put('/mood', { day: TODAY, level: 4, note: '  Güzel bir gün ' });

    expect(mood).toMatchObject({ memberId: ayse.id, day: TODAY, level: 4, note: 'Güzel bir gün' });
    expect(await mehmet.get('/moods', { from: TODAY, to: TODAY })).toEqual({ items: [mood] });
    expect(kit.events(mehmet, 'mood.changed')).toMatchObject([{ data: { memberId: ayse.id, day: TODAY } }]);
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('changing it on the same day replaces it, and the feed mentions it once', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });

    await ayse.put('/mood', { day: TODAY, level: 4 });
    await ayse.put('/mood', { day: TODAY, level: 5, note: 'Daha iyi' });

    expect((await ayse.get('/moods', { from: TODAY, to: TODAY })).items).toMatchObject([{ level: 5 }]);
    expect((await ayse.get('/feed')).items).toMatchObject([
      { type: 'mood.set', actorId: ayse.id, data: { day: TODAY, level: 5, note: 'Daha iyi' } },
    ]);
    expect((await ayse.get('/today')).myMood).toMatchObject({ level: 5 });
  });

  test('only the last seven days are open, in the time zone of the person', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', timezone: 'Pacific/Auckland' } },
    });

    await ayse.put('/mood', { day: '2027-02-23', level: 3 });
    const problem = await ayse.put('/mood', { day: '2027-02-22', level: 3 }).fails('invalid_request');
    expect(problem.message).toBe('Yalnızca son yedi gün için seçebilirsin.');
    await ayse.put('/mood', { day: '2027-03-02', level: 3 }).fails('invalid_request');

    // At noon in Istanbul it is already late in the evening in Auckland; four hours later it is tomorrow there.
    await kit.clock.advance('4h');
    await john.put('/mood', { day: '2027-03-02', level: 3 });
  });

  test('nobody outside the family learns that it exists', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });

    await kemal.user.get(`/families/${ayse.familyId}/moods`, { from: TODAY, to: TODAY }).fails('not_found');
    await kemal.user.put(`/families/${ayse.familyId}/mood`, { nonsense: true }).fails('not_found');
  });
});

describe('a low mood', () => {
  test('is mentioned to the close contacts, once a day and in their language', async () => {
    const { ayse, john, can } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, can: 'child' },
    });

    // For the owner that is the first adult, for everybody else the owner.
    await ayse.put('/mood', { day: TODAY, level: 2 });
    await ayse.put('/mood', { day: TODAY, level: 1 });

    expect(kit.pushes(john)).toMatchObject([
      {
        type: 'mood.low',
        title: "Ayşe isn't feeling great today",
        memberId: ayse.id,
        notify: { channel: 'mood', link: `/member/${ayse.id}`, face: { name: 'Ayşe' } },
      },
    ]);
    expect(kit.pushes(can)).toEqual([]);
  });

  test('reaches a phone that was offline when it comes back', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await ayse.phone.offline();

    await can.put('/mood', { day: TODAY, level: 1 });
    await kit.clock.advance('2h');
    expect(kit.pushes(ayse)).toEqual([]);

    await ayse.phone.online();
    expect(kit.pushes(ayse)).toMatchObject([{ type: 'mood.low', memberId: can.id }]);
  });
});

describe('the daily question', () => {
  test('is asked by the phone itself until there is an answer', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    expect(await ayse.get('/mood-reminder')).toEqual({ enabled: false, at: '20:00' });

    await ayse.put('/mood-reminder', { enabled: true, at: '21:30' });

    expect(ayse.phone.received).toMatchObject([{ type: 'config.changed' }]);
    const { reminders } = await ayse.phone.get('/config');
    expect(reminders).toHaveLength(7);
    expect(reminders[0]).toMatchObject({
      kind: 'mood',
      at: '2027-03-01T18:30:00.000Z',
      title: 'Bugün nasıl geçti?',
    });

    await ayse.put('/mood', { day: TODAY, level: 5 });
    const later = (await ayse.phone.get('/config')).reminders;
    expect(later.map((reminder: { at: string }) => reminder.at.slice(0, 10))).not.toContain(TODAY);
  });
});
