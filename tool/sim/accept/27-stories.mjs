// What can only be seen when several rules meet: the two scenarios about "Yardım lazım" and the silent SOS, and the stories
// from the safety review.

import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { shift } from '../lib/geo.mjs';
import { sosOfHelp } from '../lib/phone.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, PLACES, hides, ids, near, prescribe, running, soon, sosOf, write } from './stage.mjs';
import { differences, eyesOf } from './compare.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' }; // Ayşe is everybody's close contact

const chooses = (person, ...to) => person.put(`/members/${person.id}/silent-sos`, { to: ids(...to), contacts: 'all' });
const stateOf = async (viewer, person) => (await viewer.sees(person)).presence.state;
const critical = ({ phone }) => [...phone.shown.values()].filter(({ priority }) => priority === 'critical').map(({ type }) => type);

export default feature(27, 'Stories', ({ also }) => {
  also('The server took "Yardım lazım" and its answer got lost: the phone starts the SOS, and everybody sees one emergency, not two', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await mehmet.make('/checkins', { memberIds: ids(nermin) });
    const question = await nermin.phone.envelopes.next('checkin.ask');
    nermin.network.loseAnswers = Infinity;
    const pressed = nermin.phone.press(question, 'Yardım lazım');
    for (const { phone } of [ayse, mehmet]) await phone.alarms.next(({ notify }) => notify?.channel === 'checkin', { what: '"Yardım lazım"' });
    await soon(() => assert.ok(nermin.phone.emergency), { within: '10 s' });
    nermin.network.loseAnswers = 0;
    assert.equal((await pressed).id, sosOfHelp(question.data.helpToken));

    for (const person of [ayse, mehmet, zeynep]) {
      await person.phone.alarms.next('sos.start');
      await soon(() => assert.deepEqual(critical(person), ['sos.start'], `${person.name} has two alarms on the screen`));
      const open = await running(person);
      assert.deepEqual(open.map(({ id }) => id), [sosOfHelp(question.data.helpToken)]);
    }
    // the button comes once more, late, and raises nothing
    const late = await nermin.phone.ask('POST', '/device/actions', { token: question.data.helpToken, at: nermin.phone.iso() });
    assert.deepEqual([late.status, late.body.ok], [200, true]);
    for (const { phone } of [ayse, mehmet, zeynep]) await phone.alarms.none();
  });

  also('Somebody who is left out of a silent SOS sees and hears exactly what they would with a phone that is really dead', async ({ household, world }) => {
    const [marked, control] = [await household(FAMILY), await household(FAMILY)];
    const both = async (step) => {
      for (const people of [marked, control]) await step(people);
    };
    await world.until('13:00');
    const start = world.now(); // the families moved in one after the other, perhaps with a pause between them
    await both(({ zeynep }) => zeynep.phone.goTo(AT.park)); // where somebody is seen first they have not arrived
    await world.pass('1 min');
    await both(async (people) => {
      const { ayse, mehmet, zeynep } = people;
      await zeynep.app.consent('health');
      await chooses(zeynep, mehmet);
      const school = await ayse.make('/places', PLACES.school);
      await ayse.make('/places', PLACES.home);
      await ayse.put(`/places/${school.id}/alerts`, { items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }] });
      await zeynep.setSafety(zeynep, { unreachable: { tellClose: true } });
      await prescribe(zeynep, zeynep, { name: 'Ventolin', times: ['14:10'], stock: { left: 20, perDose: 1 } });
      await zeynep.phone.configured(({ geofences, reminders }) => geofences.length === 2 && reminders.length > 0, { what: 'places and reminders' });
      await zeynep.phone.goTo(AT.home);
      await zeynep.phone.batteryAt(18);
      await zeynep.put('/mood', { day: world.today(), level: 4, note: 'Güneşli' });
      await zeynep.make('/trips', { dest: { placeId: school.id }, followerIds: ids(ayse), dueAt: world.later('90 min') });
      await write(zeynep, 'Çıkıyorum');
      await ayse.screen.open();
    });
    await world.until('14:00');
    await both(({ zeynep }) => zeynep.phone.goTo(AT.library, { motion: 'walking' }));
    await world.pass('1 min');
    const eyes = [eyesOf(marked.ayse, marked.zeynep), eyesOf(control.ayse, control.zeynep)];
    const reads = async ({ ayse, zeynep }) => {
      const talk = `/conversations/${ayse.fid}`;
      await zeynep.post(`${talk}/read`, { messageId: (await zeynep.list(`${talk}/messages`))[0].id });
    };
    const compare = async (when) => {
      const [hers, theirs] = [await eyes[0](), await eyes[1]()];
      assert.deepEqual(differences(hers, theirs, { start }), [], when);
    };
    await compare('before it began');

    const began = world.now();
    await marked.zeynep.phone.sos({ kind: 'silent' });
    await marked.mehmet.phone.envelopes.next('sos.start');
    control.zeynep.phone.link.close(); // "the phone has lost its connection" (features.md), and the server knows at once
    await control.zeynep.phone.switchOff({ lastWords: false });
    await sleep('1 s');
    await compare('right after it began');

    // life goes on around her phone, and Ayşe tries to find out
    await marked.zeynep.phone.goTo(AT.school);
    await marked.zeynep.phone.batteryAt(9);
    await both(async ({ ayse, zeynep }) => {
      await write(ayse, 'Neredesin?', { to: zeynep });
      await write(ayse, 'Zeynep’i gören var mı?');
      await ayse.make('/sirens', { memberIds: ids(zeynep), message: 'Telefonu aç' });
      await ayse.make('/checkins', { memberIds: ids(zeynep) });
      ayse.screen.watch(ayse.fid);
    });
    await reads(marked);
    await sleep('12 s'); // so long the server waits for a receipt before it gives a phone up
    await compare('after her questions');
    await world.pass('12 min', { step: '3 min' });
    await compare('a quarter of an hour later');
    await world.pass('28 min', { step: '4 min' });
    await compare('after the missed dose');
    await world.pass('10 min');
    assert.equal(await stateOf(marked.ayse, marked.zeynep), 'unreachable');
    await compare('when she counts as unreachable');
    await world.pass('60 min');
    await compare('when the trip is late');

    // Both are at the library when they are heard again: Ayşe is still looking, so each phone says at once where it is.
    // News about her battery is not made up for later (features.md), so both phones hang on their chargers by then.
    await both(({ zeynep }) => zeynep.phone.put(AT.library));
    for (const { zeynep } of [marked, control]) zeynep.phone.battery = { pct: 9, charging: true };
    await marked.zeynep.phone.heartbeat();
    await marked.zeynep.phone.safe();
    await marked.mehmet.phone.envelopes.next('sos.end');
    control.zeynep.phone.switchOn();
    await control.zeynep.phone.link.diary.next('welcome');
    await both(reads); // also what she has read in silence, she opens once more
    await both(({ zeynep }) => zeynep.phone.heartbeat());
    await both(({ zeynep }) => zeynep.phone.goTo(AT.library));
    await world.pass('5 min');
    // After the end her phone is asked for a minute to report more often, and says where it is when that is over. The
    // clock has jumped past it, so both do.
    await both(({ zeynep }) => zeynep.phone.heartbeat());
    await both(({ zeynep }) => zeynep.phone.report());
    await compare('when it is over');
    const { points } = await marked.ayse.get(`/members/${marked.zeynep.id}/history?day=${world.today()}`);
    assert.deepEqual(points.filter(([at]) => at * 1000 > began && at * 1000 < world.now() - 6 * 60_000), [], 'the time of the SOS stays empty');
  }, { within: '6 min' });

  also('After a silent SOS her phone speaks no more often than one that was really dead: whoever follows her trip and was left out counts no more positions', async ({ household, world }) => {
    const [marked, control] = [await household(FAMILY), await household(FAMILY)];
    const both = (step) => Promise.all([marked, control].map(step));
    await both(async (people) => {
      const { ayse, mehmet, zeynep } = people;
      await chooses(zeynep, mehmet);
      await zeynep.phone.goTo(AT.home, { motion: 'walking' });
      people.trip = await zeynep.make('/trips', { dest: { name: 'Okul', ...AT.school }, followerIds: ids(ayse) });
      await soon(() => assert.ok(zeynep.phone.live, 'the trip asks for her positions'));
    });
    await marked.zeynep.phone.sos({ kind: 'silent' });
    await marked.mehmet.phone.envelopes.next('sos.start');
    control.zeynep.phone.link.close();
    await control.zeynep.phone.switchOff({ lastWords: false });
    await world.pass('12 min', { step: '4 min' });

    await marked.zeynep.phone.safe();
    await marked.mehmet.phone.envelopes.next('sos.end');
    control.zeynep.phone.switchOn();
    await control.zeynep.phone.link.diary.next('welcome');
    const back = world.now();
    // 45 seconds in which both walk on. No clock jumps, and the phones speak when they want to.
    const paces = [];
    for (let metres = 5; metres <= 75; metres += 5) {
      await both(({ zeynep }) => zeynep.phone.put(shift(AT.home, metres, 0), { motion: 'walking', speed: 1.6 }));
      await sleep('3 s');
      paces.push([marked, control].map(({ zeynep }) => zeynep.phone.live?.intervalSec));
    }
    assert.deepEqual(paces.filter(([hers, theirs]) => hers !== theirs), [], 'the server asks both for the same pace');
    // What a phone says twice within 3 seconds, because it has just started, is one word.
    const [hers, theirs] = await both(async ({ ayse, trip }) => (await ayse.get(`/trips/${trip.id}/way`)).points
      .map(([at]) => at - back / 1000).filter((at) => at > -2).filter((at, i, all) => i === 0 || at - all[i - 1] > 3).map(Math.round));
    assert.ok(hers.length <= theirs.length, `after so many seconds she was seen: ${hers.join(', ')}, the phone that was dead: ${theirs.join(', ')}`);
    assert.ok(hers[0] <= 35, `she is seen again only after ${hers[0]} s`);
  }, { within: '3 min' });

  also('Grandmother\'s only phone is signed out: she is unreachable at once, and the watch over inactivity tells her close contacts', async ({ household, world }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    await world.until('10:00');
    await nermin.setSafety(nermin, { inactivity: { enabled: true } });
    await nermin.app.signOut();
    await soon(async () => assert.equal(await stateOf(ayse, nermin), 'unreachable'));
    await world.pass('46 min', { step: '11.5 min' });
    await ayse.hears(null, 'Nermin');
    await mehmet.hearsNothing(null, 'Nermin');
  });

  for (const kind of ['sos', 'silent']) {
    also(`She stopped the protection and then starts ${kind === 'silent' ? 'a silent' : 'an'} SOS: everything works, and afterwards she is "paused" again and nobody sees where she is`, async ({ household, world }) => {
      const { ayse, mehmet, nermin } = await household(FAMILY);
      await nermin.phone.goTo(AT.kuzguncuk);
      await nermin.phone.pause();
      nermin.phone.put(AT.tea);
      await nermin.phone.sos({ kind });
      for (const person of [ayse, mehmet]) {
        near((await person.phone.envelopes.next('sos.start')).data.point, AT.tea);
        near((await person.locates(nermin)).point, AT.tea);
      }
      await nermin.phone.envelopes.next('sos.reach', { within: '15 s' });
      nermin.phone.put(AT.grove);
      await soon(async () => near((await running(ayse))[0]?.point, AT.grove), { within: '11 s' });
      await nermin.phone.safe();
      await ayse.phone.envelopes.next('sos.end');
      await nermin.phone.goTo(AT.bazaar);
      await world.pass('1 h');
      await soon(async () => assert.equal(await stateOf(ayse, nermin), 'paused'));
      for (const person of [ayse, mehmet]) near((await person.locates(nermin)).point, AT.grove); // the last they saw during the SOS
      hides(await ayse.get(`/members/${nermin.id}/history?day=${world.today()}`), AT.bazaar);
    });
  }

  also('Stopped, and somebody is left out of the silent SOS: for them she stays "paused" all the time', async ({ household, world }) => {
    const { ayse, mehmet, nermin } = await household(FAMILY);
    await chooses(nermin, mehmet);
    await nermin.phone.goTo(AT.kuzguncuk);
    await nermin.phone.pause();
    await soon(async () => assert.equal(await stateOf(ayse, nermin), 'paused'));
    ayse.phone.envelopes.clear();
    await nermin.phone.sos({ kind: 'silent' });
    await mehmet.phone.envelopes.next('sos.start');
    for (const minutes of [1, 50]) {
      await world.pass(`${minutes} min`);
      assert.equal(await stateOf(ayse, nermin), 'paused');
    }
    await ayse.phone.envelopes.none();
    await nermin.phone.safe();
    await mehmet.phone.envelopes.next('sos.end');
    for (const person of [ayse, mehmet]) await soon(async () => assert.equal(await stateOf(person, nermin), 'paused'));
  });

  also('The admin removes the chosen sister while a silent SOS runs, then the owner deletes the family: the sister keeps it to the end', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await chooses(zeynep, nermin); // here the "sister" is her grandmother
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    const alert = await nermin.phone.envelopes.next('sos.start');
    for (const [spot, happens] of [
      [AT.library, () => ayse.delete(`/members/${nermin.id}`)],
      [AT.park, () => ayse.app.delete(`/families/${ayse.fid}`)],
    ]) {
      await happens();
      zeynep.phone.put(spot);
      await soon(async () => near((await sosOf(nermin, id))?.point, spot), { within: '11 s' });
      for (const person of [ayse, mehmet]) assert.equal(await sosOf(person, id), undefined);
    }
    await nermin.phone.press(alert, 'Geliyorum');
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.coming.includes(nermin.id), { within: '15 s', what: 'that somebody is coming' });
    await zeynep.phone.safe();
    await nermin.phone.envelopes.next('sos.end');
  });

  also('Two phones lie on one night table, both without a fresh position: the one next to the danger gets the silent SOS without a sound', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await world.until('22:00');
    for (const person of [zeynep, mehmet]) await person.phone.goTo(AT.home);
    await nermin.phone.goTo(AT.kuzguncuk);
    await world.until('03:00');
    await zeynep.phone.sos({ kind: 'silent' });
    assert.equal((await mehmet.phone.envelopes.next('sos.start')).data.quiet, true);
    await mehmet.phone.alarms.none();
    await nermin.phone.alarms.next('sos.start');
    await ayse.phone.alarms.next('sos.start'); // nobody knows where she is, so she is not close by
  }, { within: '3 min' });
});
