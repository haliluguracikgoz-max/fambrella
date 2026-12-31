import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, PLACES, ids, near, soon, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' };

/** Zeynep walks from home to the library, and Mehmet follows her. Ayşe is her close contact. */
async function onTheWay({ household, world }, { minutes, off = false, family = FAMILY } = {}) {
  const people = await household(family);
  const { mehmet, zeynep } = people;
  await zeynep.phone.goTo(AT.home);
  if (off) await zeynep.put('/shares', { mode: 'off' });
  const trip = await zeynep.make('/trips', {
    dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(mehmet), ...(minutes && { dueAt: world.later(`${minutes} min`) }),
  });
  await zeynep.phone.configured(({ tracking }) => tracking.enabled, { what: 'that the phone has to report' });
  return { ...people, trip };
}

const tripOf = (person, { id }) => person.get(`/trips/${id}`);
const isAsked = ({ phone }) => phone.envelopes.next('checkin.ask', { what: 'the question whether everything is all right' });

export default feature(12, 'Trips', ({ proves }) => {
  proves('Choose a destination (a place or a point), who follows, and optionally an arrival time.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.goTo(AT.home);
    const school = await ayse.make('/places', PLACES.school);
    const dueAt = world.later('20 min');
    const toPlace = await zeynep.make('/trips', { dest: { placeId: school.id }, followerIds: ids(ayse, mehmet), dueAt });
    assert.deepEqual([toPlace.status, toPlace.dueAt], ['active', dueAt]);
    for (const person of [ayse, mehmet]) {
      await person.hears(null, 'Zeynep', 'Okul');
      assert.equal((await tripOf(person, toPlace)).memberId, zeynep.id);
    }
    assert.equal(await nermin.tries('GET', `/trips/${toPlace.id}`), 404);
    assert.deepEqual(await nermin.list('/trips?status=active'), []);
    await zeynep.post(`/trips/${toPlace.id}/end`);
    const toPoint = await zeynep.make('/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(mehmet) });
    assert.deepEqual([toPoint.dest.name, toPoint.dueAt], ['Kütüphane', null]);
  });

  proves('Followers see the position, remaining distance and expected time, whatever the usual sharing setting, until the trip ends.', async (stage) => {
    const { ayse, mehmet, zeynep, trip } = await onTheWay(stage, { off: true });
    await zeynep.phone.goTo(AT.home, { motion: 'walking', speed: 1.4 });
    near((await mehmet.locates(zeynep)).point, AT.home);
    assert.equal(await ayse.locates(zeynep), undefined, 'she does not follow the trip');
    const before = await tripOf(mehmet, trip);
    assert.ok(before.remainingM > 150 && before.remainingM < 1500, `${before.remainingM} m`);
    assert.ok(before.etaAt);

    const halfway = { lat: (AT.home.lat + AT.library.lat) / 2, lng: (AT.home.lng + AT.library.lng) / 2 };
    await zeynep.phone.goTo(halfway, { motion: 'walking', speed: 1.4 });
    await soon(async () => assert.ok((await tripOf(mehmet, trip)).remainingM < before.remainingM));

    await zeynep.post(`/trips/${trip.id}/end`);
    assert.equal(await mehmet.locates(zeynep), undefined, 'he sees her after the end');
  });

  proves('On arrival the followers are told automatically and the trip ends.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, trip } = await onTheWay(stage);
    mehmet.phone.envelopes.clear();
    await world.pass('4 min');
    await zeynep.phone.goTo(AT.library);
    await world.pass('2 min', { step: '30 s' });
    await mehmet.hears(null, 'Zeynep', 'Kütüphane');
    await ayse.hearsNothing(null, 'Kütüphane');
    const { status, endedAt } = await tripOf(mehmet, trip);
    assert.equal(status, 'arrived');
    assert.ok(endedAt);
  });

  proves('If the person is **15 min** later than the chosen arrival time, or without one than the time expected at the start, they are asked if they are OK, which runs through 6 and ends when they answer or arrive. The followers are the first to hear that there was no answer.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, trip } = await onTheWay(stage, { minutes: 20 });
    mehmet.phone.envelopes.clear();
    await world.pass('34 min', { step: '2 min' });
    await zeynep.phone.envelopes.none('checkin.ask');
    await world.pass('2 min');
    await isAsked(zeynep);
    assert.equal((await tripOf(mehmet, trip)).status, 'late');
    await world.pass('8 min', { step: '4 min' });
    await mehmet.hearsNothing('checkin');
    await world.pass('2 min');
    await mehmet.hears('checkin', 'Zeynep');
    await ayse.hearsNothing('checkin');

    await zeynep.phone.goTo(AT.library);
    await world.pass('2 min', { step: '30 s' });
    await soon(async () => assert.equal((await tripOf(mehmet, trip)).status, 'arrived'));
    await world.pass('15 min');
    await ayse.hearsNothing('checkin', 'Zeynep');
  }, { within: '3 min' });

  proves('It also ends when the traveller is no longer in the family, or none of the followers is, and is told in the same way: nobody goes on believing that somebody sees them, or that they see somebody.', async (stage) => {
    const isTrip = (type, ...words) => ({ type: is, notify }) => is === type && words.every((word) => wordsOf({ notify }).includes(word));
    const { ayse, mehmet, zeynep, trip } = await onTheWay(stage);
    await mehmet.put('/notification-prefs', { family: false }); // then nothing else tells him that she is gone
    for (const { phone } of [mehmet, zeynep]) phone.envelopes.clear();
    await ayse.delete(`/members/${zeynep.id}`);
    await zeynep.phone.envelopes.next(isTrip('trip.own'), { what: 'that nobody sees her any more' });
    await mehmet.phone.envelopes.next(isTrip('trip.news', 'Zeynep'), { what: 'that he does not see her any more' });
    assert.equal((await tripOf(mehmet, trip)).status, 'ended');
    assert.equal(zeynep.phone.config.tracking.enabled, false);

    const second = await onTheWay(stage);
    second.zeynep.phone.envelopes.clear();
    await second.mehmet.post('/leave');
    await second.zeynep.phone.envelopes.next(isTrip('trip.own'), { what: 'that nobody sees her any more' });
    assert.deepEqual([(await tripOf(second.zeynep, second.trip)).endedBy], ['nobody']);
  });

  proves('they are asked if they are OK, which runs through 6', async (stage) => {
    const { world } = stage;
    const isLoud = ({ notify }) => notify?.channel === 'checkin';
    const { ayse, mehmet, zeynep, nermin } = await onTheWay(stage, { minutes: 20, family: { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'admin' } });
    await world.pass('36 min', { step: '2 min' });
    await isAsked(zeynep);
    ayse.network.lose();
    await world.pass('20 min', { step: '5 min' });
    await world.pass('21 s');
    await nermin.phone.alarms.next(isLoud, { what: 'the loud question, because the close contact cannot be reached' });
    await mehmet.phone.alarms.none(isLoud);
  }, { within: '3 min' });

  proves('**3 h** after the chosen or first expected arrival a trip ends by itself, and traveller and followers are told.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep, trip } = await onTheWay(stage, { minutes: 20 });
    await world.pass('40 min');
    await zeynep.phone.press(await isAsked(zeynep), 'İyiyim');
    await world.pass('2.6 h');
    assert.equal((await tripOf(mehmet, trip)).status, 'late');
    for (const { phone } of [mehmet, zeynep]) phone.envelopes.clear();
    await world.pass('6 min');
    await mehmet.hears(null, 'Zeynep', 'kapandı');
    await zeynep.hears(null, 'kapandı');
    assert.equal((await tripOf(mehmet, trip)).status, 'ended');
    assert.deepEqual(await mehmet.list('/trips?status=active'), []);
  });
});
