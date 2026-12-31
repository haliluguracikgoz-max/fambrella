import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';

// It is Monday, 1 March 2027, noon in Istanbul, where there is no summer time.
const kit = await createKit();
const ISTANBUL = 'Europe/Istanbul';

const local = (moment: string, timezone = ISTANBUL) =>
  new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(
    new Date(moment),
  );

/** `istanbul('03-02 15:30')` */
const istanbul = (text: string) => new Date(`2027-${text.replace(' ', 'T')}:00+03:00`).toISOString();

/** What the phone of somebody rings for: when, title and text. */
const rings = async (who: TestMember, timezone = ISTANBUL): Promise<string[]> =>
  (await who.phone.get('/config')).reminders.map(
    (one: Json) => `${local(one.at, timezone).slice(5)} ${one.title}: ${one.body}`,
  );

const month = async (who: TestMember, from = '2027-03-01', to = '2027-03-31'): Promise<Json[]> =>
  (await who.get('/events', { from, to })).items;
const days = async (who: TestMember, from?: string, to?: string) =>
  (await month(who, from, to)).map(
    ({ title, allDay, startsAt }) => `${allDay ? startsAt.slice(5) : local(startsAt).slice(5)} ${title}`,
  );
const texts = (who: TestMember) => kit.pushes(who).map(({ title, body }) => `${title} | ${body}`);
const fetches = (who: TestMember) => who.phone.received.filter((one) => one.type === 'config.changed').length;

const dentist = (more: object = {}) => ({
  title: 'Diş hekimi',
  kind: 'appointment',
  startsAt: istanbul('03-04 15:30'),
  endsAt: istanbul('03-04 16:30'),
  place: 'Bahariye',
  ...more,
});
/** Every Tuesday from five to six. */
const swimming = (more: object = {}) => ({
  title: 'Yüzme',
  kind: 'other',
  startsAt: istanbul('03-02 17:00'),
  endsAt: istanbul('03-02 18:00'),
  repeat: { every: 'week' },
  ...more,
});
/** The query that names one occurrence. */
const only = (scope: 'one' | 'following' | 'all', day: string) => `?scope=${scope}&occurrence=2027-${day}`;

