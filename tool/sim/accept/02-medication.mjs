import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { addDays, iso, timeOf, weekday } from '../lib/time.mjs';
import { clock, prescribe, runsOut, soon, wordsOf } from './stage.mjs';

/** Nermin has agreed that we store her medicines, and Ayşe hears first when something is wrong with her. */
async function withNermin({ household }, others = {}) {
  const people = await household({ ayse: 'owner', nermin: 'elder', ...others });
  await people.nermin.app.consent('health');
  return people;
}

const answer = (person, dose, state, at) => person.post(`/doses/${dose.id}`, { state, at: iso(at) });
const dosesOf = (person, from, to = from) => person.list(`/doses?memberId=${person.id}&from=${from}&to=${to}`);

export default feature(2, 'Medication', ({ proves, onPhone }) => {
  proves('A medicine has a name, dose text, times of day, days (daily, chosen weekdays, or every N days), start and optional end, note, and how many units are left and used per dose.', async ({ household, world }) => {
    const { ayse } = await household({ ayse: 'owner' });
    await ayse.app.consent('health');
    await world.until('07:00');
    const today = world.today();
    const daily = await prescribe(ayse, ayse, {
      name: 'Antibiyotik', dose: '1 kapsül', times: ['08:00', '20:00'], startDate: today, endDate: addDays(today, 2), note: 'Tok karnına',
      stock: { left: 28, perDose: 1 },
    });
    const weekdays = await prescribe(ayse, ayse, { name: 'D vitamini', days: { kind: 'weekdays', list: [1, 3, 5] } });
    const third = await prescribe(ayse, ayse, { name: 'Demir', days: { kind: 'every', n: 3, from: today } });

    const kept = (await ayse.list(`/meds?memberId=${ayse.id}`)).find(({ id }) => id === daily.id);
    assert.deepEqual(
      [kept.name, kept.dose, kept.times, kept.startDate, kept.endDate, kept.note, kept.stock.left, kept.stock.perDose],
      ['Antibiyotik', '1 kapsül', ['08:00', '20:00'], today, addDays(today, 2), 'Tok karnına', 28, 1],
    );
    const doses = await dosesOf(ayse, today, addDays(today, 6));
    const daysOf = ({ id }) => doses.filter(({ medId }) => medId === id).map(({ day, time }) => `${day} ${time}`).sort();
    assert.deepEqual(daysOf(daily), [0, 1, 2].flatMap((n) => [`${addDays(today, n)} 08:00`, `${addDays(today, n)} 20:00`]));
    assert.deepEqual(daysOf(weekdays).map((text) => weekday(text.slice(0, 10))).sort(), [1, 3, 5]);
    assert.deepEqual(daysOf(third), [0, 3, 6].map((n) => `${addDays(today, n)} 09:00`));
  });

  proves('The phone reminds on time even without internet, with **Aldım / Ertele (10 dk) / Atla** in the notification.', async ({ household, world }) => {
    const { ayse } = await household({ ayse: 'owner' });
    await ayse.app.consent('health');
    await world.until('08:30');
    await prescribe(ayse, ayse);
    await ayse.phone.configured(({ reminders }) => reminders.some(({ kind }) => kind === 'dose'), { what: 'the reminder' });
    ayse.network.lose();
    await world.until('08:59');
    await ayse.phone.rang.none('dose', { during: 0 });
    await world.pass('1.1 min');
    const dose = await ayse.phone.rang.next('dose');
    assert.match(wordsOf({ notify: dose.reminder }), /Tansiyon ilacı/);
    const [taken, snooze, skip] = ayse.phone.buttons(dose);
    assert.deepEqual([taken.label, snooze.kind, snooze.minutes, skip.label], ['Aldım', 'snooze', 10, 'Atla']);

    await ayse.phone.press(dose, snooze.label);
    await world.pass('10.1 min');
    const pressed = ayse.phone.press(await ayse.phone.rang.next('dose'), 'Aldım');
    await world.pass('2 h');
    ayse.network.back();
    await pressed;
    const [{ state, at }] = await dosesOf(ayse, world.today());
    assert.equal(state, 'taken');
    assert.equal(at.slice(11, 16), '06:10', 'ten past nine in Istanbul, when she pressed it');
  });

  proves('"Ertele" happens on the phone alone and does not move the 30 minutes below.', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await withNermin(stage);
    await world.until('08:30');
    await prescribe(nermin, nermin);
    await nermin.phone.configured(({ reminders }) => reminders.length > 0, { what: 'the reminder' });
    await world.until('09:00');
    for (const _ of ['09:00', '09:10', '09:20']) {
      const dose = await nermin.phone.rang.next('dose');
      await nermin.phone.press(dose, nermin.phone.buttons(dose).find(({ kind }) => kind === 'snooze').label);
      await world.pass('10.1 min', { step: '5.05 min' });
    }
    await ayse.hears('meds', 'Nermin');
  });

  proves('A dose not answered **30 min** after its time is *missed*: the person\'s close contacts are told once, with the medicine\'s name and time. If it is taken later, it counts as *late* and they are told that too.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await withNermin(stage, { mehmet: 'adult' });
    await world.until('08:30');
    await prescribe(nermin, nermin);
    await world.until('09:29');
    await ayse.hearsNothing('meds');
    await world.pass('2 min');
    assert.match(wordsOf(await ayse.hears('meds', 'Nermin', 'Tansiyon ilacı')), clock('09:00'));
    const [dose] = await dosesOf(nermin, world.today());
    assert.equal(dose.state, 'missed');
    await world.pass('1 h');
    await ayse.hearsNothing('meds');

    assert.equal((await answer(nermin, dose, 'taken', world.now())).state, 'late');
    await world.pass('2 min'); // it waits a little, for another medicine of the same time
    await ayse.hears('meds', 'Nermin', 'Tansiyon ilacı');
    await mehmet.hearsNothing('meds');
  });

  proves('Taking a dose lowers the stock. When the stock covers **5 days** or less, the person and the close contacts are reminded once per box, and again when it covers 1 day. "Kutu yenilendi" adds units.', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await withNermin(stage);
    await world.until('08:00');
    const med = await prescribe(nermin, nermin, { stock: { left: 6, perDose: 1 } });
    const left = async () => (await nermin.list(`/meds?memberId=${nermin.id}`))[0].stock.left;
    for (const rest of [5, 4, 3, 2, 1]) {
      await world.until('09:00', { step: '6 h' });
      const [dose] = await dosesOf(nermin, world.today());
      await answer(nermin, dose, 'taken', world.now());
      assert.equal(await left(), rest);
      await world.pass('2 min');
      for (const person of [nermin, ayse]) {
        if (rest === 5 || rest === 1) await person.hears('meds', 'Tansiyon ilacı');
        else await person.hearsNothing('meds');
      }
    }
    await nermin.make(`/meds/${med.id}/restock`, { add: 30 });
    assert.equal(await left(), 31);
  }, { within: '3 min' });

  proves('**When Fambrella is off on the phones of all close contacts** ("The subscription"), the admins and caregivers whose app is on are told in their place, about a missed dose and about a low box.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, elif, can, nermin } = await withNermin(stage, { mehmet: 'adult', elif: 'caregiver', can: 'child' });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [mehmet.id] });
    await runsOut(stage, mehmet);
    await world.until('08:30');
    await prescribe(nermin, nermin, { stock: { left: 6, perDose: 1 } });
    await world.until('09:31');
    for (const person of [ayse, elif]) await person.hears('meds', 'Nermin', 'almamış görünüyor');
    const [dose] = await dosesOf(nermin, world.today());
    await answer(nermin, dose, 'taken', world.now());
    await world.pass('2 min');
    for (const person of [ayse, elif]) await person.hears('meds', 'Nermin', 'Tansiyon ilacı azalıyor');
    for (const person of [mehmet, can]) await person.hearsNothing(null, 'Nermin');
  });

  /** Only Mehmet and Can are left, who may not know that Nermin takes something. */
  async function withStrangers(stage) {
    const people = await withNermin(stage, { mehmet: 'adult', can: 'child' });
    const { ayse, mehmet, can, nermin } = people;
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [ayse.id] });
    await runsOut(stage, ayse);
    await stage.world.until('08:30');
    for (const { phone } of [mehmet, can, nermin]) phone.envelopes.clear();
    return people;
  }

  proves('When there is none of them either, the rest of the family hears of a missed dose that the person does not answer and that a call would be good, and afterwards that it is no longer needed.', async (stage) => {
    const { world } = stage;
    const { mehmet, can, nermin } = await withStrangers(stage);
    await prescribe(nermin, nermin);
    await world.until('09:31');
    for (const person of [mehmet, can]) await person.hears('safety', 'Nermin yanıt vermiyor', 'arar mısın');
    const [dose] = await dosesOf(nermin, world.today());
    await answer(nermin, dose, 'taken', world.now());
    await world.pass('2 min');
    for (const person of [mehmet, can]) await person.hears('safety', 'Nermin', 'aramana gerek kalmadı');
  });

  proves('Not a word says what about, because only those named below may know that somebody takes medicine; a low box is then told to the person alone.', async (stage) => {
    const { world } = stage;
    const { mehmet, can, nermin } = await withStrangers(stage);
    await prescribe(nermin, nermin, { stock: { left: 6, perDose: 1 } });
    await world.until('09:31');
    const [dose] = await dosesOf(nermin, world.today());
    await answer(nermin, dose, 'taken', world.now());
    await world.pass('2 min');
    await nermin.hears('meds', 'Tansiyon ilacı azalıyor');
    for (const person of [mehmet, can]) {
      await person.hears('safety', 'Nermin yanıt vermiyor');
      await person.hears('safety', 'Nermin', 'aramana gerek kalmadı');
      const seen = [...person.phone.envelopes.all(), await person.app.get('/notifications'), await person.get('/feed')];
      assert.doesNotMatch(JSON.stringify(seen), /ilaç|ilac|\bdoz|tablet|kutu|hatırlat|dose|meds|medic|stock|remind/i);
    }
  });

  onPhone('The page of a medicine says who is told now, and also when it is nobody.', 'the page');

  proves('When the app of the person themselves is off, nothing reminds them, so nobody is told that a dose was missed, and no page says that it looks forgotten.', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await withNermin(stage);
    await world.until('08:30');
    await prescribe(ayse, nermin);
    await nermin.phone.configured(({ reminders }) => reminders.length > 0, { what: 'the reminder' });
    await runsOut(stage, nermin);
    await nermin.phone.configured(({ reminders }) => reminders.length === 0, { what: 'that nothing rings' });
    await world.until('10:00');
    await nermin.phone.rang.none('dose');
    await ayse.hearsNothing('meds');
  });

  /** What Ayşe, who looks after Nermin, and Can read when her app is switched off. */
  async function noticeOfOff(stage) {
    const { ayse, can, nermin } = await withNermin(stage, { can: 'child' });
    await prescribe(ayse, nermin);
    await runsOut(stage, nermin);
    return Promise.all([ayse, can].map(async ({ phone }) => wordsOf(await phone.envelopes.next('member.off'))));
  }

  proves('Whoever may see the medicines reads that in the one notice that Fambrella is off, if the person has a medicine that would still ring, and on the pages of the medicines.', async (stage) => {
    const [ayse] = await noticeOfOff(stage);
    assert.match(ayse, /Nermin/);
    assert.match(ayse, /İlaç hatırlatmaları durdu/);
  });

  proves('Everybody else reads the notice without it.', async (stage) => {
    const [, can] = await noticeOfOff(stage);
    assert.match(can, /Nermin/);
    assert.doesNotMatch(can, /ilaç/i);
  });

  proves('On a journey every dose moves to its time on the new clock.', async (stage) => {
    const { world } = stage;
    const { nermin } = await withNermin(stage);
    await world.until('10:00');
    await prescribe(nermin, nermin, { times: ['21:00'] });
    nermin.phone.timezone = 'Europe/London';
    await world.pass('16 min');
    await soon(async () => {
      const [dose] = await dosesOf(nermin, world.today());
      assert.equal(dose.time, '21:00');
      assert.equal(timeOf(Date.parse(dose.dueAt), 'Europe/London'), '21:00');
    });
  });

  proves('One that would come sooner than half its usual distance after the one before falls away, and the week says why.', async (stage) => {
    const { world } = stage;
    const { nermin } = await withNermin(stage);
    await world.until('08:30');
    nermin.phone.timezone = 'America/Phoenix';
    await world.pass('16 min');
    await soon(async () => assert.equal((await nermin.app.get('/me')).user.timezone, 'America/Phoenix'));
    await prescribe(nermin, nermin, { times: ['09:00', '21:00'] });
    // Ten hours behind Istanbul: nine in the evening there is seven in the morning here.
    await world.until('07:01');
    const evening = await soon(async () => {
      const dose = (await dosesOf(nermin, world.today(-1))).find(({ time }) => time === '21:00');
      assert.equal(dose.state, 'due');
      return dose;
    });
    await answer(nermin, evening, 'taken', world.now());
    // At home it is seven, and at nine the next tablet would be due.
    nermin.phone.timezone = world.zone;
    await world.pass('16 min');
    await soon(async () => {
      const [morning, night] = await dosesOf(nermin, world.today());
      assert.deepEqual([morning.time, morning.state, morning.at], ['09:00', 'skipped', null]);
      assert.deepEqual([night.time, night.state], ['21:00', 'upcoming']);
    });
    await world.until('09:10');
    await nermin.phone.rang.none('dose', { during: 0 });
  });

  proves('The person, admins and caregivers can edit, the close contacts can look.', async (stage) => {
    const { ayse, nermin, mehmet, zeynep, elif } = await withNermin(stage, { mehmet: 'adult', zeynep: 'child', elif: 'caregiver' });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [mehmet.id] });
    const med = await prescribe(nermin, nermin);
    for (const person of [nermin, ayse, elif]) {
      const note = `Aç karnına, diyor ${person.name}`;
      assert.equal((await person.patch(`/meds/${med.id}`, { note })).note, note);
    }
    assert.equal((await mehmet.list(`/meds?memberId=${nermin.id}`)).length, 1);
    assert.ok((await mehmet.tries('PATCH', `/meds/${med.id}`, { note: 'Baba' })) >= 400);
    assert.ok((await mehmet.tries('DELETE', `/meds/${med.id}`)) >= 400);
    const answered = await zeynep.app.ask('GET', `/families/${zeynep.fid}/meds?memberId=${nermin.id}`);
    assert.ok(!JSON.stringify(answered.body).includes('Tansiyon'), 'a grandchild who is no close contact sees it');
  });

  proves('History shows taken, late, skipped and missed per day.', async (stage) => {
    const { world } = stage;
    const { nermin } = await withNermin(stage);
    await world.until('08:30');
    for (const name of ['taken', 'late', 'skipped', 'missed']) await prescribe(nermin, nermin, { name });
    await world.until('09:05');
    const doses = Object.fromEntries((await dosesOf(nermin, world.today())).map((dose) => [dose.name, dose]));
    await answer(nermin, doses.taken, 'taken', world.now());
    await answer(nermin, doses.skipped, 'skipped', world.now());
    await world.pass('40 min');
    await answer(nermin, doses.late, 'taken', world.now());
    await soon(async () => {
      for (const { name, state } of await dosesOf(nermin, world.today())) assert.equal(state, name);
    });
  });
});
