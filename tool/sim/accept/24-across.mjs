import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { AT, PLACES, ids, near, prescribe, same, soon, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'admin', zeynep: 'child', nermin: 'elder' }; // Ayşe is Zeynep's and Nermin's close contact

const stateOf = async (viewer, person) => (await viewer.sees(person)).presence.state;
const kinds = async (person) => (await person.list('/feed')).map(({ type }) => type);

export default feature(24, 'Across all features', ({ proves, onPhone }) => {
  proves('**Bugün** gathers today\'s doses, appointments, due tasks, running trips and timers.', async ({ household, world }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.app.consent('health');
    await world.until('08:00');
    const today = world.today();
    await prescribe(zeynep, zeynep, { name: 'Ventolin' });
    await ayse.make('/events', { title: 'Tiyatro', kind: 'other', allDay: true, startsAt: today, endsAt: today });
    const tasks = (await ayse.list('/lists')).find(({ kind }) => kind === 'tasks');
    await ayse.make(`/lists/${tasks.id}/items`, { text: 'Çiçekleri sula', assigneeId: zeynep.id, dueAt: today });
    await zeynep.phone.goTo(AT.home);
    await zeynep.make('/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(ayse) });
    await zeynep.make('/timers', { minutes: 30, note: 'Yürüyorum', alertIds: ids(ayse) });
    await zeynep.put('/mood', { day: today, level: 4, note: null });
    const { day, doses, events, tasks: due, trips, timers, myMood } = await zeynep.get('/today');
    assert.deepEqual([day, doses.length, events.length, due.length, trips.length, timers.length, myMood.level], [today, 1, 1, 1, 1, 1, 4]);
    const hers = await ayse.get('/today');
    assert.deepEqual([hers.doses.length, hers.events.length, hers.tasks.length, hers.timers.length, hers.myMood], [0, 1, 0, 0, null]);
  });

  proves('**Akış** (feed) lists what happened in the family, limited to what each person may see.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await ayse.make('/places', PLACES.school);
    await zeynep.share(nermin, 'approximate');
    await zeynep.phone.configured(({ geofences }) => geofences.length > 0, { what: 'the fence around the school' });
    await zeynep.phone.goTo(AT.home); // from somewhere else, otherwise it is no arrival
    await world.pass('1 min');
    await zeynep.phone.goTo(AT.school);
    await world.pass('3 min', { step: '30 s' });
    await zeynep.phone.sos();
    await zeynep.phone.safe();
    await soon(async () => assert.ok((await kinds(mehmet)).includes('sos.ended')));
    for (const person of [ayse, mehmet]) {
      const seen = await kinds(person);
      for (const kind of ['member.joined', 'place.added', 'place.arrived', 'sos.started', 'sos.ended']) assert.ok(seen.includes(kind), `${person.name} misses ${kind}`);
    }
    const hers = await kinds(nermin);
    assert.ok(hers.includes('sos.started') && !hers.includes('place.arrived'));
    const times = (await ayse.list('/feed')).map(({ at }) => at);
    assert.deepEqual([...times].sort().reverse(), times, 'newest first');
  });

  proves('**Koruma durumu** shows whether this phone can really do its job (running without battery limits and connected to the family, location in the background, notifications, exact alarms, siren over silent mode, full-screen alerts, not put to sleep when it is not opened for months, SMS), with one tap to fix each. Admins see it for members too, because a siren that cannot ring is worse than none.', async ({ household }) => {
    const { mehmet, zeynep } = await household(FAMILY);
    const page = async (person) => person.get(`/members/${zeynep.id}/protection`);
    zeynep.phone.guards.backgroundLocation = 'missing';
    zeynep.phone.guards.sms = 'unavailable';
    await zeynep.phone.heartbeat();
    for (const person of [zeynep, mehmet]) {
      const { guards, link } = await page(person);
      same(Object.keys(guards), ['notifications', 'location', 'backgroundLocation', 'exactAlarm', 'fullScreen', 'silentOverride', 'battery', 'sms', 'unused']);
      assert.deepEqual([guards.backgroundLocation, guards.sms, guards.silentOverride, link.connected], ['missing', 'unavailable', 'ok', true]);
    }
    zeynep.phone.link.close();
    await soon(async () => assert.equal((await page(mehmet)).link.connected, false));
  });

  proves('`POST /protection/test` (204) sends the caller\'s own phones a real message through the link, so that "Koruma durumu" can show that the whole way works', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    const before = zeynep.phone.deliveries.length;
    await zeynep.post('/protection/test');
    await soon(() => assert.ok(zeynep.phone.deliveries.slice(before).some(({ via }) => via === 'link'), 'nothing came through the link'));
    await ayse.phone.envelopes.none();
  });

  proves('**Korumayı durdur**: at the end of "Koruma durumu", which the ongoing notification opens, the person can stop, after the phone\'s own lock, the connection, location and everything else on this phone until they switch it on again.', async ({ household, world, settled }) => {
    const { ayse, mehmet } = await household(FAMILY);
    await mehmet.phone.goTo(AT.work);
    await mehmet.phone.pause();
    await soon(async () => assert.equal(await stateOf(ayse, mehmet), 'paused'));
    await mehmet.phone.goTo(AT.karakoy);
    await world.pass('3 h');
    await settled();
    near((await ayse.locates(mehmet)).point, AT.work);
    assert.equal(await stateOf(ayse, mehmet), 'paused', 'and not "unreachable"');
    const { targets } = await ayse.make('/sirens', { memberIds: ids(mehmet), message: 'Bak' });
    assert.equal(targets[0].state, 'unreachable');
    await mehmet.phone.resume();
    await soon(async () => assert.equal(await stateOf(ayse, mehmet), 'ok'));
  });

  onPhone('They read what then no longer works and who is told.', 'the page');

  proves('The family sees "Koruma kapalı" in the person\'s line and nobody is alarmed, except that the close contacts are told while inactivity (6) is on for the person, because that watch has ended.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await nermin.phone.pause();
    await soon(async () => assert.equal(await stateOf(zeynep, nermin), 'paused'));
    for (const person of [ayse, mehmet, zeynep]) await person.hearsNothing();
    await nermin.phone.resume();
    await nermin.setSafety(nermin, { inactivity: { enabled: true } });
    await nermin.phone.pause();
    await ayse.hears(null, 'Nermin');
    for (const person of [mehmet, zeynep]) await person.hearsNothing();
  });

  proves('Reminders of one\'s own still ring.', async ({ household, world }) => {
    const { zeynep } = await household(FAMILY);
    await zeynep.app.consent('health');
    await world.until('08:30');
    await prescribe(zeynep, zeynep);
    await zeynep.phone.configured(({ reminders }) => reminders.length > 0, { what: 'the reminder' });
    await zeynep.phone.pause();
    await world.until('09:01');
    await zeynep.phone.press(await zeynep.phone.rang.next('dose'), 'Aldım');
    const [{ state }] = await zeynep.list(`/doses?memberId=${zeynep.id}&from=${world.today()}&to=${world.today()}`);
    assert.equal(state, 'taken');
  });

  proves('An SOS works all the same, and when it is over the protection is stopped again, so that nobody\'s position comes back without their doing.', async ({ household }) => {
    const { ayse, mehmet } = await household(FAMILY);
    await mehmet.phone.goTo(AT.work);
    await mehmet.phone.pause();
    mehmet.phone.put(AT.karakoy);
    await mehmet.phone.sos();
    near((await ayse.phone.alarms.next('sos.start')).data.point, AT.karakoy);
    assert.equal(await stateOf(ayse, mehmet), 'sos');
    await mehmet.phone.safe();
    await ayse.phone.envelopes.next('sos.end');
    await mehmet.phone.goTo(AT.kadikoy);
    await soon(async () => assert.equal(await stateOf(ayse, mehmet), 'paused'));
    near((await ayse.locates(mehmet)).point, AT.karakoy); // where he was during the SOS stays readable, and nothing new comes
  });

  proves('When a *child* stops it, the admins are told, as with sharing.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.pause();
    for (const person of [ayse, mehmet]) await person.hears(null, 'Zeynep');
    await nermin.hearsNothing();
  });

  onPhone('**Permissions** are asked for one by one, each in its place, and whoever refuses can still use everything that works without it. Directly before Android\'s **first** question about the position comes one screen of our own with two steps, first the position while the app is used, then the background: it says that Fambrella collects the location, also when the app is closed or not in use, names every feature that uses it, and contains nothing else. Its wording is binding (`PLAY.md` 5.1); the other texts in `PLAY.md` 5 stand directly before the question they belong to.', 'the first start');

  proves('**Health data** (medicines, health card, mood) is stored only after the person said yes to exactly that, once, on a screen of its own. When somebody else enters it for them, their own phone asks, and a no deletes it.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const med = { memberId: zeynep.id, name: 'Ventolin', dose: '1 puf', times: ['09:00'], days: { kind: 'daily' } };
    const card = { bloodType: 'A+', allergies: [], conditions: [], notes: null, birthDate: null, includeMeds: false, showOnLockScreen: false };
    const refused = { status: 409, details: { consent: 'health' } };
    await assert.rejects(zeynep.make('/meds', med), refused);
    await assert.rejects(zeynep.put(`/members/${zeynep.id}/health-card`, card), refused);
    await assert.rejects(zeynep.put('/mood', { day: world.today(), level: 3, note: null }), refused);

    await ayse.make('/meds', med);
    const asked = await zeynep.phone.envelopes.next(({ notify }) => notify?.link?.startsWith('/consent/health'), { what: 'the question whether we may store it' });
    assert.match(`${asked.notify.title} ${asked.notify.body}`, /Ayşe/);
    assert.equal((await ayse.list(`/meds?memberId=${zeynep.id}`))[0].waiting, true);
    assert.deepEqual(await mehmet.list(`/meds?memberId=${zeynep.id}`), [], 'only the one who entered it sees it');
    await zeynep.app.consent('health', false);
    assert.deepEqual(await ayse.list(`/meds?memberId=${zeynep.id}`), []);
    await ayse.hears(null, 'Zeynep');

    await ayse.make('/meds', med);
    await zeynep.app.consent('health');
    assert.equal((await mehmet.list(`/meds?memberId=${zeynep.id}`))[0].waiting, false);
  });

  proves('Notification choices per kind; SOS, sirens, questions and safety timers cannot be switched off.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const choices = await ayse.get('/notification-prefs');
    same(Object.keys(choices), ['arrivals', 'battery', 'moods', 'chat', 'calendar', 'lists', 'meds', 'family']);
    await ayse.put('/notification-prefs', Object.fromEntries(Object.keys(choices).map((kind) => [kind, false])));
    await write(zeynep, 'Merhaba');
    await mehmet.hears('chat', 'Merhaba');
    await zeynep.phone.batteryAt(12);
    await ayse.hearsNothing();
    await zeynep.make('/sirens', { memberIds: ids(ayse), message: 'Bak' });
    await ayse.phone.alarms.next('siren.start');
    await zeynep.make('/checkins', { memberIds: ids(ayse) });
    await ayse.phone.envelopes.next('checkin.ask');
    await zeynep.phone.sos();
    await ayse.phone.alarms.next('sos.start');
  });

  proves('Export of one\'s data and deletion of the account, inside the app; deletion also from the website without the app. An owner whose family has other members is offered both ways out in the same flow: handing it over or deleting it.', async ({ household, dev, somebody }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await zeynep.app.consent('health');
    await prescribe(zeynep, zeynep, { name: 'Ventolin' });
    await write(zeynep, 'Kapıdayım');
    const mine = JSON.stringify(await zeynep.app.get('/me/export'));
    for (const word of [zeynep.email, 'Ventolin', 'Kapıdayım']) assert.ok(mine.includes(word), `${word} is not in the export`);
    assert.ok(!mine.includes(ayse.email));

    await zeynep.app.delete('/me', { confirm: true });
    assert.equal((await ayse.get()).members.some(({ displayName }) => displayName === 'Zeynep'), false);
    await soon(() => assert.equal(zeynep.phone.signedOut, true));

    const blocked = await ayse.app.ask('DELETE', '/me', { confirm: true });
    assert.deepEqual([blocked.status, blocked.body.error.details.families], [409, [{ id: ayse.fid, name: 'Yılmaz ailesi' }]]);
    await ayse.post('/owner', { memberId: mehmet.id });
    await ayse.app.delete('/me', { confirm: true });

    // Mehmet deletes his on the website, and the family goes along
    const website = somebody('kemal').pickUp().app;
    const before = (await dev.mail(mehmet.email)).map(({ at }) => at);
    await website.askForCode(mehmet.email);
    const code = await dev.code(mehmet.email, before);
    const remove = (more) => website.ask('POST', '/auth/delete', { email: mehmet.email, code, ...more });
    assert.equal((await remove()).status, 409);
    assert.equal((await remove({ families: 'delete' })).status, 204);
    assert.equal((await mehmet.app.ask('GET', '/me')).status, 401);
    const nobody = `${randomUUID()}@example.com`;
    await website.askForCode(nobody);
    assert.equal((await website.ask('POST', '/auth/delete', { email: nobody, code: await dev.code(nobody) })).status, 204);
  });
});
