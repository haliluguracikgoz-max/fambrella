import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { weekday } from '../../core/time.ts';
import type { Json, TestMember } from '../../testing/kit.ts';
import { createStories, states } from './story.ts';

const { kit, day, at, home, add, doses, answer, ringing } = await createStories();

describe('the phone', () => {
  test('rings by itself for seven days, also without internet, and takes the answer', async () => {
    const { nermin } = await home();
    kit.clear();
    await add(nermin, nermin, { note: 'tok karnına' });
    expect(nermin.phone.received).toMatchObject([{ type: 'config.changed' }]);

    const { reminders, summary } = await nermin.phone.get('/config');
    expect(reminders).toHaveLength(7);
    const [reminder] = reminders;
    expect(reminder).toMatchObject({
      kind: 'dose',
      at: at('13:00').toISOString(),
      title: 'Tansiyon ilacı',
      body: '1 tablet, tok karnına',
      channel: 'meds',
      sound: 'soft',
      repeatEveryMin: 10,
      repeatUntil: at('13:30').toISOString(),
      expiresAt: at('01:00', 1).toISOString(),
    });
    expect(reminder.actions.map((action: Json) => [action.kind, action.label])).toEqual([
      ['server', 'Aldım'],
      ['snooze', '10 dk ertele'],
      ['server', 'Atla'],
    ]);
    // Pressed on the widget or the watch, it ends this reminder.
    expect(summary.nextDose).toMatchObject({ title: 'Tansiyon ilacı', at: reminder.at, tag: reminder.tag });

    await kit.clock.to(at('13:04'));
    kit.clear();
    await nermin.phone.post('/actions', { token: reminder.actions[0].token, at: at('13:04') });
    expect(await doses(nermin)).toMatchObject([{ state: 'taken', by: nermin.id }]);

    // Every phone of hers stops reminding, and shows the next one.
    expect(nermin.phone.received).toMatchObject([{ type: 'config.changed' }]);
    const later = await nermin.phone.get('/config');
    expect(later.reminders[0].at).toBe(at('13:00', 1).toISOString());
    expect(later.summary.nextDose).toMatchObject({ at: at('13:00', 1).toISOString() });
  });

  test('says which medicines are due at the same time, and one press answers all of them', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { name: 'Antibiyotik', dose: '1 kapsül', note: 'tok karnına' });
    await add(nermin, nermin, { name: 'Magnezyum' });
    const { reminder, taken } = await ringing(nermin, '13:00');
    expect(reminder.title).toBe('Antibiyotik ve Magnezyum');
    expect(reminder.body).toBe('Antibiyotik: 1 kapsül, tok karnına\nMagnezyum: 1 tablet');

    await add(nermin, nermin, { name: 'Vitamin D', times: ['14:00'] });
    await add(nermin, nermin, { name: 'Tansiyon ilacı' });
    expect((await ringing(nermin, '13:00')).reminder.title).toBe('Antibiyotik, Magnezyum ve Tansiyon ilacı');
    await add(nermin, nermin, { name: 'Kolesterol ilacı' });
    expect((await ringing(nermin, '13:00')).reminder.title).toBe(
      'Antibiyotik, Kolesterol ilacı ve 2 ilaç daha',
    );

    // The button of a phone that has not heard of the new ones yet.
    await kit.clock.to(at('13:01'));
    await nermin.phone.post('/actions', { token: taken, at: at('13:01') });
    expect((await doses(nermin)).map((dose) => `${dose.name} ${dose.state}`)).toEqual([
      'Antibiyotik taken',
      'Kolesterol ilacı due',
      'Magnezyum taken',
      'Tansiyon ilacı due',
      'Vitamin D upcoming',
    ]);
    // What is left of that time goes on ringing in its place.
    const rest = await ringing(nermin, '13:00');
    expect(rest.reminder).toMatchObject({ id: reminder.id, title: 'Kolesterol ilacı ve Tansiyon ilacı' });
  });

  test('stops asking when the next dose of the same medicine is due', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '17:00'] });
    expect((await ringing(nermin, '13:00')).reminder.expiresAt).toBe(at('17:00').toISOString());

    await kit.clock.to(at('16:59'));
    expect((await ringing(nermin, '13:00')).reminder.at).toBe(at('13:00').toISOString());
    await kit.clock.to(at('17:00'));
    await expect(ringing(nermin, '13:00')).rejects.toThrow('Nothing rings');
  });

  test('always knows the next seven days, however long nobody opens the app', async () => {
    const { nermin } = await home();
    const inTenDays = day(10);
    await add(nermin, nermin, { days: { kind: 'weekdays', list: [weekday(inTenDays)] } });
    const before = await nermin.phone.get('/config');
    expect(before.reminders.map((one: Json) => one.at)).toEqual([at('13:00', 3).toISOString()]);

    // It hears nothing in the meantime and asks once a day.
    await nermin.phone.offline();
    await kit.clock.to(at('12:00', 9));
    const beat = await nermin.phone.beat();
    expect(beat.configVersion).toBeGreaterThan(before.version);
    const { reminders } = await nermin.phone.get('/config');
    expect(reminders.map((one: Json) => one.at)).toEqual([at('13:00', 10).toISOString()]);
  });

  test('and the tablet both ask, but one answer is enough for both', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { name: 'Antibiyotik' });
    await add(nermin, nermin);
    const tablet = await kit.user('Nermin', { email: nermin.email, kind: 'tablet' });
    const asks = async (phone: typeof nermin.phone) => {
      const { reminders } = await phone.get('/config');
      return reminders
        .filter((one: Json) => one.at === at('13:00').toISOString())
        .map((one: Json) => one.title);
    };
    await kit.clock.to(at('13:01'));
    expect(await asks(nermin.phone)).toEqual(['Antibiyotik ve Tansiyon ilacı']);
    expect(await asks(tablet.phone)).toEqual(await asks(nermin.phone));

    // One of the two in the app: both ask for the other one alone.
    const [first] = await doses(nermin);
    kit.clear();
    await answer(nermin, first, 'taken');
    for (const phone of [nermin.phone, tablet.phone]) {
      expect(phone.received).toMatchObject([{ type: 'config.changed' }]);
      expect(await asks(phone)).toEqual(['Tansiyon ilacı']);
    }

    // The other one on the tablet: neither asks again.
    const { reminders } = await tablet.phone.get('/config');
    await tablet.phone.post('/actions', { token: reminders[0].actions[0].token, at: at('13:01') });
    for (const phone of [nermin.phone, tablet.phone]) expect(await asks(phone)).toEqual([]);
    await tablet.phone.offline();
  });

  test('does not swallow the evening when somebody taps the widget twice', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '21:00'] });
    await kit.clock.to(at('13:02'));
    const { nextDose: first } = (await nermin.phone.get('/config')).summary;
    await nermin.phone.post('/actions', { token: first.takenToken, at: at('13:02') });
    const { nextDose: second } = (await nermin.phone.get('/config')).summary;
    expect(second.at).toBe(at('21:00').toISOString());

    expect(await nermin.phone.post('/actions', { token: second.takenToken, at: at('13:02') })).toEqual({
      ok: true,
      counted: false,
      reason: 'tooEarly',
      dueAt: at('21:00').toISOString(),
      message: 'Bu dozun saati 21:00, o yüzden işaretlemedik. Zamanı gelince hatırlatacağız.',
    });
    expect(states(await doses(nermin))).toEqual(['13:00 taken', '21:00 upcoming']);
  });

  test('takes "Atla" as an answer too', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await kit.clock.to(at('13:01'));
    const { skip } = await ringing(nermin, '13:00');
    await nermin.phone.post('/actions', { token: skip, at: at('13:01') });
    await kit.clock.to(at('14:00'));
    expect(states(await doses(nermin))).toEqual(['13:00 skipped']);
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

/** Whoever hears nothing presses again, or takes another tablet. */
describe('every press says whether it has counted', () => {
  const press = (person: TestMember, token: string, when: Date): Promise<Json> =>
    Promise.resolve(person.phone.post('/actions', { token, at: when }));
  const boxOf = async (person: TestMember) => (await person.get('/meds')).items[0].stock.left;

  test('phone and watch within the same second: one of the two, and the other hears that it is taken', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { stock: { left: 30, perDose: 1 } });
    await kit.clock.to(at('13:03'));
    const { taken: onPhone } = await ringing(nermin, '13:00');
    const { takenToken: onWatch } = (await nermin.phone.get('/config')).summary.nextDose;
    const [first, second] = [300, 800].map((ms) => new Date(at('13:02').getTime() + ms));
    const answers = await Promise.all([press(nermin, onPhone, first!), press(nermin, onWatch, second!)]);
    const already = {
      ok: true,
      counted: false,
      reason: 'alreadyTaken',
      by: nermin.id,
      message: 'Bu dozu zaten alındı olarak işaretledin, saat 13:02.',
    };
    expect(answers).toContainEqual({ ok: true, counted: true });
    expect(answers).toContainEqual({ ...already, at: expect.any(String) });
    expect(await doses(nermin)).toMatchObject([{ state: 'taken', at: first!.toISOString() }]);
    expect(await boxOf(nermin)).toBe(29);

    // The phone did not hear the answer and sends both once more. Nothing has become another tablet by that.
    expect(await Promise.all([press(nermin, onPhone, first!), press(nermin, onWatch, second!)])).toEqual(
      answers,
    );
    expect(await boxOf(nermin)).toBe(29);
  });

  test('somebody else has marked it while the phone was offline, also when her own press is the earlier one', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin, { stock: { left: 30, perDose: 1 } });
    const { taken } = await ringing(nermin, '13:00');
    await nermin.phone.offline();
    await kit.clock.to(at('13:10'));
    const [dose] = await doses(nermin);
    await answer(ayse, dose, 'taken');
    await kit.clock.to(at('16:00'));
    await nermin.phone.online();
    expect(await press(nermin, taken, at('13:05'))).toEqual({
      ok: true,
      counted: false,
      reason: 'alreadyTaken',
      at: at('13:10').toISOString(),
      by: ayse.id,
      message: 'Ayşe bu dozu zaten alındı olarak işaretledi, saat 13:10.',
    });
    // Her own time is the true one.
    expect(await doses(nermin)).toMatchObject([{ state: 'taken', at: at('13:05').toISOString() }]);
    expect(await boxOf(nermin)).toBe(29);
  });

  test('skipped since: "taken" from before does not count, and says so', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    const { taken, skip } = await ringing(nermin, '13:00');
    await kit.clock.to(at('13:20'));
    const [dose] = await doses(nermin);
    await answer(ayse, dose, 'skipped');
    expect(await press(nermin, taken, at('13:05'))).toMatchObject({
      counted: false,
      reason: 'alreadySkipped',
      by: ayse.id,
      message: 'Bu doz sonradan atlandı olarak işaretlendi, saat 13:20.',
    });
    // Both say the same.
    expect(await press(nermin, skip, at('13:21'))).toEqual({ ok: true, counted: true });
  });

  test('two medicines behind one button count when one of them does, and the other one is named', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    await add(nermin, nermin, { name: 'Antibiyotik', dose: '1 kapsül' });
    const { taken } = await ringing(nermin, '13:00');
    await nermin.phone.offline();
    await kit.clock.to(at('13:05'));
    const pill = (await doses(nermin)).find(({ name }) => name === 'Tansiyon ilacı');
    await answer(ayse, pill, 'taken');
    await nermin.phone.online();
    expect(await press(nermin, taken, at('13:04'))).toEqual({
      ok: true,
      counted: true,
      message: 'Tansiyon ilacı: Ayşe bu dozu zaten alındı olarak işaretledi, saat 13:05.',
    });
    expect(states(await doses(nermin))).toEqual(['13:00 taken', '13:00 taken']);
    expect(await press(nermin, taken, at('13:06'))).toMatchObject({ counted: false, reason: 'alreadyTaken' });
  });

  test('one of the two has another time by now: the other one counts all the same', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    const moved = await add(nermin, nermin, { name: 'Antibiyotik', dose: '1 kapsül' });
    const { taken } = await ringing(nermin, '13:00');
    await nermin.phone.offline();
    await ayse.patch(`/meds/${moved.id}`, { times: ['21:00'] });
    await kit.clock.to(at('13:05'));
    await nermin.phone.online();
    expect(await press(nermin, taken, at('13:04'))).toEqual({
      ok: true,
      counted: true,
      message: 'Antibiyotik: Bu dozun saati 21:00, o yüzden işaretlemedik. Zamanı gelince hatırlatacağız.',
    });
    expect(states(await doses(nermin))).toEqual(['13:00 taken', '21:00 upcoming']);
  });
});