describe('adding', () => {
  test('a title and a time are enough, and the whole family sees it', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const event = await ayse.post('/events', { title: 'Veli toplantısı', startsAt: istanbul('03-05 18:00') });
    expect(event).toEqual({
      id: event.id,
      title: 'Veli toplantısı',
      kind: 'other',
      allDay: false,
      startsAt: istanbul('03-05 18:00'),
      endsAt: null,
      timezone: ISTANBUL,
      place: null,
      notes: null,
      memberIds: [],
      remindMin: [],
      tellClose: false,
      repeat: { every: 'none', until: null },
      createdBy: ayse.id,
      occurrence: null,
    });
    expect(await month(can)).toEqual([{ ...event, occurrence: '2027-03-05' }]);
    expect(await can.get(`/events/${event.id}`)).toEqual(event);
    expect(kit.events(can, 'calendar.changed')).toHaveLength(1);
  });

  test('an appointment is told to those who take part and rings on their phones', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const event = await ayse.post('/events', dentist({ memberIds: [can.id] }));
    expect(event.remindMin).toEqual([1440, 60]);
    expect(texts(can)).toEqual(['Diş hekimi | 4 Mart Perşembe 15:30 · Bahariye · Ayşe ekledi']);
    expect(kit.pushes(can)[0]?.notify).toMatchObject({
      channel: 'calendar',
      link: `/calendar/${event.id}`,
      face: { name: 'Ayşe' },
    });
    expect([...texts(ayse), ...texts(mehmet)]).toEqual([]);

    expect(await rings(can)).toEqual([
      '03-03 15:30 Diş hekimi: Yarın 15:30 · Bahariye',
      '03-04 14:30 Diş hekimi: Bugün 15:30 · Bahariye',
    ]);
    expect(await rings(ayse)).toEqual([]);
    expect([fetches(can), fetches(ayse), fetches(mehmet)]).toEqual([1, 0, 0]);
  });

  test('when nobody is named, whoever made it is reminded', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await mehmet.post('/events', dentist({ remindMin: [30, 30, 120], place: null }));
    expect(await rings(mehmet)).toEqual([
      '03-04 13:30 Diş hekimi: Bugün 15:30',
      '03-04 15:00 Diş hekimi: Bugün 15:30',
    ]);
    expect(await rings(ayse)).toEqual([]);
    expect(texts(ayse)).toEqual([]);
  });

  test('the same request again changes nothing', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const id = randomUUID();
    const body = dentist({ id, memberIds: [can.id] });
    const first = await ayse.post('/events', body);
    expect(await ayse.post('/events', body)).toEqual(first);
    expect(await month(ayse)).toHaveLength(1);
    expect(kit.pushes(can)).toHaveLength(1);

    await ayse.delete(`/events/${id}`);
    await ayse.post('/events', body);
    expect(await month(ayse)).toEqual([]);
  });

  test('the same request twice at the same moment adds one, and moves it once', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const twice = (send: () => PromiseLike<Json>) => Promise.all([send(), send()]);
    const id = randomUUID();
    const body = swimming({ id, memberIds: [can.id] });
    const [first, second] = await twice(() => ayse.post('/events', body));
    expect(second).toEqual(first);
    expect(await days(ayse, '2027-03-01', '2027-03-10')).toEqual(['03-02 17:00 Yüzme', '03-09 17:00 Yüzme']);
    expect(kit.pushes(can)).toHaveLength(1);

    for (const [scope, day, hour] of [
      ['one', '03-09', 18],
      ['all', '03-02', 19],
      ['following', '03-16', 20],
    ] as const) {
      kit.clear();
      const change = { id: randomUUID(), startsAt: istanbul(`${day} ${hour}:00`) };
      const [now, again] = await twice(() => ayse.patch(`/events/${id}${only(scope, day)}`, change));
      expect(again.id).toBe(now.id);
      expect(kit.pushes(can)).toHaveLength(1);
    }
    expect(await days(ayse, '2027-03-01', '2027-03-23')).toEqual([
      '03-02 19:00 Yüzme',
      '03-09 19:00 Yüzme',
      '03-16 20:00 Yüzme',
      '03-23 20:00 Yüzme',
    ]);
  });

  test('what makes no sense is refused with a sentence', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const add = (more: object) => ayse.post('/events', dentist(more)).fails('invalid_request');
    expect((await add({ endsAt: istanbul('03-04 15:00') })).message).toBe('Bitiş, başlangıçtan önce olamaz.');
    expect((await add({ repeat: { every: 'week', until: '2027-03-03' } })).message).toBe(
      'Tekrar, ilk günden önce bitiyor.',
    );
    await add({ title: '   ' });
    await add({ allDay: true });
    await add({ startsAt: '2027-03-04' });
    await add({ timezone: 'Mars/Base' });
    await add({ startsAt: '0207-03-04T15:30:00Z', endsAt: null });
    await ayse.get('/events', { from: '2027-03-31', to: '2027-03-01' }).fails('invalid_request');
    await ayse.get('/events', { from: '1999-01-01', to: '2027-03-01' }).fails('invalid_request');
  });
});

describe('reading', () => {
  test('day by day, all-day events first, also what began before', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await ayse.post('/events', dentist());
    await ayse.post('/events', {
      title: 'Kapadokya',
      allDay: true,
      startsAt: '2027-02-27',
      endsAt: '2027-03-04',
    });
    await ayse.post('/events', { title: 'Ders', startsAt: istanbul('03-04 08:00') });
    await ayse.post('/events', { title: 'Elif', kind: 'birthday', allDay: true, startsAt: '2027-03-04' });
    await ayse.post('/events', swimming());
    expect(await days(ayse, '2027-03-02', '2027-03-09')).toEqual([
      '02-27 Kapadokya',
      '03-02 17:00 Yüzme',
      '03-04 Elif',
      '03-04 08:00 Ders',
      '03-04 15:30 Diş hekimi',
      '03-09 17:00 Yüzme',
    ]);
  });

  test('Bugün has the events of the day', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await ayse.post('/events', dentist({ startsAt: istanbul('03-01 19:00'), endsAt: null }));
    await ayse.post('/events', dentist());
    const { events: today } = await mehmet.get('/today');
    expect(today.map((event: Json) => event.startsAt)).toEqual([istanbul('03-01 19:00')]);
  });

  test('one that repeats can be asked for the next time', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { id } = await ayse.post(
      '/events',
      swimming({ startsAt: istanbul('02-02 17:00'), endsAt: istanbul('02-02 18:00') }),
    );
    expect((await ayse.get(`/events/${id}`)).startsAt).toBe(istanbul('02-02 17:00'));
    const next = await ayse.get(`/events/${id}`, { occurrence: 'next' });
    expect([next.startsAt, next.occurrence]).toEqual([istanbul('03-02 17:00'), '2027-03-02']);
    await ayse.get(`/events/${id}`, { occurrence: '2027-03-03' }).fails('not_found');
  });
});

