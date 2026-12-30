import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { journey } from '../family/tracks.mjs';
import { Track, distance } from '../lib/geo.mjs';
import { AT, PLACES, hides, near } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

const dayOf = (viewer, person, day) => viewer.get(`/members/${person.id}/history?day=${day}`);
const sleepWell = { step: '6 h' };
/** Whose phones do not matter: for weeks they would only tell each other that nobody has heard of them. */
const rest = (...people) => Promise.all(people.map(({ phone }) => phone.switchOff()));

/** On foot at 1.4 m/s, with the phone in the pocket. */
async function walk(person, world, way) {
  for (let metres = 0; metres < way.length;) {
    metres += 1.4 * 15;
    await person.phone.carry(way.at(metres), { motion: 'walking', speed: 1.4 });
    await world.pass('15 s');
  }
  await person.phone.goTo(way.at(way.length));
}

/** How far a point is from a line. */
function besides(point, line) {
  const spots = Array.from({ length: Math.ceil(line.length / 5) + 1 }, (_, i) => line.at(i * 5));
  return Math.min(...spots.map((spot) => distance(spot, point)));
}

export default feature(9, 'Location history', ({ proves }) => {
  proves('A day as a line on the map plus a list: stays (place, from, to) and moves (distance, duration, way of moving).', async ({ household, world }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await world.until('08:00');
    const pier = { name: 'İskele', kind: 'other', radiusM: 120, ...AT.kadikoy };
    await ayse.make('/places', PLACES.home);
    await ayse.make('/places', pier);
    await zeynep.phone.goTo(AT.home);
    await world.until('08:30');
    const [{ track: way }] = journey('home', 'kadikoy', 'walk');
    await walk(zeynep, world, way);
    const arrived = world.now();
    await world.pass('3 h');
    const { points, stays, moves } = await dayOf(ayse, zeynep, world.today());

    const line = new Track(points.map(([, lat, lng]) => [lat, lng]));
    for (let metres = 0; metres <= way.length; metres += 20) {
      const off = Math.round(besides(way.at(metres), line));
      // A phone at rest notices the first steps late, and at a place with a name the line rests in its middle: the last
      // position before that lies up to 75 m outside of its edge.
      const limit = metres < 150 || distance(way.at(metres), pier) < pier.radiusM + 50 + 75 ? 90 : 45;
      assert.ok(off < limit, `The line passes ${off} m beside the way she took, ${metres} m after home`);
    }
    assert.deepEqual([...points].sort((a, b) => a[0] - b[0]), points, 'the line is out of order');
    near({ lat: points[0][1], lng: points[0][2] }, AT.home, 60);
    near({ lat: points.at(-1)[1], lng: points.at(-1)[2] }, AT.kadikoy, 60);
    assert.deepEqual(stays.map(({ place }) => place?.name), ['Ev', 'İskele']);
    assert.ok(Math.abs(Date.parse(stays[1].from) - arrived) < 5 * 60_000, // the last 200 m are the pier already
      `${stays[1].from} instead of ${new Date(arrived).toISOString()}`);
    assert.equal(moves.length, 1);
    assert.equal(moves[0].motion, 'walking');
    // What she walks inside the two places belongs to the stays there, so the way between them may be told shorter. Her
    // phone tells where she is only every 75 m, so its first and last position may lie that far outside.
    const [least, most] = [way.length - PLACES.home.radiusM - pier.radiusM - 2 * 75, way.length * 1.2];
    assert.ok(moves[0].distanceM > least && moves[0].distanceM < most, `${moves[0].distanceM} m instead of ${Math.round(way.length)} m`);
    const minutes = (Date.parse(moves[0].to) - Date.parse(moves[0].from)) / 60_000;
    assert.ok(minutes > 15 && minutes < 25, `${minutes} min on the way, she walked for 22`);
  });

  proves('Free plan: today and yesterday, kept 48 h. Paid plan ("Fambrella Plus"): 30 days, and 3 days of grace after it ended. The server enforces it.', async ({ household, world, dev }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await rest(ayse, mehmet);
    await world.until('10:00');
    const first = world.today();
    await zeynep.phone.goTo(AT.school);
    await world.pass('30 min');
    await zeynep.phone.goTo(AT.library);
    const has = async (day) => {
      const { points, limitedByPlan } = await dayOf(ayse, zeynep, day);
      assert.equal(limitedByPlan, !points.length);
      return points.length > 0;
    };
    await world.until('10:00', sleepWell);
    assert.equal(await has(first), true, 'yesterday');
    await world.until('10:00', sleepWell);
    assert.equal(await has(first), false, 'the day before yesterday');

    const { fid } = ayse;
    const until = world.now() + 40 * 86_400_000;
    await dev.plan(fid, 'plus', until);
    const { plan, limits } = await ayse.get('/plan');
    assert.deepEqual([plan, limits.historyDays], ['plus', 30]);
    const second = world.today();
    await zeynep.phone.goTo(AT.park);
    await world.pass('29 d', { step: '1 d' });
    assert.equal(await has(second), true, 'after 29 days');
    await world.pass('2 d', { step: '1 d' });
    assert.equal(await has(second), false, 'after 31 days');

    const third = world.today();
    await zeynep.phone.goTo(AT.school);
    await world.pass(until - world.now() + 2 * 86_400_000, { step: '1 d' }); // two days after the plan has ended
    await dev.plan(fid, 'plus', world.now() + 86_400_000);
    assert.equal(await has(third), true, 'paid again within the three days, nothing is lost');
    await world.pass('5 d', { step: '1 d' });
    await dev.plan(fid, 'plus', world.now() + 86_400_000);
    assert.equal(await has(third), false, 'after the days of grace');
  }, { within: '4 min' });

  proves('Only the last known position stays longer: until there is a newer one, for 30 days at most. It is what a family needs when a phone has been silent for days.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await rest(ayse, mehmet);
    await zeynep.phone.goTo(AT.school);
    await zeynep.phone.switchOff({ lastWords: false });
    const day = world.today();
    await world.pass('10 d', { step: '1 d' });
    near((await ayse.locates(zeynep)).point, AT.school);
    hides(await dayOf(ayse, zeynep, day), AT.school);
    await world.pass('21 d', { step: '1 d' });
    assert.equal(await ayse.locates(zeynep), undefined);
  }, { within: '3 min' });

  proves('You only see the parts of the day during which the person was sharing the exact position with you. These stay visible when they switch it off later.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await world.until('10:00');
    await zeynep.phone.goTo(AT.home);
    await world.pass('1 h');
    await zeynep.share(ayse, 'approximate');
    await zeynep.phone.goTo(AT.park);
    await world.pass('1 h');
    await zeynep.phone.goTo(AT.kadikoy);
    await zeynep.share(ayse, 'precise');
    await world.pass('1 h');
    await zeynep.share(ayse, 'off');
    await zeynep.phone.goTo(AT.court);
    await world.pass('1 h');

    const day = await dayOf(ayse, zeynep, world.today());
    hides(day, AT.park, AT.court);
    for (const [name, spot] of Object.entries({ home: AT.home, kadikoy: AT.kadikoy })) {
      assert.ok(day.points.some(([, lat, lng]) => distance({ lat, lng }, spot) < 50), `the time at "${name}" is missing`);
    }
    assert.ok((await dayOf(mehmet, zeynep, world.today())).points.length > day.points.length);
  });
});