describe('a phone without internet', () => {
  test('is mentioned, and its answer counts with its own time', async () => {
    const { ayse, nermin } = await home();
    await add(nermin, nermin);
    const { taken } = await ringing(nermin, '13:00');
    await nermin.phone.offline();

    await kit.clock.to(at('13:31'));
    expect(kit.pushes(ayse)).toMatchObject([
      { body: 'Tansiyon ilacı, saat 13:00. Telefonuna ulaşılamıyordu, almış olabilir.' },
    ]);
    kit.clear();

    // Pressed at five past one, heard of on the next day.
    await kit.clock.to(at('09:00', 1));
    await nermin.phone.online();
    await nermin.phone.post('/actions', { token: taken, at: at('13:05') });
    await kit.clock.advance('5m');
    expect(await doses(nermin)).toMatchObject([{ state: 'taken', at: at('13:05').toISOString() }]);
    expect(kit.pushes(ayse, 'dose.taken')).toMatchObject([
      {
        title: 'Nermin ilacını zamanında almış',
        body: 'Tansiyon ilacı, saat 13:05. Telefonu çevrimdışıydı, haber şimdi geldi.',
      },
    ]);
    // It never was missed.
    expect((await ayse.get('/feed')).items).toEqual([]);
  });

  test('can still answer after some days', async () => {
    const { nermin } = await home();
    await add(nermin, nermin);
    const { taken } = await ringing(nermin, '13:00');
    await nermin.phone.offline();
    await kit.clock.advance('6d');
    await nermin.phone.post('/actions', { token: taken, at: at('13:50') });
    expect(await doses(nermin)).toMatchObject([{ state: 'late', at: at('13:50').toISOString() }]);
  });

  test('holds a button that still fits after the plan has changed', async () => {
    const { ayse, nermin } = await home();
    const med = await add(nermin, nermin);
    const { taken } = await ringing(nermin, '13:00');
    await ayse.patch(`/meds/${med.id}`, { times: ['13:30'] });
    await kit.clock.to(at('13:35'));
    await nermin.phone.post('/actions', { token: taken, at: at('13:01') });
    expect(await doses(nermin)).toMatchObject([
      { time: '13:30', state: 'taken', at: at('13:01').toISOString() },
    ]);
  });

  test('holds a button for something that is gone, and is told so', async () => {
    const { nermin } = await home();
    const payload = { doseIds: [randomUUID()], state: 'taken' as const };
    const token = kit.ctx.actions.token(nermin.id, 'meds.answer', payload, '1d');
    expect(await nermin.phone.post('/actions', { token, at: kit.clock.now() })).toEqual({
      ok: true,
      counted: false,
      reason: 'gone',
      message: 'Bu doz artık planda yok.',
    });
  });

  test('and with a wrong clock does not make a dose early, late or impossible', async () => {
    const { nermin } = await home();
    await add(nermin, nermin, { times: ['13:00', '14:00'] });
    await kit.clock.to(at('14:05'));
    const [first, second] = await doses(nermin);
    expect(await answer(nermin, first, 'taken', at('09:00', -400))).toMatchObject({
      state: 'late',
      at: at('14:05').toISOString(),
    });
    expect(await answer(nermin, second, 'taken', at('09:00', 400))).toMatchObject({
      state: 'taken',
      at: at('14:05').toISOString(),
    });
  });
});
