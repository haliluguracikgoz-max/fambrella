import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { distance } from '../lib/geo.mjs';
import { ms } from '../lib/time.mjs';
import { AT, hides, near, soon } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'admin', zeynep: 'child' };

export default feature(1, 'Live location, mutual and per person', ({ proves, onPhone, also }) => {
  proves('Every pair of members has its own switch. A and B see each other only while both directions are on. Switching mine off for B also hides B from me, and the app says so before I confirm.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await ayse.phone.goTo(AT.kadikoy);
    await mehmet.phone.goTo(AT.work);
    await zeynep.phone.goTo(AT.school);
    near((await mehmet.locates(ayse)).point, AT.kadikoy);

    await ayse.share(mehmet, 'off');
    const [hers, his] = [await ayse.get('/locations'), await mehmet.get('/locations')];
    hides(hers, AT.work);
    hides(his, AT.kadikoy);
    assert.equal(hers.hidden.find(({ memberId }) => memberId === mehmet.id).reason, 'me');
    assert.equal(his.hidden.find(({ memberId }) => memberId === ayse.id).reason, 'them');
    near((await zeynep.locates(ayse)).point, AT.kadikoy);
    near((await ayse.locates(zeynep)).point, AT.school);
  });

  proves('B sees "Ayşe konumunu kapattı" on Ayşe\'s row. No push is sent for switching off.', async ({ household }) => {
    const { ayse, mehmet } = await household(FAMILY);
    await ayse.phone.goTo(AT.home);
    await mehmet.screen.open();
    await ayse.share(mehmet, 'off');
    await mehmet.screen.events.next('share.changed');
    const { hidden } = await mehmet.get('/locations');
    assert.equal(hidden.find(({ memberId }) => memberId === ayse.id).reason, 'them');
    await mehmet.hearsNothing();
  });

  proves('What was recorded while sharing was off stays hidden, also when it is on again.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await ayse.phone.goTo(AT.home);
    await world.pass('5 min');
    await ayse.share(mehmet, 'off');
    for (const spot of [AT.market, AT.kadikoy]) {
      await ayse.phone.goTo(spot, { motion: 'walking' });
      await world.pass('10 min');
    }
    near((await zeynep.locates(ayse)).point, AT.kadikoy);
    ayse.phone.put(AT.shore, { motion: 'walking' });
    await ayse.share(mehmet, 'precise');
    hides(await mehmet.get('/locations'), AT.market, AT.kadikoy);
    await soon(async () => near((await mehmet.locates(ayse)).point, AT.shore));
    hides(await mehmet.get(`/members/${ayse.id}/history?day=${world.today()}`), AT.market, AT.kadikoy);
  });

  proves('While someone looks at the map, the phones they see report every **5 to 10 s**.', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    await ayse.screen.open();
    ayse.screen.watch(ayse.fid);
    const { data } = await zeynep.phone.envelopes.next('live.start');
    assert.ok(data.intervalSec >= 5 && data.intervalSec <= 10, `every ${data.intervalSec} s`);
    zeynep.phone.put(AT.library, { motion: 'walking' });
    await ayse.screen.events.next(
      ({ type, data: moved }) => type === 'location.updated' && moved.memberId === zeynep.id && distance(moved.point, AT.library) < 30,
      { within: '11 s', what: 'the new position on the map' },
    );
    ayse.screen.watch(ayse.fid, false);
    await soon(() => assert.equal(zeynep.phone.live, null), { within: '10 s' });
  });

  proves('Otherwise a phone reports while moving (about every 45 s or 75 m) and sends a sign of life every **15 min** when still.', async ({ household }) => {
    const { zeynep } = await household(FAMILY);
    const { enabled, movingIntervalSec, movingDistanceM, stillHeartbeatMin, live } = zeynep.phone.config.tracking;
    assert.deepEqual([enabled, movingIntervalSec, movingDistanceM, stillHeartbeatMin, live], [true, 45, 75, 15, null]);
  });

  onPhone('Positions older than 5 minutes show their age.', 'how the app writes it');

  proves('When a phone has been silent for 30 minutes the row says when it was last seen.', async ({ household, world }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    const lost = world.now();
    zeynep.network.lose();
    await world.pass('31 min');
    const { state, lastSeenAt } = (await ayse.sees(zeynep)).presence;
    assert.equal(state, 'ok');
    assert.ok(Math.abs(Date.parse(lastSeenAt) - lost) < 60_000, `${lastSeenAt} instead of ${new Date(lost).toISOString()}`);
  });

  also('Whose phone has a wrong clock, by an hour or a day, is as long ago as everybody else: only the time of the server counts', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, can, nermin } = await household({ ...FAMILY, can: 'child', nermin: 'elder' });
    const wrong = [[mehmet, ms('1 h')], [zeynep, -ms('1 h')], [can, ms('1 d')], [nermin, -ms('1 d')]];
    const everybody = (work) => Promise.all(wrong.map(([person]) => work(person)));
    await world.until('10:00');
    for (const [{ phone }, by] of wrong) {
      phone.skew = by;
      phone.link.close();
      phone.link.open();
      await soon(() => assert.ok(Math.abs(phone.now() - world.now()) < 2_000, 'It has not heard the time yet'));
    }
    const isFrom = (time, moment, whose) => assert.ok(Math.abs(Date.parse(time) - moment) < 60_000, `${whose}: ${time} instead of ${new Date(moment).toISOString()}`);

    await everybody(({ phone }) => phone.goTo(AT.school));
    const atSchool = world.now();
    await everybody(async (person) => {
      isFrom((await ayse.locates(person)).point.at, atSchool, person.name);
      isFrom((await ayse.sees(person)).presence.lastSeenAt, atSchool, person.name);
    });

    // Without internet the phones write down their way. Until it arrives they are where they were an hour ago.
    await everybody(({ phone }) => phone.network.lose());
    await world.pass('40 min');
    await everybody(({ phone }) => phone.goTo(AT.library, { motion: 'walking' }));
    const atLibrary = world.now();
    await world.pass('20 min');
    await everybody(async (person) => {
      const { point } = await ayse.locates(person);
      near(point, AT.school);
      isFrom(point.at, atSchool, person.name);
      assert.equal((await ayse.sees(person)).presence.state, 'unreachable');
    });

    // Then they are at the library, but were seen there 20 minutes ago and not now.
    await everybody(({ phone }) => phone.network.back());
    await everybody(async (person) => {
      await soon(async () => near((await ayse.locates(person)).point, AT.library), { within: '20 s' });
      isFrom((await ayse.locates(person)).point.at, atLibrary, person.name);
      isFrom((await ayse.sees(person)).presence.lastSeenAt, world.now(), person.name);
      const { points } = await ayse.get(`/members/${person.id}/history?day=${world.today()}`);
      isFrom(new Date(points[0][0] * 1000), atSchool, person.name);
      isFrom(new Date(points.at(-1)[0] * 1000), atLibrary, person.name);
    });
  });

  proves('Nobody can switch or lock somebody else\'s sharing.', async ({ household }) => {
    const { mehmet, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    await zeynep.share(mehmet, 'off');
    await mehmet.share(zeynep, 'precise');
    assert.equal(await mehmet.tries('PUT', `/members/${zeynep.id}/shares/${mehmet.id}`, { mode: 'precise' }), 404);
    assert.ok((await mehmet.tries('PUT', `/shares/${mehmet.id}`, { mode: 'precise', memberId: zeynep.id })) >= 400);
    const [towardsMehmet] = (await zeynep.list('/shares')).filter(({ memberId }) => memberId === mehmet.id);
    assert.deepEqual([towardsMehmet.mine.mode, towardsMehmet.visible], ['off', false]);
    hides(await mehmet.get('/locations'), AT.school);
  });

  proves('When a *child* switches it off for an admin or makes it approximate, the admins are told, and the child reads that before confirming; the same when a child joins that way.', async ({ household, newcomer }) => {
    const { ayse, mehmet, zeynep, can } = await household({ ayse: 'owner', mehmet: 'admin', zeynep: 'child', can: 'child' });
    await zeynep.share(can, 'off');
    for (const admin of [ayse, mehmet]) await admin.hearsNothing(null, 'Zeynep');
    await zeynep.share(mehmet, 'approximate');
    for (const admin of [ayse, mehmet]) await admin.hears(null, 'Zeynep');
    await can.hearsNothing(null, 'Zeynep');

    const elif = await newcomer('elif');
    await elif.join((await ayse.invite('child')).code, { mode: ({ id }) => (id === can.id ? 'precise' : 'off') });
    for (const admin of [ayse, mehmet]) {
      await admin.hears(null, 'Elif'); // that she has joined
      await admin.hears(null, 'Elif'); // and that she keeps her position to herself
    }
    await can.hears(null, 'Elif');
    await can.hearsNothing(null, 'Elif');
  });

  proves('Nothing is ever hidden from the person being located: an ongoing notification says that location is shared and with how many people, counting everybody who can see the position now, also approximately or for the length of a trip.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const isSeenBy = (count) => zeynep.phone.configured(({ tracking }) => tracking.viewerCount === count, { what: `${count} viewers` });
    await isSeenBy(2);
    await zeynep.share(ayse, 'off');
    await isSeenBy(1);
    await zeynep.share(ayse, 'approximate');
    await isSeenBy(2);
    await zeynep.share(mehmet, 'off');
    await isSeenBy(1);
    await zeynep.make('/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: [mehmet.id] });
    await isSeenBy(2);
  });
});