describe('time zones', () => {
  test('an all-day event is on its day everywhere, and its reminders come in the morning of each', async () => {
    const { ayse, john } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', timezone: 'America/New_York' } },
    });
    await ayse.post('/events', {
      title: 'Kan tahlili',
      kind: 'appointment',
      allDay: true,
      startsAt: '2027-03-05',
      memberIds: [ayse.id, john.id],
    });
    expect(await days(john, '2027-03-05', '2027-03-05')).toEqual(['03-05 Kan tahlili']);
    expect(await days(john, '2027-03-04', '2027-03-04')).toEqual([]);
    expect(await rings(ayse)).toEqual(['03-04 09:00 Kan tahlili: Yarın', '03-05 09:00 Kan tahlili: Bugün']);
    expect(await rings(john, 'America/New_York')).toEqual([
      '03-04 09:00 Kan tahlili: Yarın',
      '03-05 09:00 Kan tahlili: Bugün',
    ]);
  });
});

describe('changing one that repeats', () => {
  test('only this one', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { id } = await ayse.post('/events', swimming({ memberIds: [can.id] }));
    kit.clear();
    const path = `/events/${id}${only('one', '03-09')}`;
    const changed = await ayse.patch(path, { startsAt: istanbul('03-10 16:00'), place: 'Kadıköy' });
    expect(changed).toMatchObject({
      startsAt: istanbul('03-10 16:00'),
      endsAt: istanbul('03-10 17:00'),
      place: 'Kadıköy',
      occurrence: '2027-03-09',
    });
    expect(await days(ayse, '2027-03-01', '2027-03-20')).toEqual([
      '03-02 17:00 Yüzme',
      '03-10 16:00 Yüzme',
      '03-16 17:00 Yüzme',
    ]);
    expect(texts(can)).toEqual(['Yüzme: yeni zaman | 10 Mart Çarşamba 16:00 · Kadıköy · Ayşe değiştirdi']);
    expect(kit.pushes(can)[0]?.notify?.link).toBe(`/calendar/${id}_2027-03-09`);

    // Back to how all the others are: nothing special is left.
    await ayse.patch(path, { startsAt: istanbul('03-09 17:00'), place: null });
    expect(await days(ayse, '2027-03-09', '2027-03-09')).toEqual(['03-09 17:00 Yüzme']);
    await ayse.patch(path, { repeat: { every: 'day' } }).fails('invalid_request');
    await ayse.patch(`/events/${id}?scope=one`, { title: 'Dalış' }).fails('invalid_request');
    await ayse.patch(`/events/${id}${only('one', '03-10')}`, { title: 'Dalış' }).fails('not_found');
  });

  test('this and the following: what was before stays, and sending it twice cuts only once', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { id } = await ayse.post('/events', swimming({ memberIds: [can.id] }));
    await ayse.patch(`/events/${id}${only('one', '03-23')}`, { notes: 'Bone unutma' });
    kit.clear();
    const change = { id: randomUUID(), startsAt: istanbul('03-16 18:30'), endsAt: istanbul('03-16 19:30') };
    const path = `/events/${id}${only('following', '03-16')}`;
    const made = await ayse.patch(path, change);
    expect(made).toMatchObject({ id: change.id, occurrence: '2027-03-16', createdBy: ayse.id });
    expect(await ayse.patch(path, change)).toMatchObject({ id: change.id });
    expect(await days(ayse)).toEqual([
      '03-02 17:00 Yüzme',
      '03-09 17:00 Yüzme',
      '03-16 18:30 Yüzme',
      '03-23 18:30 Yüzme',
      '03-30 18:30 Yüzme',
    ]);
    const notes = (await month(ayse)).map((event) => event.notes);
    expect(notes).toEqual([null, null, null, 'Bone unutma', null]);
    expect((await ayse.get(`/events/${id}`)).repeat).toEqual({ every: 'week', until: '2027-03-15' });
    expect(texts(can)).toEqual(['Yüzme: yeni zaman | 16 Mart Salı 18:30 · her hafta · Ayşe değiştirdi']);
  });

  test('this and the following, from the first one on, is the whole event', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { id } = await ayse.post('/events', swimming());
    await ayse.delete(`/events/${id}${only('one', '03-02')}`);
    const changed = await ayse.patch(`/events/${id}${only('following', '03-09')}`, { title: 'Dalış' });
    expect(changed.id).toBe(id);
    expect(await days(ayse, '2027-03-01', '2027-03-16')).toEqual(['03-09 17:00 Dalış', '03-16 17:00 Dalış']);
  });

  test('all: the times are those of the one that was looked at, and what was special stays', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { id } = await ayse.post('/events', swimming());
    await ayse.delete(`/events/${id}${only('one', '03-09')}`);
    await ayse.patch(`/events/${id}${only('one', '03-23')}`, { title: 'Yüzme yarışı' });
    // From Tuesday to Wednesday, seen from the third one.
    const changed = await ayse.patch(`/events/${id}${only('all', '03-16')}`, {
      startsAt: istanbul('03-17 17:30'),
      endsAt: istanbul('03-17 18:30'),
      place: 'Kapalı havuz',
    });
    expect(changed).toMatchObject({ id, occurrence: '2027-03-17' });
    expect(await days(ayse)).toEqual([
      '03-03 17:30 Yüzme',
      '03-17 17:30 Yüzme',
      '03-24 17:30 Yüzme yarışı',
      '03-31 17:30 Yüzme',
    ]);
    expect(new Set((await month(ayse)).map((event) => event.place))).toEqual(new Set(['Kapalı havuz']));

    await ayse.patch(`/events/${id}`, { title: 'Spor' });
    expect((await days(ayse)).map((line) => line.slice(12))).toEqual(['Spor', 'Spor', 'Spor', 'Spor']);
  });

  test('all, sent twice because the answer got lost, moves it once', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { id } = await ayse.post('/events', swimming());
    const path = `/events/${id}${only('all', '03-09')}`;
    const body = { id: randomUUID(), startsAt: istanbul('03-16 17:00') };
    await ayse.patch(path, body);
    await ayse.patch(path, body);
    expect((await ayse.get(`/events/${id}`)).startsAt).toBe(istanbul('03-09 17:00'));
  });

  test('a new rhythm, an end, and no repetition any more', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { id } = await ayse.post('/events', swimming());
    const path = `/events/${id}${only('all', '03-09')}`;
    await ayse.patch(path, { repeat: { every: 'day', until: '2027-03-01' } }).fails('invalid_request');
    await ayse.patch(path, { repeat: { every: 'day', until: '2027-03-11' } });
    expect((await days(ayse)).map((line) => line.slice(3, 5)).join(' ')).toBe(
      '02 03 04 05 06 07 08 09 10 11',
    );
    // It may even end before the day that was looked at. Then there is only the event as a whole to show.
    const shorter = await ayse.patch(path, { repeat: { every: 'day', until: '2027-03-04' } });
    expect(shorter.occurrence).toBeNull();
    const last = `/events/${id}${only('all', '03-03')}`;
    await ayse.patch(last, { repeat: { every: 'none' } });
    expect(await days(ayse)).toEqual(['03-03 17:00 Yüzme']);
  });

  test('deleting one, the rest, and all', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { id } = await ayse.post('/events', swimming({ memberIds: [can.id] }));
    kit.clear();
    for (let twice = 0; twice < 2; twice += 1) {
      await ayse.delete(`/events/${id}${only('one', '03-09')}`);
      await ayse.delete(`/events/${id}${only('following', '03-23')}`);
    }
    expect(await days(ayse)).toEqual(['03-02 17:00 Yüzme', '03-16 17:00 Yüzme']);
    expect(texts(can)).toEqual([
      'Yüzme: takvimden silindi | 9 Mart Salı 17:00 · Ayşe sildi',
      'Yüzme: takvimden silindi | 23 Mart Salı 17:00 · her hafta · Ayşe sildi',
    ]);
    expect(kit.pushes(can)[0]?.notify?.link).toBe('/calendar/2027-03-09');
    await ayse.get(`/events/${id}`, { occurrence: '2027-03-09' }).fails('not_found');

    // With the last occurrence the event is gone too.
    await ayse.delete(`/events/${id}${only('one', '03-02')}`);
    await ayse.delete(`/events/${id}${only('one', '03-16')}`);
    await ayse.get(`/events/${id}`).fails('not_found');
    await ayse.delete(`/events/${id}`);
    await ayse.delete(`/events/${randomUUID()}`).fails('not_found');
  });
});

