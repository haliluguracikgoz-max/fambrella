import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, hides, ids, near, soon, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' };

/** Zeynep starts a timer of 15 minutes and chooses Mehmet. She shares her position with nobody. */
async function started({ household }) {
  const people = await household(FAMILY);
  const { mehmet, zeynep } = people;
  await zeynep.put('/shares', { mode: 'off' });
  const timer = await zeynep.make('/timers', { minutes: 15, note: 'Eve yürüyorum', alertIds: ids(mehmet) });
  await zeynep.phone.configured(({ reminders }) => reminders.filter(({ kind }) => kind === 'timer').length === 2, { what: 'the two reminders of the timer' });
  return { ...people, timer };
}

const alert = ({ phone }) => phone.alarms.next('timer.alert');
const everything = async (person, timer) => [
  await person.get(''), await person.get('/locations'), await person.get('/feed'), await person.list('/timers?status=active'),
  (await person.app.ask('GET', `/families/${person.fid}/timers/${timer.id}`)).body, person.phone.envelopes.all(),
];

export default feature(13, 'Safety timer', ({ proves, onPhone }) => {
  proves('Set a time (15, 30, 60 min or any), a note, and whom to alert.', async ({ household, world }) => {
    const { ayse, zeynep, mehmet } = await household(FAMILY);
    for (const minutes of [15, 30, 60, 7]) {
      const timer = await zeynep.make('/timers', { minutes, note: 'Eve yürüyorum', alertIds: ids(ayse, mehmet) });
      assert.deepEqual([timer.status, timer.note, timer.alertIds, timer.graceSec], ['running', 'Eve yürüyorum', ids(ayse, mehmet), 120]);
      assert.ok(Math.abs(Date.parse(timer.endsAt) - world.now() - minutes * 60_000) < 10_000);
      await zeynep.post(`/timers/${timer.id}/cancel`);
    }
    const timer = await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(ayse) });
    const { endsAt } = await zeynep.post(`/timers/${timer.id}/extend`, { minutes: 15 });
    assert.equal(Date.parse(endsAt) - Date.parse(timer.endsAt), 15 * 60_000);
  });

  proves('a second press with the same one adds nothing', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    const { id, endsAt } = await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(ayse) });
    for (let presses = 0; presses < 2; presses++) await zeynep.post(`/timers/${id}/extend`, { minutes: 15, endsAt });
    assert.equal(Date.parse((await zeynep.get(`/timers/${id}`)).endsAt) - Date.parse(endsAt), 15 * 60_000);
  });

  proves('One runs at a time: a second one is 409 with `details.timerId`', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    const { id } = await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(ayse) });
    await assert.rejects(zeynep.make('/timers', { minutes: 30, note: null, alertIds: ids(ayse) }), { status: 409, details: { timerId: id } });
  });

  onPhone('It runs only once the server has it; without connection the screen says at once that it did not start.', 'the screen');

  proves('A warning comes 2 min before the end, also without internet.', async (stage) => {
    const { world } = stage;
    const { zeynep } = await started(stage);
    zeynep.network.lose();
    await world.pass('12 min');
    await zeynep.phone.rang.none('timer', { during: 0 });
    await world.pass('1.1 min');
    assert.equal((await zeynep.phone.rang.next('timer')).reminder.sound, 'soft');
    await world.pass('2 min');
    assert.equal((await zeynep.phone.rang.next('timer')).reminder.sound, 'urgent');
  });

  proves('While it runs the phone reports its position even if the person shares with nobody. The server shows this to no one. Only the alert opens it, from the start of the timer, to the chosen people.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, timer } = await started(stage);
    assert.equal(zeynep.phone.config.tracking.enabled, true);
    await zeynep.phone.goTo(AT.school, { motion: 'walking' });
    await world.pass('5 min');
    await zeynep.phone.goTo(AT.library, { motion: 'walking' });
    for (const person of [ayse, mehmet]) hides(await everything(person, timer), AT.school, AT.library);

    await world.pass('12.5 min', { step: '2.5 min' });
    near((await alert(mehmet)).data.point, AT.library);
    near((await mehmet.locates(zeynep)).point, AT.library);
    const { points } = await mehmet.get(`/members/${zeynep.id}/history?day=${world.today()}`);
    assert.ok(points.some(([, lat]) => lat === AT.school.lat), 'the way since the start is missing');
    hides(await everything(ayse, timer), AT.school, AT.library);
    zeynep.phone.put(AT.shore);
    await zeynep.phone.report();
    await soon(async () => near((await mehmet.locates(zeynep)).point, AT.shore));
  });

  proves('If "İyiyim" is not pressed when the time is up, a loud reminder runs for **2 min**; then the chosen people get a critical alert with the live position.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep } = await started(stage);
    await zeynep.phone.goTo(AT.library);
    await world.pass('15.1 min', { step: '2 min' });
    const due = await zeynep.phone.alarms.next('timer.due');
    assert.deepEqual([due.data.graceSec, due.data.people], [120, ids(mehmet)]);
    await mehmet.phone.alarms.none('timer.alert');
    await world.pass('2 min');
    const { priority, data } = await alert(mehmet);
    assert.deepEqual([priority, data.name, data.phone], ['critical', 'Zeynep', zeynep.number]);
    near(data.point, AT.library);
    await ayse.phone.alarms.none();
    await zeynep.phone.ok(); // only one runs at a time

    const next = await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(mehmet) });
    await world.pass('15.1 min', { step: '2 min' });
    const again = await zeynep.phone.alarms.next(({ type, data: { timerId } }) => type === 'timer.due' && timerId === next.id, { what: 'the loud reminder' });
    await zeynep.phone.press(again, 'İyiyim');
    await world.pass('5 min');
    await mehmet.phone.alarms.none('timer.alert');
  });

  proves('The server keeps the time, so it works even if the phone is off, in which case the last known position is sent.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep } = await started(stage);
    await zeynep.phone.goTo(AT.library);
    await zeynep.phone.switchOff({ lastWords: false });
    await world.pass('17.5 min', { step: '2.5 min' });
    near((await alert(mehmet)).data.point, AT.library);
  });

  proves('The alert is over with "İyiyim" or after 12 h, and those who were alerted are told.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep, timer } = await started(stage);
    await zeynep.phone.goTo(AT.library);
    await world.pass('17.5 min', { step: '2.5 min' });
    await alert(mehmet);
    await zeynep.phone.ok();
    await mehmet.hears(null, 'Zeynep');
    assert.equal((await zeynep.get(`/timers/${timer.id}`)).status, 'done');
    assert.equal(await mehmet.locates(zeynep), undefined);

    const second = await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(mehmet) });
    await world.pass('17.5 min', { step: '2.5 min' });
    await mehmet.phone.alarms.next(({ data }) => data.timerId === second.id, { what: 'the second alert' });
    mehmet.phone.envelopes.clear();
    await world.pass('12.1 h', { step: '30 min' });
    await mehmet.hears(null, 'Zeynep');
    assert.equal(await mehmet.locates(zeynep), undefined);
  }, { within: '3 min' });

  proves('If none of the chosen people can be reached, the next circle (7) learns whose timer has run out, but not where the person is or what the note says.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, nermin, timer } = await started(stage);
    await zeynep.phone.goTo(AT.library);
    mehmet.phone.ringer = 'total_silence';
    await world.pass('17.1 min', { step: '1 min' });
    await ayse.phone.alarms.none('timer.alert');
    await world.pass('30 s');
    const { data, notify } = await alert(ayse); // her close contact
    assert.deepEqual([data.name, data.point, data.place], ['Zeynep', null, null]);
    assert.ok(!JSON.stringify([data, notify]).includes('Eve yürüyorum'));
    hides(await everything(ayse, timer), AT.library);
    await nermin.phone.alarms.none();
  });

  const TIMER = /saya[cç]/i;
  const hearsOfTimer = (person, ...words) => person.phone.envelopes.next(({ notify }) => notify && TIMER.test(wordsOf({ notify })) && words.every((word) => wordsOf({ notify }).includes(word)), {
    what: `${person.name}: what becomes of the timer, with ${words.join(', ') || 'no name'}`,
  });
  const runsOutFor = async (world) => {
    await world.pass('17.1 min', { step: '1 min' });
    await world.pass('21 s');
  };

  proves('**Nobody switches it off for somebody else.** When the person is removed from the family, or somebody else deletes the family, the timer runs to its end, and those they have chosen are alerted as if nothing had happened.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, nermin, timer } = await started(stage);
    await ayse.delete(`/members/${zeynep.id}`);
    await zeynep.phone.goTo(AT.library);
    await runsOutFor(world);
    const { data } = await alert(mehmet);
    assert.deepEqual([data.timerId, data.name], [timer.id, 'Zeynep']);
    near(data.point, AT.library);
    near((await mehmet.app.get(`/me/timers/${timer.id}`)).point, AT.library);
    for (const { phone } of [ayse, nermin]) await phone.alarms.none('timer.alert');
    await zeynep.phone.ok();
    await mehmet.hears(null, 'Zeynep', 'iyi');
  });

  proves('or somebody else deletes the family, the timer runs to its end', async (stage) => {
    const { ayse, mehmet, zeynep } = await started(stage);
    await zeynep.phone.goTo(AT.library);
    await ayse.app.delete(`/families/${ayse.fid}`);
    await hearsOfTimer(zeynep, 'Mehmet');
    await runsOutFor(stage.world);
    near((await alert(mehmet)).data.point, AT.library);
  });

  proves('The phone of the person says so at once, with the names, and they can still end it.', async (stage) => {
    const { ayse, mehmet, zeynep, timer } = await started(stage);
    await ayse.delete(`/members/${zeynep.id}`);
    await hearsOfTimer(zeynep, 'Mehmet');
    assert.deepEqual((await zeynep.app.get('/me/timers')).items.map(({ id, status }) => [id, status]), [[timer.id, 'running']]);
    assert.equal((await mehmet.app.ask('POST', `/me/timers/${timer.id}/done`)).status, 404);
    await zeynep.app.post(`/me/timers/${timer.id}/done`);
    assert.deepEqual((await zeynep.app.get('/me/timers')).items, []);
    await runsOutFor(stage.world);
    await mehmet.phone.alarms.none('timer.alert');
  });

  proves('Whoever removed them is not told that a timer runs.', async (stage) => {
    const { ayse, zeynep, timer } = await started(stage);
    const answer = await ayse.app.ask('DELETE', `/families/${ayse.fid}/members/${zeynep.id}`);
    assert.equal(answer.status, 204);
    await hearsOfTimer(zeynep, 'Mehmet');
    const seen = [...await everything(ayse, timer), await ayse.app.get('/me/timers')];
    assert.ok(!JSON.stringify(seen).includes(timer.id));
    assert.doesNotMatch(JSON.stringify(seen), TIMER);
    assert.equal((await ayse.app.ask('GET', `/me/timers/${timer.id}`)).status, 404);
  });

  proves('When the person leaves by themselves, or deletes the account or the family, their timer ends. The page says so before, and the phone at once afterwards.', async (stage) => {
    const { mehmet, zeynep } = await started(stage);
    await zeynep.post('/leave');
    await hearsOfTimer(zeynep);
    assert.deepEqual((await zeynep.app.get('/me/timers')).items, []);

    const { can, kemal } = await stage.household({ can: 'owner', kemal: 'adult' });
    await can.make('/timers', { minutes: 15, note: null, alertIds: ids(kemal) });
    await can.app.delete(`/families/${can.fid}`);
    await hearsOfTimer(can);

    // Whoever deletes the account is signed out. The page before it is the only one that can say so.
    const { elif, nermin } = await stage.household({ nermin: 'owner', elif: 'adult' });
    await elif.make('/timers', { minutes: 15, note: null, alertIds: ids(nermin) });
    assert.equal((await elif.app.ask('DELETE', '/me', { confirm: true })).status, 204);

    await runsOutFor(stage.world);
    for (const { phone } of [mehmet, kemal, nermin]) await phone.alarms.none('timer.alert');
  });
  onPhone('The page says so before, and the phone at once afterwards.', 'the pages for leaving, for deleting the account and for deleting the family');

  proves('When somebody who was chosen is no longer in the family, the others stay.', async (stage) => {
    const { ayse, mehmet, zeynep, nermin } = await stage.household(FAMILY);
    await zeynep.make('/timers', { minutes: 15, note: null, alertIds: ids(mehmet, nermin) });
    await mehmet.post('/leave');
    await runsOutFor(stage.world);
    await alert(nermin);
    for (const { phone } of [ayse, mehmet]) await phone.alarms.none('timer.alert');
  });

  for (const [how, goes] of [
    ['leaves', ({ mehmet }) => mehmet.post('/leave')],
    ['is removed', ({ ayse, mehmet }) => ayse.delete(`/members/${mehmet.id}`)],
    ['deletes the account', ({ mehmet }) => mehmet.app.ask('DELETE', '/me', { confirm: true })],
  ]) {
    proves('When nobody is left, the close contacts are alerted instead, and the person is told at once who that is.', async (stage) => {
      const { ayse, zeynep, ...others } = await started(stage);
      await goes({ ayse, ...others });
      await hearsOfTimer(zeynep, 'Ayşe');
      await runsOutFor(stage.world);
      const { data } = await alert(ayse);
      assert.deepEqual([data.name, data.point], ['Zeynep', null], `after the chosen one ${how}`);
    });
  }
});
