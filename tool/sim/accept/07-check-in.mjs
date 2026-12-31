import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { sosOfHelp } from '../lib/phone.mjs';
import { sleep } from '../lib/time.mjs';
import { ids, same, soon, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' }; // Ayşe is everybody's close contact

/** "Nasılsın?" from one to others. Returns the questions, one for each. */
const ask = async (from, ...people) => (await from.make('/checkins', { memberIds: ids(...people) })).items;
const question = ({ phone }) => phone.envelopes.next('checkin.ask');
const isWoken = ({ name, phone }) => phone.alarms.next(({ notify }) => notify?.channel === 'checkin', { what: `an alarm on ${name}'s phone` });
const isNotWoken = ({ phone }) => phone.alarms.none(({ notify }) => notify?.channel === 'checkin');
const kept = async (person, id) => (await person.list('/checkins?state=recent')).find((checkin) => checkin.id === id);

export default feature(7, '"Nasılsın?" and "İyiyim"', ({ proves }) => {
  proves('One tap asks a person or everyone. They answer **İyiyim** or **Yardım lazım** from the notification, the lock screen, the widget, the watch or the app.', async ({ household }) => {
    const { mehmet, ayse, zeynep, nermin } = await household(FAMILY);
    const asked = await ask(mehmet, ayse, zeynep, nermin);
    same(asked.map(({ toId }) => toId), ids(ayse, zeynep, nermin));

    const onTheLockScreen = await question(ayse);
    assert.deepEqual(onTheLockScreen.notify.actions.map(({ label }) => label), ['İyiyim', 'Yardım lazım']);
    await ayse.phone.press(onTheLockScreen, 'İyiyim');
    await mehmet.hears('checkin', 'Ayşe');

    const { summary } = await zeynep.phone.configured(({ summary: { question: open } }) => open?.fromMemberId === mehmet.id, { what: 'the question in the widget' });
    await zeynep.phone.deliver('POST', '/device/actions', { token: summary.question.okToken, at: zeynep.phone.iso() });
    await mehmet.hears('checkin', 'Zeynep');

    const { id } = asked.find(({ toId }) => toId === nermin.id);
    await nermin.post(`/checkins/${id}/answer`, { answer: 'ok', note: 'Çay içiyorum' });
    await mehmet.hears('checkin', 'Nermin');
    const { state, endedBy, answerNote } = await kept(mehmet, id);
    assert.deepEqual([state, endedBy, answerNote], ['ok', 'answer', 'Çay içiyorum']);
  });

  proves('No answer: the question runs through the same steps as 6.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    const [{ id }] = await ask(mehmet, nermin);
    assert.equal((await question(nermin)).data.level, 1);
    await world.pass('5.1 min');
    assert.equal((await isWoken(nermin)).data.level, 2);
    await ayse.hearsNothing('checkin');
    await world.pass('5 min');
    assert.equal((await ayse.hears('checkin', 'Nermin')).priority, 'high');
    await zeynep.hearsNothing('checkin');
    await world.pass('10 min');
    assert.equal((await zeynep.hears('checkin', 'Nermin')).priority, 'high');
    await isWoken(ayse);
    assert.equal((await kept(mehmet, id)).step, 4);
  });

  proves('No answer: the question runs through the same steps as 6.', async ({ household, world }) => {
    const { ayse, mehmet, kemal, zeynep, nermin } = await household({ ...FAMILY, mehmet: 'admin', kemal: 'adult' });
    await ask(kemal, nermin);
    await question(nermin);
    ayse.network.lose();
    await world.pass('20.2 min', { step: '5 min' });
    await world.pass('21 s');
    await isWoken(mehmet);
    for (const person of [kemal, zeynep]) await isNotWoken(person);
  });

  proves('The louder sound comes only from somebody who may also sound a siren there (3).', async ({ household, world }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    await nermin.setSafety(nermin, { siren: { allow: 'close' } });
    await ask(mehmet, nermin);
    await question(nermin);
    await world.pass('5.1 min');
    assert.notEqual((await question(nermin)).priority, 'critical');
    await isNotWoken(nermin);
    await nermin.phone.ok();

    await ask(ayse, nermin);
    await question(nermin);
    await world.pass('5.1 min');
    await isWoken(nermin);
  });

  proves('Only an answer ends it; using the phone is none.', async ({ household, world }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    await ask(mehmet, nermin);
    const asked = await question(nermin);
    await nermin.phone.use('unlock');
    await nermin.phone.use('app');
    await world.pass('10.2 min', { step: '5.1 min' });
    await ayse.hears('checkin', 'Nermin');
    await nermin.phone.press(asked, 'İyiyim');
    await mehmet.hears('checkin', 'Nermin');
    await ayse.hears('checkin', 'Nermin');
  });

  proves('When two people ask the same person it is one question, and both get the answer.', async ({ household }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    const [first] = await ask(ayse, nermin);
    const asked = await question(nermin);
    const [second] = await ask(mehmet, nermin);
    assert.equal(second.id, first.id);
    assert.deepEqual(second.fromIds, ids(ayse, mehmet));
    await sleep('500 ms');
    assert.equal([...nermin.phone.shown.values()].filter(({ type }) => type === 'checkin.ask').length, 1, 'she sees two questions');
    await nermin.phone.press(asked, 'İyiyim');
    for (const person of [ayse, mehmet]) await person.hears('checkin', 'Nermin');
  });

  proves('**Yardım lazım** alerts the close contacts and whoever asked at once, critically, and offers to start an SOS.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await ask(mehmet, nermin);
    await nermin.phone.press(await question(nermin), 'Yardım lazım');
    for (const person of [ayse, mehmet]) {
      const { priority, notify } = await isWoken(person);
      assert.equal(priority, 'critical');
      assert.match(`${notify.title} ${notify.body}`, /Nermin/);
    }
    await isNotWoken(zeynep);
    assert.equal(nermin.phone.emergency, null, 'the SOS is only offered');
  });

  proves('It never waits silently: when the server has not answered after **8 s**, or answers that the question is over, the phone starts the SOS by itself, because only that can also go out as an SMS, and nobody who asks for help may hear "too late".', async ({ household, world }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    assert.equal(nermin.phone.config.sos.serverTimeoutMs, 8000);
    await ask(mehmet, nermin);
    const asked = await question(nermin);
    await world.pass('12.1 h', { step: '30 min' });
    ayse.phone.alarms.clear();
    await nermin.phone.press(asked, 'Yardım lazım'); // half a day too late, and taken like any other
    await isWoken(ayse);
    assert.equal(nermin.phone.emergency, null);

    await ask(mehmet, nermin);
    const old = await question(nermin);
    await nermin.phone.ok();
    await world.pass('25 h', { step: '30 min' });
    const sos = await nermin.phone.press(old, 'Yardım lazım');
    assert.equal(sos.id, sosOfHelp(old.data.helpToken));
    for (const { phone } of [ayse, mehmet]) assert.equal((await phone.alarms.next('sos.start')).data.name, 'Nermin');
  }, { within: '4 min' });

  proves('No alarm ends with nobody. When "Yardım lazım", step 2 of a question or the alert of a safety timer has reached none of its people after **20 s**, or none of them is in the family any more, it goes one circle further: chosen people, close contacts, whole family.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    ayse.phone.ringer = 'total_silence';
    await ask(ayse, nermin);
    await nermin.phone.press(await question(nermin), 'Yardım lazım');
    await soon(() => assert.ok(ayse.phone.shown.size > 0));
    await isNotWoken(mehmet);
    await world.pass('21 s');
    for (const person of [mehmet, zeynep]) await isWoken(person);

    // a safety timer whose only chosen person has left: her close contacts are next
    ayse.phone.ringer = 'normal';
    await zeynep.make('/timers', { minutes: 15, note: 'Eve yürüyorum', alertIds: [mehmet.id] });
    await mehmet.post('/leave');
    await world.pass('17.5 min', { step: '1 min' });
    const { data } = await ayse.phone.alarms.next('timer.alert');
    assert.deepEqual([data.name, data.point, data.place], ['Zeynep', null, null]);
  });

  proves('"Yardım lazım" and the alert of a timer are critical in every circle.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.make('/timers', { minutes: 15, note: 'Eve yürüyorum', alertIds: ids(mehmet) });
    for (const { network } of [ayse, mehmet]) network.lose();
    await world.pass('17.1 min', { step: '1 min' });
    for (let circle = 0; circle < 2; circle++) await world.pass('21 s');
    await nermin.phone.alarms.next('timer.alert', { what: 'the alert, because neither the chosen one nor the close contact can be reached' });
  });

  proves('It ends the question for everybody and tells all of them who said so. Because the one who says it could be the danger, the whole family reads it in the feed (`checkin.settled`), with the fact that the person has not answered.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    const [{ id }] = await ask(mehmet, nermin);
    const asked = await question(nermin);
    assert.equal(await zeynep.tries('POST', `/checkins/${id}/settle`), 404, 'she knows of no question');
    assert.ok((await nermin.tries('POST', `/checkins/${id}/settle`)) >= 400, 'never for oneself');
    await world.pass('10.2 min', { step: '5.1 min' });
    await ayse.hears('checkin', 'Nermin');
    await ayse.post(`/checkins/${id}/settle`);
    await mehmet.hears('checkin', 'Ayşe', 'Nermin');
    const { state, endedBy, closedBy, answeredAt } = await mehmet.get(`/checkins/${id}`);
    assert.notEqual(state, 'open');
    assert.deepEqual([endedBy, closedBy, answeredAt], ['settled', ayse.id, null]);
    const { actorId, subjectId } = (await zeynep.list('/feed')).find(({ type }) => type === 'checkin.settled');
    assert.deepEqual([actorId, subjectId], [ayse.id, nermin.id]);
    await soon(() => assert.ok(!nermin.phone.shown.has(asked.notify.tag), 'the question still stands on her screen'));
    await world.pass('15 min');
    await zeynep.hearsNothing('checkin');
  });

  proves('A step that comes more than a minute late, because the server was away, waits two more minutes: the answer may be on its way.', async ({ household, world }) => {
    const { mehmet, nermin } = await household(FAMILY);
    await ask(mehmet, nermin);
    await question(nermin);
    await world.withoutServer('8 min');
    await nermin.phone.envelopes.none('checkin.ask');
    await world.pass('2.1 min', { step: '30 s' });
    assert.equal((await question(nermin)).data.level, 2);
  });

  proves('A question to somebody who is no longer in the family ends. It disappears from their phone, and whoever had been told that nobody answers reads that it is over and that there was no answer.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household({ ...FAMILY, mehmet: 'admin' });
    const [{ id }] = await ask(zeynep, nermin);
    const { notify } = await question(nermin);
    await world.pass('10.2 min', { step: '5 min' });
    await ayse.hears('checkin', 'Nermin');
    for (const { phone } of [ayse, zeynep]) phone.envelopes.clear();
    await mehmet.delete(`/members/${nermin.id}`);
    await soon(() => assert.ok(!nermin.phone.shown.has(notify.tag)));
    const told = await ayse.hears('checkin', 'Nermin');
    assert.notEqual(told.priority, 'critical');
    assert.match(wordsOf(told), /yanıt/);
    for (const person of [ayse, zeynep]) {
      for (const state of ['open', 'recent']) assert.ok(!(await person.list(`/checkins?state=${state}`)).some((one) => one.id === id), state);
      assert.equal(await person.tries('GET', `/checkins/${id}`), 404);
    }
    for (const { phone } of [ayse, zeynep]) phone.envelopes.clear();
    await world.pass('15 min', { step: '5 min' });
    for (const person of [ayse, mehmet, zeynep]) await person.hearsNothing('checkin', 'Nermin');
  });

  proves('Anyone can also send "İyiyim" to the family without being asked.', async ({ household }) => {
    const { zeynep, ...others } = await household(FAMILY);
    await zeynep.phone.ok();
    for (const person of Object.values(others)) await person.hears(null, 'Zeynep');
    await others.nermin.post('/ok', { note: 'Pazardayım' });
    await others.ayse.hears(null, 'Nermin');
    assert.ok((await others.ayse.list('/feed')).some(({ type, data }) => type === 'checkin.ok' && data.note === 'Pazardayım'));
  });
});