describe('reminders follow every change', () => {
  test('a new time rings at the new time, a cancelled one not at all', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { id } = await ayse.post('/events', dentist({ memberIds: [can.id], remindMin: [60] }));
    kit.clear();
    await ayse.patch(`/events/${id}`, { startsAt: istanbul('03-05 10:00') });
    expect(await rings(can)).toEqual(['03-05 09:00 Diş hekimi: Bugün 10:00 · Bahariye']);
    expect(fetches(can)).toBe(1);
    // A note changes nothing about when and what rings, so no phone is woken for it.
    await ayse.patch(`/events/${id}`, { notes: 'Röntgeni getir' });
    expect(fetches(can)).toBe(1);
    await ayse.delete(`/events/${id}`);
    expect(await rings(can)).toEqual([]);
    expect(fetches(can)).toBe(2);
  });

  test('somebody else takes over: the one learns it, the other is told that it is off their list', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult' },
    });
    const pickUp = { title: 'Okuldan alma', startsAt: istanbul('03-02 15:00'), remindMin: [30] };
    const { id } = await ayse.post('/events', { ...pickUp, memberIds: [mehmet.id] });
    kit.clear();
    await ayse.patch(`/events/${id}`, { memberIds: [zeynep.id] });
    expect(texts(mehmet)).toEqual(['Okuldan alma | Artık sende değil · Ayşe değiştirdi']);
    expect(texts(zeynep)).toEqual(['Okuldan alma | Yarın 15:00 · Ayşe ekledi']);
    expect(await rings(mehmet)).toEqual([]);
    expect(await rings(zeynep)).toEqual(['03-02 14:30 Okuldan alma: Bugün 15:00']);
  });
});

