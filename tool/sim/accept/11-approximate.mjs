import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { distance, shift } from '../lib/geo.mjs';
import { iso, momentOf } from '../lib/time.mjs';
import { AT, hides, near, soon } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

export default feature(11, 'Approximate or timed sharing', ({ proves }) => {
  proves('Per person: exact, approximate or off. Approximate shows a circle with a radius of about 1.5 km that does not move with small changes and is the same for everybody who sees it, so the true point cannot be worked out, not even by comparing.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await zeynep.share(ayse, 'approximate');
    await zeynep.share(mehmet, 'approximate');
    const circles = [];
    for (const [north, east] of [[0, 0], [60, 40], [-90, 80], [120, -60], [0, -140], [70, 70], [-120, -30], [10, 5]]) {
      await zeynep.phone.goTo(shift(AT.school, north, east), { motion: 'walking' });
      await world.pass('3 min');
      const [hers, his] = [await ayse.locates(zeynep), await mehmet.locates(zeynep)];
      assert.deepEqual(hers.point, his.point, 'two viewers see different circles');
      circles.push(hers);
    }
    const [{ point, approximate, radiusM }] = circles;
    assert.equal(approximate, true);
    assert.ok(radiusM >= 1200 && radiusM <= 2000, `${radiusM} m`);
    assert.ok(distance(point, AT.school) <= radiusM, 'she is not in the circle');
    assert.ok(distance(point, AT.school) > 5, 'the middle of the circle is where she is');
    for (const circle of circles) near(circle.point, point, 1);
    assert.deepEqual([point.accuracy, point.speed, point.heading, point.altitude, point.motion, point.source], [radiusM, null, null, null, 'unknown', 'moving']);
    hides(await ayse.get(`/members/${zeynep.id}/history?day=${world.today()}`), AT.school);

    await world.pass('5 min');
    await zeynep.phone.goTo(AT.kuzguncuk);
    const moved = await ayse.locates(zeynep);
    assert.ok(distance(moved.point, AT.kuzguncuk) <= moved.radiusM, 'the circle stayed where she no longer is');

    await zeynep.share(mehmet, 'precise');
    await soon(async () => near((await mehmet.locates(zeynep)).point, AT.kuzguncuk));
    await zeynep.share(mehmet, 'off');
    assert.equal(await mehmet.locates(zeynep), undefined);
  });

  proves('Any of the three can be set for a while: 1 hour, 4 hours, until tonight, or a chosen time, and returns by itself to the earlier setting.', async ({ household, world }) => {
    const { mehmet, zeynep } = await household(FAMILY);
    await world.until('15:00');
    await zeynep.phone.goTo(AT.school);
    const sees = async () => {
      const seen = await mehmet.locates(zeynep);
      return seen ? (seen.approximate ? 'approximate' : 'precise') : 'off';
    };
    const forNow = (mode, until) => zeynep.put(`/shares/${mehmet.id}`, { temp: { mode, until } });

    await forNow('off', world.later('1 h'));
    assert.equal(await sees(), 'off');
    await world.pass('61 min');
    await zeynep.phone.report();
    assert.equal(await sees(), 'precise');

    await zeynep.share(mehmet, 'off');
    await forNow('precise', world.later('4 h'));
    await zeynep.phone.report();
    assert.equal(await sees(), 'precise');
    await world.pass('241 min');
    assert.equal(await sees(), 'off');

    const tonight = momentOf(world.today(1), '00:00', world.zone);
    await forNow('approximate', iso(tonight));
    await zeynep.phone.report({ anyway: true });
    assert.equal(await sees(), 'approximate');
    const { mine } = (await zeynep.list('/shares')).find(({ memberId }) => memberId === mehmet.id);
    assert.deepEqual([mine.mode, mine.temp.mode, Date.parse(mine.temp.until)], ['off', 'approximate', tonight]);
    await world.pass(tonight - world.now() + 60_000);
    assert.equal(await sees(), 'off');
  });
});
