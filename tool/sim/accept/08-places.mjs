import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { Track, shift } from '../lib/geo.mjs';
import { AT, PLACES, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };
const SCHOOL = { ...PLACES.school, radiusM: 150 };

const wants = (listener, place, person, { arrive = true, leave = true } = {}) =>
  listener.put(`/places/${place.id}/alerts`, { items: [{ memberId: person.id, onArrive: arrive, onLeave: leave }] });

/** Ayşe hears when Zeynep comes to school and leaves it, and Zeynep is at home. */
async function schoolDay({ household }) {
  const people = await household(FAMILY);
  const { ayse, zeynep } = people;
  const school = await ayse.make('/places', SCHOOL);
  await wants(ayse, school, zeynep);
  await zeynep.phone.configured(({ geofences }) => geofences.some(({ placeId }) => placeId === school.id), { what: 'the fence around the school' });
  await zeynep.phone.goTo(AT.home);
  return { ...people, school };
}

/** Straight past the school, from 500 m west of it to 500 m east, through its very middle. */
const PAST = new Track([-500, 0, 500].map((east) => shift(AT.school, 0, east)).map(({ lat, lng }) => [lat, lng]));

async function travels(person, world, track, { speed, motion, stopAt = Infinity, stopFor = 0 }) {
  const step = 15;
  let metres = 0;
  for (let waited = 0; metres < track.length;) {
    const stands = metres >= stopAt && waited < stopFor;
    if (stands) waited += step;
    else metres += speed * step;
    await person.phone.carry(track.at(metres), { motion, speed: stands ? 0 : speed, accuracy: 12 });
    await world.pass(`${step} s`);
  }
}

export default feature(8, 'Arrivals and departures', ({ proves }) => {
  proves('Places (home, school, work, other) have a name, a point and a radius (**150 m**, 100 to 1000).', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    const add = (more) => ayse.make('/places', { name: 'Kütüphane', kind: 'other', ...AT.library, ...more });
    assert.equal((await add()).radiusM, 150);
    for (const kind of ['home', 'school', 'work', 'other']) assert.equal((await add({ kind, radiusM: 100 })).kind, kind);
    assert.equal((await add({ radiusM: 1000 })).radiusM, 1000);
    for (const wrong of [{ radiusM: 99 }, { radiusM: 1001 }, { kind: 'pub' }]) await assert.rejects(add(wrong), { status: 400 });
    const { name, lat, lng } = (await zeynep.list('/places'))[0];
    assert.deepEqual([name, lat, lng], ['Kütüphane', AT.library.lat, AT.library.lng]);
  });

  proves('Everyone chooses for themselves whose arrival and departure at which place they want to hear about.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, school } = await schoolDay(stage);
    await wants(ayse, school, zeynep, { leave: false });
    await wants(mehmet, school, zeynep, { arrive: false });
    await zeynep.phone.goTo(AT.school);
    await world.pass('2 min', { step: '30 s' });
    assert.match(wordsOf(await ayse.hears('arrivals', 'Zeynep')), /Okul/);
    await mehmet.hearsNothing('arrivals');
    await world.pass('1 h');
    await zeynep.phone.goTo(AT.home);
    await world.pass('2 min', { step: '30 s' });
    assert.match(wordsOf(await mehmet.hears('arrivals', 'Zeynep')), /Okul/);
    await ayse.hearsNothing('arrivals');
  });

  proves('Told within 2 minutes in normal conditions.', async (stage) => {
    const { world } = stage;
    const { ayse, zeynep } = await schoolDay(stage);
    await zeynep.phone.goTo(AT.school); // walks in and sits down
    await world.pass('2 min', { step: '30 s' });
    await ayse.hears('arrivals', 'Zeynep', 'Okul');
    const { place } = (await ayse.sees(zeynep)).presence;
    assert.equal(place.name, 'Okul');
    const [event] = await ayse.list(`/place-events?memberId=${zeynep.id}`);
    assert.equal(event.kind, 'enter');
    assert.ok(world.now() - Date.parse(event.at) >= 100_000, 'the time says when she came, not when it was clear that she stays');
  });

  proves('Arriving is being inside and staying, so a walk or a bus past the school tells nobody anything.', async (stage) => {
    const { world } = stage;
    const { ayse, zeynep, school } = await schoolDay(stage);
    await travels(zeynep, world, PAST, { motion: 'walking', speed: 1.3 });
    await world.pass('5 min');
    await travels(zeynep, world, PAST.back(), { motion: 'vehicle', speed: 8, stopAt: 495, stopFor: 90 });
    await world.pass('5 min');
    await ayse.hearsNothing('arrivals');
    const events = await ayse.list(`/place-events?memberId=${zeynep.id}`);
    assert.deepEqual(events.filter(({ placeId }) => placeId === school.id), []);
    assert.ok(!(await ayse.list('/feed')).some(({ type }) => type.startsWith('place.arrived') || type.startsWith('place.left')));
  }, { within: '3 min' });

  proves('Jitter at the edge does not cause repeats: leaving needs a clear distance or two fixes in a row.', async (stage) => {
    const { world } = stage;
    const { ayse, zeynep } = await schoolDay(stage);
    const inside = shift(AT.school, 0, 130);
    await zeynep.phone.goTo(inside);
    await world.pass('2 min', { step: '30 s' });
    await ayse.hears('arrivals', 'Zeynep', 'Okul');
    for (let i = 0; i < 4; i++) {
      await zeynep.phone.goTo(shift(AT.school, 0, 165), { accuracy: 30 });
      await world.pass('1 min');
      await zeynep.phone.goTo(inside, { accuracy: 30 });
      await world.pass('4 min', { step: '1 min' });
    }
    await ayse.hearsNothing('arrivals');
    await zeynep.phone.goTo(AT.library, { motion: 'walking' });
    await world.pass('2 min', { step: '30 s' });
    await ayse.hears('arrivals', 'Zeynep', 'Okul');
    await ayse.hearsNothing('arrivals');
  });

  proves('Only exactly visible people can be followed, because an arrival gives the exact position away.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep, school } = await schoolDay(stage);
    await zeynep.share(mehmet, 'approximate');
    await wants(mehmet, school, zeynep); // is kept and stays quiet
    await zeynep.phone.goTo(AT.school);
    await world.pass('2 min', { step: '30 s' });
    await ayse.hears('arrivals', 'Zeynep');
    await mehmet.hearsNothing('arrivals');
    assert.deepEqual(await mehmet.list(`/place-events?memberId=${zeynep.id}`), []);
    assert.equal((await mehmet.sees(zeynep)).presence.place, null);

    await zeynep.share(mehmet, 'precise');
    await mehmet.hearsNothing('arrivals'); // nothing is caught up
    await zeynep.phone.goTo(AT.home);
    await world.pass('2 min', { step: '30 s' });
    await mehmet.hears('arrivals', 'Zeynep', 'Okul');
  });

  proves('On the place everybody can read who hears about their own coming and going.', async (stage) => {
    const { ayse, zeynep, school } = await schoolDay(stage);
    const { aboutMe } = await zeynep.get('/places/alerts');
    assert.deepEqual(aboutMe, [{ placeId: school.id, fromMemberId: ayse.id, onArrive: true, onLeave: true }]);
  });
});