describe('appointments of the elders', () => {
  test('reach their close contacts, when that was chosen', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder' },
    });
    const eyes = {
      title: 'Göz doktoru',
      kind: 'appointment',
      startsAt: istanbul('03-03 11:00'),
      memberIds: [nermin.id],
      remindMin: [60],
    };
    const { id } = await nermin.post('/events', eyes);
    expect(await rings(ayse)).toEqual([]);
    await nermin.patch(`/events/${id}`, { tellClose: true });
    // Nobody was chosen, so it is the owner.
    expect(await rings(ayse)).toEqual(['03-03 10:00 Nermin: Göz doktoru: Bugün 11:00']);
    expect(await rings(nermin)).toEqual(['03-03 10:00 Göz doktoru: Bugün 11:00']);
    expect(await rings(mehmet)).toEqual([]);
    await nermin.patch(`/events/${id}`, { kind: 'other' });
    expect(await rings(ayse)).toEqual([]);
  });

  test('those of others do not', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await mehmet.post('/events', dentist({ memberIds: [mehmet.id], tellClose: true }));
    expect(await rings(ayse)).toEqual([]);
  });
});

test('a birthday is for everybody else to remember, every year', async () => {
  const { ayse, mehmet, can } = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
  });
  await ayse.post('/events', {
    title: 'Mehmet 40 yaşında',
    kind: 'birthday',
    allDay: true,
    startsAt: '1987-03-03',
    memberIds: [mehmet.id],
    remindMin: [1440, 0],
    repeat: { every: 'year' },
  });
  expect(await days(ayse)).toEqual(['03-03 Mehmet 40 yaşında']);
  for (const other of [ayse, can]) {
    expect(await rings(other)).toEqual([
      '03-02 09:00 Mehmet 40 yaşında: Yarın',
      '03-03 09:00 Mehmet 40 yaşında: Bugün',
    ]);
  }
  expect(await rings(mehmet)).toEqual([]);
  expect(texts(mehmet)).toEqual([]);
});

