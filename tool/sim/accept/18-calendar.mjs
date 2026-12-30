import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { addDays, iso, momentOf } from '../lib/time.mjs';
import { ids } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', elif: 'caregiver' };

const at = (world, days, time) => iso(momentOf(world.today(days), time, world.zone));
const dentist = (world, more = {}) => ({
  title: 'Diş hekimi', kind: 'appointment', allDay: false, startsAt: at(world, 3, '14:30'), endsAt: at(world, 3, '15:15'), ...more,
});
const occurrences = (person, from, to) => person.list(`/events?from=${from}&to=${to}`);

export default feature(18, 'Appointments and shared calendar', ({ proves, onPhone }) => {
  onPhone('Month and list view.', 'the two views');

  proves('An event has title, kind, date and time or all day, place, notes, people, repeat (daily, weekly, monthly, yearly) and reminders (**1 day and 1 hour before** for appointments).', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await mehmet.screen.open();
    const event = await ayse.make('/events', dentist(world, { place: 'Bahariye', notes: 'Röntgenleri getir', memberIds: ids(zeynep) }));
    await mehmet.screen.events.next('calendar.changed');
    const [seen] = await occurrences(mehmet, world.today(3), world.today(3));
    assert.deepEqual(
      [seen.id, seen.title, seen.kind, seen.startsAt, seen.place, seen.notes, seen.memberIds, seen.remindMin, seen.repeat.every, seen.createdBy],
      [event.id, 'Diş hekimi', 'appointment', at(world, 3, '14:30'), 'Bahariye', 'Röntgenleri getir', ids(zeynep), [1440, 60], 'none', ayse.id],
    );

    const from = world.today(1);
    await ayse.make('/events', { title: 'Tatil', kind: 'other', allDay: true, startsAt: from, endsAt: addDays(from, 2) });
    for (const [every, days, expected] of [['day', 6, 7], ['week', 27, 4], ['month', 100, 4], ['year', 390, 2]]) {
      const { id } = await ayse.make('/events', { title: every, kind: 'other', allDay: true, startsAt: from, endsAt: from, repeat: { every, until: null } });
      const found = (await occurrences(mehmet, from, addDays(from, days))).filter((one) => one.id === id);
      assert.equal(found.length, expected, `${every}: ${found.map(({ occurrence }) => occurrence)}`);
    }
  });

  proves('Changing a repeated event asks: only this one, this and the following, or all.', async ({ household, world }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const first = world.today(7);
    const day = (n) => addDays(first, 7 * n);
    const { id } = await ayse.make('/events', dentist(world, {
      title: 'Antrenman', kind: 'other', startsAt: iso(momentOf(first, '18:00', world.zone)), endsAt: iso(momentOf(first, '19:30', world.zone)),
      repeat: { every: 'week', until: null },
    }));
    const titles = async () => (await occurrences(mehmet, first, day(4))).map(({ title }) => title);
    assert.deepEqual(await titles(), Array(5).fill('Antrenman'));

    await ayse.patch(`/events/${id}?scope=one&occurrence=${day(1)}`, { title: 'Maç' });
    assert.deepEqual(await titles(), ['Antrenman', 'Maç', 'Antrenman', 'Antrenman', 'Antrenman']);
    await ayse.patch(`/events/${id}?scope=following&occurrence=${day(3)}`, { title: 'Yüzme' });
    assert.deepEqual(await titles(), ['Antrenman', 'Maç', 'Antrenman', 'Yüzme', 'Yüzme']);
    await ayse.delete(`/events/${id}?scope=one&occurrence=${day(2)}`);
    assert.deepEqual(await titles(), ['Antrenman', 'Maç', 'Yüzme', 'Yüzme']);
    await ayse.delete(`/events/${id}?scope=all`);
    assert.deepEqual(await titles(), ['Yüzme', 'Yüzme']);
  });

  proves('Whoever made it, whoever is involved, admins and caregivers can change it.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, elif, can } = await household({ ...FAMILY, can: 'child' });
    const { id } = await mehmet.make('/events', dentist(world, { memberIds: ids(zeynep) }));
    for (const person of [mehmet, zeynep, ayse, elif]) {
      const notes = `${person.name} yazdı`;
      assert.equal((await person.patch(`/events/${id}`, { notes })).notes, notes);
    }
    assert.equal(await can.tries('PATCH', `/events/${id}`, { notes: 'Can yazdı' }), 403);
    assert.equal(await can.tries('DELETE', `/events/${id}`), 403);
    assert.equal((await can.get(`/events/${id}`)).notes, 'Elif yazdı');
  });

  proves('Reminders come on time without internet on the phones of the people involved, or of whoever made it when nobody is named.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await world.until('10:00');
    await ayse.make('/events', dentist(world, { startsAt: at(world, 1, '12:00'), endsAt: at(world, 1, '13:00'), memberIds: ids(zeynep) }));
    await mehmet.make('/events', dentist(world, { title: 'Araba servisi', startsAt: at(world, 1, '12:00'), endsAt: at(world, 1, '13:00') }));
    for (const { phone, network } of [zeynep, mehmet]) {
      await phone.configured(({ reminders }) => reminders.filter(({ kind }) => kind === 'event').length === 2, { what: 'both reminders' });
      network.lose();
    }
    const rings = async (title) => {
      for (const [person, own] of [[zeynep, 'Diş hekimi'], [mehmet, 'Araba servisi']]) {
        const { reminder } = await person.phone.rang.next('event', { what: `${title}: ${own}` });
        assert.match(`${reminder.title} ${reminder.body}`, new RegExp(own));
      }
    };
    await world.until('11:55');
    for (const { phone } of [zeynep, mehmet]) await phone.rang.none('event', { during: 0 });
    await world.until('12:01');
    await rings('a day before');
    await world.until('10:55', { step: '1 h' });
    for (const { phone } of [zeynep, mehmet]) await phone.rang.none('event', { during: 0 });
    await world.until('11:01');
    await rings('an hour before');
    await ayse.phone.rang.none('event', { during: 0 });
  });
});
