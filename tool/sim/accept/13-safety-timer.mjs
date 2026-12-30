import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, hides, ids, near, soon } from './stage.mjs';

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
});
