import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { addDays, iso, timeOf, weekday } from '../lib/time.mjs';
import { clock, everythingOf, prescribe, runsOut, soon, wordsOf } from './stage.mjs';

/** Nermin has agreed that we store her medicines, and Ayşe hears first when something is wrong with her. */
async function withNermin({ household }, others = {}) {
  const people = await household({ ayse: 'owner', nermin: 'elder', ...others });
  await people.nermin.app.consent('health');
  return people;
}

const answer = (person, dose, state, at) => person.post(`/doses/${dose.id}`, { state, at: iso(at) });
const dosesOf = (person, from, to = from) => person.list(`/doses?memberId=${person.id}&from=${from}&to=${to}`);

/** Any word from which somebody could guess that a person takes medicine. */
const MEDICINE = /[iİ]la[çc]|\bdoz|\bhap|kutu|tablet|tansiyon|sağlık|\bmeds?\b|\bdose|medic|health/i;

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
    const { ayse, mehmet, zeynep, elif, nermin } = await withNermin(stage, { mehmet: 'adult', zeynep: 'child', elif: 'caregiver' });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [mehmet.id, zeynep.id] });
    await world.until('08:00');
    await prescribe(nermin, nermin, { name: 'Kalp ilacı', stock: { left: 6, perDose: 1 } });
    await prescribe(nermin, nermin, { times: ['10:00'] });
    await runsOut(stage, mehmet);
    for (const { phone } of [ayse, zeynep, elif]) phone.envelopes.clear();
    // One of the two can still be told, so nobody else is.
    await world.until('09:01');
    const missed = async (name) => (await dosesOf(nermin, world.today())).find((dose) => dose.name === name);
    await answer(nermin, await missed('Kalp ilacı'), 'taken', world.now());
    await world.pass('2 min');
    await zeynep.hears('meds', 'Kalp ilacı');
    for (const person of [ayse, elif]) await person.hearsNothing();

    await runsOut(stage, zeynep);
    for (const { phone } of [ayse, elif]) phone.envelopes.clear();
    await world.until('10:31');
    for (const person of [ayse, elif]) assert.match(wordsOf(await person.hears('meds', 'Nermin', 'Tansiyon ilacı')), clock('10:00'));
    await prescribe(nermin, nermin, { name: 'Vitamin', times: ['11:00'], stock: { left: 6, perDose: 1 } });
    await world.until('11:01');
    await answer(nermin, await missed('Vitamin'), 'taken', world.now());
    await world.pass('2 min');
    for (const person of [ayse, elif]) await person.hears('meds', 'Vitamin');
    for (const person of [mehmet, zeynep]) await person.hearsNothing('meds');
  }, { within: '2 min' });

  proves('When there is none of them either, the rest of the family hears of a missed dose that the person does not answer and that a call would be good, and afterwards that it is no longer needed. Not a word says what about, because only those named below may know that somebody takes medicine; a low box is then told to the person alone.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, nermin } = await withNermin(stage, { mehmet: 'adult', zeynep: 'child' }); // only Ayşe may know
    await world.until('08:00');
    await prescribe(nermin, nermin, { stock: { left: 6, perDose: 1 } });
    await prescribe(nermin, nermin, { name: 'Vitamin', times: ['11:00'], stock: { left: 6, perDose: 1 } });
    await runsOut(stage, ayse);
    for (const { phone } of [mehmet, zeynep, nermin]) phone.envelopes.clear();
    await world.until('09:31');
    for (const person of [mehmet, zeynep]) assert.match(wordsOf(await person.hears(null, 'Nermin', 'yanıt')), /ara/i);
    const dose = (await dosesOf(nermin, world.today())).find(({ name }) => name === 'Tansiyon ilacı');
    await world.until('09:50');
    await answer(nermin, dose, 'taken', world.now());
    await world.pass('2 min');
    for (const person of [mehmet, zeynep]) assert.match(wordsOf(await person.hears(null, 'Nermin')), /gerek kalmadı/);
    await nermin.hears('meds', 'Tansiyon ilacı');
    await world.until('11:01');
    await answer(nermin, (await dosesOf(nermin, world.today())).find(({ name }) => name === 'Vitamin'), 'taken', world.now());
    await world.pass('2 min');
    await nermin.hears('meds', 'Vitamin');
    for (const person of [mehmet, zeynep]) {
      await person.hearsNothing();
      const seen = person.phone.envelopes.all(({ type }) => type !== 'config.changed');
      for (const text of [JSON.stringify(seen), ...(await everythingOf(person, world)).filter((answer) => JSON.stringify(answer).includes(nermin.id)).map((answer) => JSON.stringify(answer))]) {
        assert.doesNotMatch(text.replaceAll('"doses":[]', ''), MEDICINE, `${person.name} can guess it`);
      }
    }
    await ayse.hearsNothing('meds');
  }, { within: '2 min' });

  onPhone('The page of a medicine says who is told now, and also when it is nobody.', 'the page of a medicine');

  proves('When the app of the person themselves is off, nothing reminds them, so nobody is told that a dose was missed', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await withNermin(stage, { mehmet: 'adult' });
    await world.until('08:30');
    await prescribe(nermin, nermin);
    await nermin.phone.configured(({ reminders }) => reminders.length > 0, { what: 'the reminder' });
    await runsOut(stage, nermin);
    for (const { phone } of [ayse, mehmet]) phone.envelopes.clear();
    await world.until('10:00', { step: '10 min' });
    await nermin.phone.rang.none('dose', { during: 0 });
    for (const person of [ayse, mehmet]) await person.hearsNothing();
  });
  onPhone(', and no page says that it looks forgotten.', 'the pages: Bugün, the medicine and its history');

  proves('Whoever may see the medicines reads that in the one notice that Fambrella is off, if the person has a medicine that would still ring, and on the pages of the medicines. Everybody else reads the notice without it.', async (stage) => {
    const { ayse, zeynep, elif, nermin, kemal } = await withNermin(stage, { zeynep: 'child', elif: 'caregiver', kemal: 'elder' });
    await kemal.app.consent('health');
    await prescribe(nermin, nermin);
    await prescribe(kemal, kemal, { endDate: stage.world.today() });
    await stage.world.until('10:00'); // for Kemal nothing rings any more
    await runsOut(stage, nermin, kemal);
    for (const person of [ayse, zeynep, elif]) {
      const notices = [];
      for (let i = 0; i < 2; i++) notices.push(await person.phone.envelopes.next('member.off'));
      const about = (name) => wordsOf(notices.find((notice) => notice.notify.title.includes(name)));
      assert.doesNotMatch(about('Kemal'), MEDICINE);
      if (person === zeynep) assert.doesNotMatch(JSON.stringify(notices), MEDICINE);
      else assert.match(about('Nermin'), MEDICINE);
      await person.phone.envelopes.none('member.off');
    }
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
    nermin.phone.rang.clear();
    await world.until('09:10');
    await nermin.phone.rang.none('dose', { during: 0 });
  });

  proves('Whoever presses **Aldım** for a dose that a relative or another phone has marked as taken before reads by whom and when, so that nobody takes it twice.', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await withNermin(stage);
    await world.until('08:30');
    await prescribe(nermin, nermin, { stock: { left: 30, perDose: 1 } });
    await world.until('09:01');
    const ringing = await nermin.phone.rang.next('dose');
    const [dose] = await dosesOf(nermin, world.today());
    await answer(ayse, dose, 'taken', world.now());
    const said = await nermin.phone.press(ringing, 'Aldım');
    assert.deepEqual([said.counted, said.reason, said.by], [false, 'alreadyTaken', ayse.id]);
    assert.match(said.message, /Ayşe/);
    assert.match(said.message, clock('09:0[0-9]'));
    const [{ stock }] = await nermin.list(`/meds?memberId=${nermin.id}`);
    assert.equal(stock.left, 29);
  });
});