describe('who may change it', () => {
  test('whoever made it, whoever takes part, admins and caregivers, and nobody else', async () => {
    const { ayse, mehmet, zeynep, nermin, elif } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', nermin: 'elder', elif: 'caregiver' },
    });
    const { id } = await mehmet.post('/events', swimming({ memberIds: [nermin.id] }));
    const path = `/events/${id}`;
    const refused = await zeynep.patch(path, { title: 'Benim' }).fails('forbidden');
    expect(refused.message).toBe(
      'Bunu yalnızca ekleyen, katılanlar, yöneticiler ve bakıcılar değiştirebilir.',
    );
    await zeynep.delete(path).fails('forbidden');
    await zeynep.patch(path + only('one', '03-09'), { title: 'Benim' }).fails('forbidden');
    for (const [i, allowed] of [mehmet, nermin, ayse, elif].entries()) {
      expect((await allowed.patch(path, { title: `Yüzme ${i}` })).title).toBe(`Yüzme ${i}`);
    }
    // Whoever takes part in one of them may change this one, not the others.
    await ayse.patch(path + only('one', '03-09'), { memberIds: [zeynep.id] });
    await zeynep.patch(path + only('one', '03-09'), { place: 'Moda' });
    await zeynep.patch(path + only('one', '03-16'), { place: 'Moda' }).fails('forbidden');
  });

  test('whoever we have suspended writes nothing and asks nobody to come, but moves and cancels their own', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    const { id } = await mehmet.post('/events', dentist({ memberIds: [mehmet.id] }));
    await kit.ctx.accounts.suspend(mehmet.userId);

    const refused = await mehmet.post('/events', dentist({ title: 'Yine ben' })).fails('forbidden');
    expect(refused.message).toContain('hesabını kısıtladık');
    for (const words of [{ title: 'Yine ben' }, { place: 'Yine ben' }, { notes: 'Yine ben' }]) {
      await mehmet.patch(`/events/${id}`, words).fails('forbidden');
    }
    await mehmet.patch(`/events/${id}`, { memberIds: [mehmet.id, can.id] }).fails('forbidden');

    // The app sends the whole form: what is as it was is not a word.
    const startsAt = istanbul('03-04 17:00');
    const moved = await mehmet.patch(
      `/events/${id}`,
      dentist({ startsAt, endsAt: null, memberIds: [mehmet.id] }),
    );
    expect(moved).toMatchObject({ title: 'Diş hekimi', startsAt });
    await mehmet.delete(`/events/${id}`);
    expect(await month(ayse)).toEqual([]);
  });

  test('another family finds nothing', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ members: { kemal: 'owner' } });
    const { id } = await ayse.post('/events', dentist());
    await kemal.get(`/events/${id}`).fails('not_found');
    await kemal.patch(`/events/${id}`, { title: 'Bizim' }).fails('not_found');
    await kemal.delete(`/events/${id}`).fails('not_found');
    await kemal.post('/events', dentist({ id })).fails('not_found');
    await kemal.post('/events', dentist({ memberIds: [ayse.id] })).fails('not_found');
    expect(await month(kemal)).toEqual([]);
    await kemal.user
      .get(`/families/${ayse.familyId}/events`, { from: '2027-03-01', to: '2027-03-31' })
      .fails('not_found');
    expect(await month(ayse)).toHaveLength(1);
  });
});

