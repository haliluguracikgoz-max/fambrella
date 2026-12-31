import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { file } from '../lib/app.mjs';
import { AT, PIXEL, PLACES, everythingOf, ids, near, prescribe, recording, rest, same, soon, sosOf, wordsOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'admin', zeynep: 'child', nermin: 'elder' }; // Ayşe is Zeynep's and Nermin's close contact

const stateOf = async (viewer, person) => (await viewer.sees(person)).presence.state;
/** What the server keeps outside of the database for the day on which an old one is put back. */
const markersOf = async (server, kind = '') => (await server.files()).filter(({ name }) => name.startsWith('markers/') && name.includes(`_${kind}`));
/** An old database was put back, and we have run what README.md of the server says. */
async function madeSafe(server, person) {
  await server.script('restored', '--yes');
  await soon(async () => assert.equal((await person.app.ask('GET', '/me')).status, 401), { within: '30 s' });
}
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

  proves('Deletion takes everything away from our server at once: profile, photo, phones, positions, health data, messages and recordings, also from the chats of the others. While an SOS of the person is open it waits for its end. This stays, and nothing else (the website and the store say the same):', async ({ household, somebody, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.app.consent('health');
    await prescribe(zeynep, zeynep, { name: 'Ventolin' });
    await zeynep.put('/mood', { day: world.today(), level: 2, note: 'Yorgunum' });
    await zeynep.app.put('/me/photo', file(PIXEL));
    const photo = (await ayse.sees(zeynep)).avatar.photoUrl;
    const { mediaId } = await zeynep.post('/media', recording());
    await zeynep.make(`/conversations/${zeynep.fid}/messages`, { kind: 'voice', voice: { mediaId, ms: 4000, wave: [3, 9] } });
    await write(zeynep, 'Kapıdayım');
    await write(zeynep, 'Aramızda kalsın', { to: mehmet });
    await zeynep.phone.goTo(AT.library);
    const loads = async (url) => (await ayse.network.request(url, { headers: { authorization: `Bearer ${ayse.app.session.accessToken}` } })).status;
    const hears = async () => (await ayse.app.ask('GET', `/media/${mediaId}`)).status;
    assert.deepEqual([await loads(photo), await hears()], [200, 200]);

    // her SOS goes on, whoever deletes the account, and until then she can be found
    const { id } = await zeynep.phone.sos();
    await ayse.phone.alarms.next('sos.start');
    await zeynep.app.delete('/me', { confirm: true });
    zeynep.phone.put(AT.karakoy);
    await soon(async () => near((await sosOf(ayse, id))?.point, AT.karakoy), { within: '11 s' });
    await zeynep.phone.safe();
    for (const person of [ayse, mehmet, nermin]) await person.phone.envelopes.next('sos.end');
    await world.pass('2 min'); // her phone still hears the answer to "Güvendeyim"

    const words = ['Ventolin', 'Yorgunum', 'Kapıdayım', 'Aramızda', mediaId, zeynep.id, zeynep.email];
    const isGone = (person, seen) => assert.deepEqual(words.filter((word) => JSON.stringify(seen).includes(word)), [], `${person.name} still finds it`);
    for (const person of [ayse, mehmet, nermin]) {
      await soon(async () => isGone(person, await everythingOf(person, world)));
      isGone(person, await person.app.get('/me/export'));
    }
    assert.deepEqual([await loads(photo), await hears()], [404, 404]);
    assert.equal(await sosOf(ayse, id), undefined);
    await soon(() => assert.equal(zeynep.phone.signedOut, true));
    assert.equal((await zeynep.phone.ask('GET', '/device/config')).status, 401);

    const again = somebody('zeynep');
    again.email = zeynep.email;
    await again.signIn();
    const { user, memberships } = await again.app.get('/me');
    assert.notEqual(user.id, zeynep.app.user.id);
    assert.deepEqual([memberships, user.avatar.photoUrl], [[], null]);
    assert.doesNotMatch(JSON.stringify(await again.app.get('/me/export')), /Zeynep|Ventolin|Kapıdayım/);
  }, { within: '2 min' });

  proves('That they have left, with their name: 7 days, in the feed and the notifications of the family, then the entry is gone. Whoever relied on them has to learn who can no longer help, and "somebody has left" would not tell them.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household({ ayse: 'owner', mehmet: 'adult', zeynep: 'admin', nermin: 'elder' });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: ids(zeynep) });
    await zeynep.app.delete('/me', { confirm: true });
    const news = await nermin.hears('family', 'Zeynep');
    assert.match(wordsOf(news), /Ayşe/); // who hears first from now on
    const named = async (person) => [await person.list('/feed'), (await person.app.get('/notifications')).items]
      .map((entries) => entries.filter((entry) => JSON.stringify(entry).includes('Zeynep')).map(({ type }) => type));
    for (const person of [ayse, mehmet, nermin]) assert.deepEqual(await named(person), [['member.left'], ['member.left']], person.name);
    await rest(ayse, mehmet, nermin);
    await world.pass('6 d', { step: '6 d' });
    for (const person of [ayse, mehmet, nermin]) assert.deepEqual(await named(person), [['member.left'], ['member.left']], person.name);
    await world.pass('2 d', { step: '2 d' });
    for (const person of [ayse, mehmet, nermin]) assert.deepEqual(await named(person), [[], []], person.name);
  }, { within: '2 min', alone: true });

  proves('What belongs to the family or to somebody else, without a word about who made it: places, lists, appointments with others, medicines entered for somebody else. Until the family deletes it.', async ({ household, world }) => {
    const { ayse, zeynep, nermin } = await household({ ayse: 'owner', zeynep: 'admin', nermin: 'elder' });
    await nermin.app.consent('health');
    const place = await zeynep.make('/places', PLACES.school);
    const list = await zeynep.make('/lists', { kind: 'shopping', title: 'Pazar' });
    await zeynep.make(`/lists/${list.id}/items`, { text: 'Çaydanlık' });
    const event = await zeynep.make('/events', { title: 'Tiyatro', kind: 'other', allDay: true, startsAt: world.today(1), endsAt: world.today(1), memberIds: ids(zeynep, nermin) });
    const med = await prescribe(zeynep, nermin);
    await zeynep.app.delete('/me', { confirm: true });

    await rest(ayse, nermin);
    await world.pass('10 d', { step: '10 d' });
    const left = {
      place: (await ayse.list('/places')).find(({ id }) => id === place.id),
      list: (await ayse.list('/lists')).find(({ id }) => id === list.id),
      event: await ayse.get(`/events/${event.id}`),
      med: (await nermin.list(`/meds?memberId=${nermin.id}`)).find(({ id }) => id === med.id),
    };
    assert.deepEqual([left.place?.name, left.list?.items[0].text, left.event.title, left.med?.name], [PLACES.school.name, 'Çaydanlık', 'Tiyatro', 'Tansiyon ilacı']);
    assert.deepEqual([left.place.createdBy, left.event.createdBy, left.event.memberIds], [null, null, ids(nermin)]);
    for (const [what, thing] of Object.entries(left)) assert.ok(![zeynep.id, 'Zeynep', zeynep.email].some((word) => JSON.stringify(thing).includes(word)), `${what} still says who made it`);
    await ayse.delete(`/places/${place.id}`);
    assert.equal((await ayse.list('/places')).some(({ id }) => id === place.id), false);
  }, { within: '2 min', alone: true });

  proves('What is about somebody else and names them: what others wrote themselves, whom the phone of somebody else sent an SMS in an SOS, who ended the SOS of a child, who removed somebody. As long as it is kept for that person: 90 days in notifications and for an SOS, a message in the chat until it is deleted.', async ({ household, world }) => {
    const { ayse, zeynep, can, kemal } = await household({ ayse: 'owner', zeynep: 'admin', can: 'child', kemal: 'adult' });
    const question = await write(ayse, 'Zeynep nerede?');
    const { id } = await can.phone.sos();
    await ayse.phone.alarms.next('sos.start');
    await zeynep.post(`/sos/${id}/end`, { reason: 'helped' });
    await ayse.hears(null, 'Can', 'Zeynep');
    await zeynep.delete(`/members/${kemal.id}`);
    await ayse.hears('family', 'Kemal', 'Zeynep');
    await zeynep.app.delete('/me', { confirm: true });

    const told = async () => (await ayse.app.get('/notifications')).items.filter((entry) => JSON.stringify(entry).includes('Zeynep')).map(({ type }) => type).sort();
    const isThere = async () => (await ayse.list(`/conversations/${ayse.fid}/messages`)).some((message) => message.id === question.id);
    await rest(ayse, can, kemal);
    await world.pass('10 d', { step: '10 d' }); // what tells that she has left herself is over by then
    assert.deepEqual([await told(), await isThere(), Boolean(await sosOf(ayse, id))], [['member.left', 'sos.end'], true, true]);
    await world.pass('78 d', { step: '78 d' });
    assert.deepEqual([await told(), Boolean(await sosOf(ayse, id))], [['member.left', 'sos.end'], true]);
    await world.pass('4 d', { step: '4 d' });
    assert.deepEqual([await told(), await isThere(), await sosOf(ayse, id)], [[], true, undefined]);
    await ayse.delete(`/messages/${question.id}`);
    assert.equal(JSON.stringify(await everythingOf(ayse, world)).includes('Zeynep'), false);
  }, { within: '3 min', alone: true });

  proves('What is already on its way to the phone of somebody else, for example that an alarm is over: 5 days at most.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.sos();
    for (const { phone } of [ayse, mehmet, nermin]) await phone.alarms.next('sos.start');
    for (const { phone } of [mehmet, nermin]) await phone.switchOff({ lastWords: false });
    await zeynep.phone.safe();
    await ayse.phone.envelopes.next('sos.end');
    await zeynep.app.delete('/me', { confirm: true });
    await rest(ayse);
    await world.pass('2 d', { step: '2 d' });
    mehmet.phone.switchOn();
    await mehmet.phone.envelopes.next('sos.end', { within: '15 s' });
    await world.pass('4 d', { step: '4 d' });
    nermin.phone.switchOn();
    await nermin.phone.link.diary.next('welcome');
    await nermin.phone.envelopes.none('sos.end');
  }, { within: '2 min', alone: true });

  onPhone('A report to us, without the name of whoever deleted the account, but with the words, the photo or the recording that was reported: until 90 days after we have decided, a year at most. Otherwise whoever is reported could make it disappear.',
    'only we can read a report: "a report outlives the account, but not for ever" in server/src/modules/reports');

  proves('The licence: an id that cannot be turned back into the e-mail, the dates and the ids of the purchases, until a year after its end. What was paid is still there when somebody comes back, and there is no second trial.', async ({ dev, household, somebody, world }) => {
    const { ayse, mehmet } = await household({ ayse: 'owner', mehmet: 'adult' });
    const until = world.later('200 d');
    await dev.licence(mehmet.email, 'active', until);
    const before = await mehmet.app.get('/me/licence');
    // whoever knows an e-mail must not be able to find out which licence belongs to it
    for (const kind of ['md5', 'sha1', 'sha256', 'sha512']) {
      const print = createHash(kind).update(mehmet.email).digest('hex');
      assert.ok(!print.includes(before.licenceId.replaceAll('-', '').toLowerCase().slice(0, 12)), `the licence id is the ${kind} of the e-mail`);
    }
    await mehmet.app.delete('/me', { confirm: true });
    await rest(ayse);
    const comesBack = async () => {
      const again = somebody('mehmet');
      again.email = mehmet.email;
      await again.signIn();
      assert.notEqual(again.app.user.id, mehmet.app.user.id);
      return again;
    };
    await world.pass('10 d', { step: '10 d' });
    const again = await comesBack();
    const now = await again.app.get('/me/licence');
    assert.deepEqual([now.state, now.licenceId, now.until], ['active', before.licenceId, before.until]);
    await again.app.delete('/me', { confirm: true });
    await rest(again);
    await world.pass('300 d', { step: '300 d' });
    const later = await (await comesBack()).app.get('/me/licence');
    assert.deepEqual([later.state, later.licenceId], ['ended', before.licenceId]);
  }, { within: '3 min', alone: true });

  onPhone('The store and RevenueCat keep the purchase by their own rules; a subscription has to be cancelled in the store.', 'it is about the store: the page before the deletion says so');
  onPhone('Backups of the whole database, which nobody reads and which exist only for an accident: up to 30 days.', 'it is about Railway, where the server runs');

  proves('If one is ever used, deleted accounts are deleted again before anybody can get in, nobody sees anybody until each person has chosen it anew, and everybody has to sign in again (`server/README.md`).', async ({ household, reports, server }) => {
    const { ayse, mehmet, kemal } = await household({ ayse: 'owner', mehmet: 'adult', kemal: 'elder' }, { fresh: true });
    await mehmet.phone.goTo(AT.work);
    await soon(async () => near((await ayse.locates(mehmet)).point, AT.work));
    await server.backup();
    await kemal.app.delete('/me', { confirm: true });
    await soon(async () => assert.equal((await markersOf(server, 'deleted')).length, 1));

    reports('an old database was put back');
    await server.putBack();
    const isClosed = async () => {
      for (const { app, phone } of [ayse, mehmet, kemal]) {
        assert.deepEqual([(await app.ask('GET', '/me')).status, (await phone.ask('GET', '/device/config')).status], [503, 503]);
      }
      assert.equal((await kemal.app.ask('POST', '/auth/otp', { email: kemal.email, lang: 'tr' })).status, 503);
    };
    await isClosed();
    assert.match(await server.script('restored'), /accounts deleted 1/);
    await isClosed(); // without --yes nothing happens
    await madeSafe(server, ayse);
    for (const { phone } of [ayse, mehmet, kemal]) await soon(() => assert.equal(phone.signedOut, true), { within: '20 s' });

    for (const person of [ayse, mehmet]) await person.comeBack();
    assert.deepEqual((await ayse.get()).members.filter(({ status }) => status === 'active').map(({ displayName }) => displayName), ['Ayşe', 'Mehmet']);
    await mehmet.phone.goTo(AT.work);
    assert.deepEqual([await ayse.locates(mehmet), await mehmet.locates(ayse)], [undefined, undefined]);
    await ayse.share(mehmet, 'precise');
    assert.equal(await ayse.locates(mehmet), undefined, 'he has not chosen yet');
    await mehmet.share(ayse, 'precise');
    await mehmet.phone.goTo(AT.karakoy);
    await soon(async () => near((await ayse.locates(mehmet)).point, AT.karakoy));

    await kemal.comeBack();
    const { memberships } = await kemal.app.get('/me');
    assert.deepEqual(memberships, [], 'his account is a new one');
  }, { within: '3 min', alone: { today: true } });

  proves('**What makes sure of that**: that an account was deleted or suspended, a family left, a role changed, somebody left out of a silent SOS the consent for health data taken back, or a message or photo removed by us.', async ({ household, reports, server }) => {
    const { ayse, mehmet, zeynep, can, nermin, elif } = await household(
      { ayse: 'owner', mehmet: 'admin', zeynep: 'adult', can: 'adult', nermin: 'elder', elif: 'caregiver' }, { fresh: true },
    );
    await nermin.app.consent('health');
    await prescribe(nermin, nermin);
    await can.app.put('/me/photo', file(PIXEL));
    const bad = await write(can, 'Çok kötü bir söz');
    await server.backup();

    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: ids(mehmet, nermin), contacts: 'all' });
    await nermin.app.consent('health', false);
    await ayse.patch(`/members/${mehmet.id}`, { role: 'adult' });
    await elif.post('/leave');
    const report = async (kind, targetId) => {
      const id = randomUUID();
      await zeynep.post('/reports', { id, kind, targetId, reason: 'harassment' });
      return id;
    };
    await server.script('reports', 'remove', await report('message', bad.id), '--yes');
    await server.script('reports', 'remove', await report('photo', can.id), '--yes');
    await server.script('reports', 'suspend', await report('member', can.id), '--yes');
    for (const [kind, count] of [['leftOut', 1], ['noHealth', 1], ['role', 1], ['left_', 1], ['removed', 2], ['suspended', 1]]) {
      await soon(async () => assert.ok((await markersOf(server, kind)).length >= count, `nothing outside of the database says "${kind}"`));
    }

    reports('an old database was put back');
    await server.putBack();
    await madeSafe(server, ayse);
    for (const person of [ayse, mehmet, zeynep, can, nermin, elif]) await person.comeBack();
    const { members } = await ayse.get();
    const about = (person) => members.find(({ id }) => id === person.id);
    assert.deepEqual([about(mehmet).role, about(elif), about(can).avatar.photoUrl], ['adult', undefined, null]);
    assert.equal((await elif.app.ask('GET', `/families/${ayse.fid}`)).status, 404);
    const message = (await ayse.list(`/conversations/${ayse.fid}/messages`)).find(({ id }) => id === bad.id);
    assert.deepEqual([message.removed, message.body], [true, null]);
    assert.equal(await can.tries('POST', `/conversations/${can.fid}/messages`, { id: randomUUID(), kind: 'text', body: 'Merhaba' }), 403);
    assert.deepEqual(await nermin.list(`/meds?memberId=${nermin.id}`), []);
    await zeynep.phone.configured(({ sos }) => sos, { what: 'who gets her SOS' });
    await zeynep.phone.sos({ kind: 'silent' });
    for (const { phone } of [mehmet, nermin]) await phone.envelopes.next('sos.start');
    for (const { phone } of [ayse, can]) await phone.envelopes.none('sos.start');
    await zeynep.phone.safe();
  }, { within: '4 min', alone: { today: true } });

  proves('Only the moment and random ids, which mean nothing without the database or a backup of it, in a place of its own: 35 days, longer than any backup.', async ({ household, server, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await nermin.app.consent('health', false);
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: ids(mehmet), contacts: 'all' });
    await ayse.patch(`/members/${mehmet.id}`, { role: 'adult' });
    await nermin.post('/leave');
    await mehmet.app.delete('/me', { confirm: true });
    await soon(async () => assert.ok((await markersOf(server)).length >= 5));
    for (const { name, size } of await markersOf(server)) {
      assert.match(name, /^markers\/\d{13}_[a-zA-Z]+_[0-9a-f-]{36}(_([0-9a-f-]{36}|[a-z]+))?$/);
      assert.equal(size, 0, `${name} says more than its name`);
    }
    await rest(ayse, zeynep);
    await world.pass('34 d', { step: '34 d' });
    assert.ok((await markersOf(server)).length >= 5);
    await world.pass('2 d', { step: '1 d' });
    await soon(async () => assert.deepEqual(await markersOf(server), []));
  }, { within: '3 min', alone: true });

  onPhone('**The log of the calls to our server**, which Railway keeps:', 'it is about Railway, where the server runs');
  proves('IP address, path and kind of device, and nothing that says whose they are', async ({ household, world }) => {
    const people = Object.values(await household(FAMILY));
    const [ayse, mehmet, zeynep] = people;
    await zeynep.app.consent('health');
    await prescribe(zeynep, zeynep, { name: 'Ventolin' });
    await ayse.make('/places', PLACES.school);
    await zeynep.phone.goTo(AT.school);
    await write(zeynep, 'Kapıdayım', { to: mehmet });
    await zeynep.make('/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(ayse) });
    await zeynep.phone.sos();
    await zeynep.phone.safe();
    for (const person of people) await everythingOf(person, world);
    const calls = people.flatMap(({ app, phone }) => [...app.seen.map(({ what }) => what), ...phone.calls.map(({ method, path }) => `${method} ${path}`)]);
    assert.ok(calls.length > 100);
    const words = [...people.flatMap(({ name, email, number, app, phone }) => [name, email, email.split('@')[0], number.slice(1), app.session.accessToken, app.session.refreshToken, phone.token]), 'Ventolin', 'Kapıdayım', 'Kütüphane'];
    for (const call of new Set(calls)) {
      const text = decodeURIComponent(call);
      assert.ok(!words.some((word) => text.includes(word)), `${text} says whose it is`);
      assert.doesNotMatch(text, /\d\.\d{3}/, 'a position');
    }
  });
  onPhone(': up to 30 days.', 'Railway deletes it');
  onPhone('The mails we have sent, with the address, at Resend, which sends them for us: 30 days.', 'it is about Resend, which sends our mails');
});