describe('the feed', () => {
  const feed = async (who: TestMember) =>
    kit.events(who, 'feed.added').map(({ data }) => {
      const { type, data: entry } = data.entry;
      return `${type} ${entry.title} ${entry.allDay ? entry.startsAt : local(entry.startsAt)}`;
    });

  test('a correction right after adding is part of the adding, a later one is news once a day', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { id } = await ayse.post('/events', dentist());
    await ayse.patch(`/events/${id}`, { startsAt: istanbul('03-04 16:00') });
    expect(await feed(mehmet)).toEqual([
      'event.added Diş hekimi 2027-03-04 15:30',
      'event.added Diş hekimi 2027-03-04 16:00',
    ]);
    const ids = new Set(kit.events(mehmet, 'feed.added').map(({ data }) => data.entry.id));
    expect(ids.size).toBe(1);

    await kit.clock.advance('1h');
    kit.clear();
    await ayse.patch(`/events/${id}`, { notes: 'Röntgen' });
    await ayse.patch(`/events/${id}`, { place: 'Moda' });
    await ayse.delete(`/events/${id}`);
    expect(await feed(mehmet)).toEqual([
      'event.changed Diş hekimi 2027-03-04 16:00',
      'event.removed Diş hekimi 2027-03-04 16:00',
    ]);
  });
});

test('nobody is told about something that is over', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  const past = { startsAt: istanbul('02-20 10:00'), endsAt: istanbul('02-20 11:00'), memberIds: [can.id] };
  const { id } = await ayse.post('/events', dentist(past));
  await ayse.patch(`/events/${id}`, { startsAt: istanbul('02-21 10:00') });
  await ayse.delete(`/events/${id}`);
  expect(texts(can)).toEqual([]);
});

describe('during a silent SOS', () => {
  /** This person needs help, and only these may know. */
  const callsQuietly = async (who: TestMember, only: TestMember[]) => {
    await kit.ctx.emergencies.choose(await who.me(), { to: only.map(({ id }) => id), contacts: 'all' });
    const { userId, phone } = who;
    const more = { deviceId: phone.deviceId, kind: 'silent' as const, at: kit.clock.now(), point: null };
    await kit.ctx.emergencies.start({ sosId: randomUUID(), userId, ...more });
    await kit.settle();
    kit.clear();
  };
  const feed = async (who: TestMember) => (await who.get('/feed')).items.map(({ type }: Json) => type);

  // The calendar itself shows it to everybody. A message or a line that did not come would tell them of the silent SOS.
  test('whoever is left out hears of what the person does, and is reminded, as always', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder' },
    });
    await nermin.post('/events', dentist({ memberIds: [nermin.id], tellClose: true }));
    const before = await rings(ayse);
    expect(before).toHaveLength(2);

    await callsQuietly(nermin, [mehmet]);
    await nermin.post('/events', { ...swimming(), memberIds: [ayse.id, mehmet.id] });
    for (const one of [mehmet, ayse]) {
      expect(texts(one)).toHaveLength(1);
      expect(await feed(one)).toEqual(['event.added', 'event.added']);
    }
    expect(await rings(ayse)).toEqual(before);
  });
});

describe('when somebody leaves', () => {
  test('their own appointments go, and from the others they are gone', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    await mehmet.post('/events', dentist({ memberIds: [mehmet.id] }));
    const { id } = await mehmet.post('/events', swimming({ memberIds: [mehmet.id, can.id] }));
    await kit.ctx.accounts.leave(await mehmet.me(), { removed: false });
    await kit.settle();

    expect(await days(ayse, '2027-03-01', '2027-03-07')).toEqual(['03-02 17:00 Yüzme']);
    expect(await ayse.get(`/events/${id}`)).toMatchObject({ memberIds: [can.id], createdBy: null });
    // A request that waited on a phone without internet may still name him.
    const late = await ayse.post('/events', dentist({ memberIds: [mehmet.id, can.id] }));
    expect(late.memberIds).toEqual([can.id]);
  });

  test('a person can take their events with them and leaves none of their own behind', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await ayse.post('/events', dentist({ memberIds: [mehmet.id] }));
    await ayse.post('/events', swimming({ memberIds: [ayse.id, mehmet.id] }));
    const file = await kit.ctx.privacy.export(mehmet.userId);
    expect((file.events as Json[]).map((event) => event.title)).toEqual(['Yüzme', 'Diş hekimi']);
    await kit.ctx.privacy.delete(mehmet.userId);
    expect(await days(ayse, '2027-03-01', '2027-03-07')).toEqual(['03-02 17:00 Yüzme']);
  });
});
