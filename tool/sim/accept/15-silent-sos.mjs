import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { distance, shift } from '../lib/geo.mjs';
import { AT, SELIN, ids, knows, near, prescribe, running, same, soon, sosOf, wordsOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' };

const chooses = (person, to, contacts = 'all') => person.put(`/members/${person.id}/silent-sos`, { to: ids(...to), contacts });
/** Within a minute. */
const isAbout = (at, wanted) => assert.ok(Math.abs(Date.parse(at) - Date.parse(wanted)) < 60_000, `${at} and not ${wanted}`);
const gets = ({ name, phone }) => phone.envelopes.next('sos.start', { what: `${name}: the silent SOS` });

export default feature(15, 'Silent SOS', ({ proves, onPhone, explains, also }) => {
  onPhone('Starts from the emergency sheet, a quick-settings tile, the watch, or holding the app icon.', 'four ways to press it');
  onPhone('The phone of the person in danger makes no sound, no vibration and shows nothing that gives it away.', 'the quiet phone');

  proves('Until it is over nothing that makes a sound reaches this phone, its ringer is silent as far as Android allows, and its ongoing notification stays as it was.', async ({ household, world, settled }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.app.consent('health');
    await prescribe(zeynep, zeynep, { times: ['12:00', '15:00', '18:00', '21:00'] });
    await chooses(zeynep, [ayse, mehmet]);
    const viewers = zeynep.phone.config.tracking.viewerCount;
    const before = [...zeynep.phone.shown.keys()];
    await zeynep.phone.sos({ kind: 'silent' });
    await write(ayse, 'Neredesin?', { to: zeynep });
    assert.equal(await ayse.tries('POST', '/checkins', { id: randomUUID(), memberIds: ids(zeynep) }), 409, 'Ayşe knows about it and reads why');
    await nermin.make('/checkins', { memberIds: ids(zeynep) }); // she does not know, and for her nothing is unusual
    const { targets } = await mehmet.make('/sirens', { memberIds: ids(zeynep), message: 'Aç' });
    assert.equal(targets[0].state, 'not_allowed', 'Mehmet knows about it and reads why');
    await ayse.make('/events', { title: 'Diş hekimi', kind: 'appointment', allDay: false, startsAt: world.later('61 min'), endsAt: world.later('2 h'), memberIds: ids(zeynep) });
    await world.pass('30 min');
    await settled();
    // every envelope that should not have come would now lie in `betrayals`, which the frame looks at
    assert.deepEqual([...zeynep.phone.shown.keys()], before);
    await zeynep.phone.fetchConfig();
    assert.equal(zeynep.phone.config.tracking.viewerCount, viewers);

    await zeynep.phone.safe();
    await zeynep.hears('chat', 'Neredesin?');
  });

  proves('The family sees "Arama, mesaj atma" and only then the position.', async ({ household }) => {
    const { zeynep, ...others } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    await zeynep.phone.sos({ kind: 'silent' });
    for (const person of Object.values(others)) {
      const alert = await gets(person);
      assert.match(wordsOf(alert), /Arama, mesaj atma/i);
      assert.equal(alert.data.phone, null);
      near(alert.data.point, AT.school);
      assert.ok(!person.phone.buttons(alert).some(({ kind }) => kind === 'dial'), 'there is a button to call');
    }
  });

  proves('Phones of the family within about 200 m make no sound and light up nothing, because the danger may stand next to them too: until they are unlocked they only say "Sana bir mesaj var", without a name, and the page behind it says everything.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    await mehmet.phone.goTo(shift(AT.school, 100, 60));
    await ayse.phone.goTo(shift(AT.school, 300, 250));
    await zeynep.phone.sos({ kind: 'silent' });
    const words = { title: 'Fambrella', body: 'Sana bir mesaj var', sound: 'none' };
    const alert = await gets(mehmet);
    assert.equal(alert.data.quiet, true);
    assert.deepEqual(alert.data.neutral, words);
    assert.match(wordsOf(alert), /Arama, mesaj atma/i, 'what the page behind it says');
    await mehmet.phone.alarms.none();
    for (const { phone } of [ayse, nermin]) assert.equal((await phone.alarms.next('sos.start')).data.quiet, false);
    const { data } = await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.complete, { within: '15 s', what: 'who was reached' });
    same(data.reached, ids(ayse, nermin), 'a quiet phone does not count as reached');
    same(data.quiet, ids(mehmet));
    await zeynep.phone.safe();
    assert.deepEqual((await mehmet.phone.envelopes.next('sos.end')).data.neutral, words);
  });

  proves('If after 3 min no other phone has rung and nobody has looked, theirs sound like for any message, and once more after 10 min.', async ({ household, world }) => {
    const { mehmet, zeynep } = await household(FAMILY);
    await chooses(zeynep, [mehmet]);
    await zeynep.phone.goTo(AT.school);
    await mehmet.phone.goTo(shift(AT.school, 100, 60));
    await zeynep.phone.sos({ kind: 'silent' });
    const sounds = ({ type, data }) => type === 'sos.start' && data.neutral?.sound === 'default';
    await world.pass('2.5 min', { step: '30 s' });
    await mehmet.phone.envelopes.none(sounds);
    await world.pass('1 min', { step: '30 s' });
    await mehmet.phone.envelopes.next(sounds, { what: 'an ordinary sound after 3 minutes' });
    await world.pass('7 min', { step: '1 min' });
    await mehmet.phone.envelopes.next(sounds, { what: 'and the last one after 10' });
    await world.pass('20 min', { step: '5 min' });
    await mehmet.phone.envelopes.none(sounds);
    await mehmet.phone.alarms.none();
  });

  onPhone('The person reads on the page that ends it who is near and was only told silently.', 'the page in the app');

  explains('The danger can come from somebody in the family.');

  proves('So everyone can choose who gets their silent SOS: **the whole family** or chosen people; emergency contacts from outside the family are included unless taken off.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await knows(zeynep, SELIN);
    const { to, contacts } = await zeynep.get(`/members/${zeynep.id}/silent-sos`);
    assert.deepEqual([to, contacts], ['family', 'all']);
    const numbers = () => zeynep.phone.config.sos.silentSmsRecipients.map(({ phone }) => phone);
    await zeynep.phone.configured(() => numbers().length === 4, { what: 'all numbers' });

    await chooses(zeynep, [mehmet]);
    await zeynep.phone.configured(() => numbers().length === 2, { what: 'the numbers of the chosen ones' });
    same(numbers(), [mehmet.number, SELIN.phone]);
    await zeynep.phone.sos({ kind: 'silent' });
    await gets(mehmet);
    for (const { phone } of [ayse, nermin]) await phone.envelopes.none();
    await zeynep.phone.safe();

    await chooses(zeynep, [mehmet], []);
    await zeynep.phone.configured(() => numbers().length === 1, { what: 'the number of Mehmet alone' });
  });

  proves('Only the person can see or change this choice, no admin can, and nothing hints that there is one.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const path = `/members/${zeynep.id}/silent-sos`;
    const looks = async () => {
      const answers = [];
      for (const { app, fid } of [ayse, mehmet]) {
        answers.push(await app.ask('GET', `/families/${fid}${path}`), await app.ask('PUT', `/families/${fid}${path}`, { to: 'family', contacts: 'all' }));
      }
      return answers.map(({ status, body }) => ({ status, body }));
    };
    const before = await looks();
    assert.deepEqual(before.map(({ status }) => status), [403, 403, 403, 403]);
    for (const { phone } of [ayse, mehmet]) phone.envelopes.clear();
    await chooses(zeynep, [mehmet]);
    assert.deepEqual(await looks(), before);
    for (const { phone } of [ayse, mehmet]) await phone.envelopes.none();
    assert.deepEqual((await zeynep.get(path)).to, ids(mehmet));
  });

  proves('Whoever was left out, in any of the person\'s families, finds no trace of the SOS, for them the phone looks as if it had lost its connection, and it looks the same on every other device the person is signed in on, because that may be in the wrong hands; whoever gets it sees who else did and that nobody else may hear of it.', async ({ household, newcomer, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    const here = { fid: ayse.fid, id: ayse.id };
    await chooses(zeynep, [mehmet, nermin]);
    const elif = await newcomer('elif');
    await elif.found('Kaya ailesi');
    for (const person of [ayse, zeynep]) await person.join((await elif.invite('adult')).code); // both belong to a second family
    const there = { fid: ayse.fid, id: ayse.id };
    await zeynep.phone.goTo(AT.school);
    ayse.phone.envelopes.clear();

    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    await zeynep.phone.goTo(AT.library);
    for (const person of [mehmet, nermin, elif]) {
      const alert = await gets(person);
      assert.match(wordsOf(alert), /yalnızca|kimseye/i, 'that nobody else may hear of it');
    }
    const [{ responses }] = await running(mehmet);
    same(responses.map(({ memberId }) => memberId), ids(mehmet, nermin), 'only himself and the others who are meant to get it');

    await ayse.phone.envelopes.none();
    assert.equal(await sosOf(ayse, id), undefined);
    assert.deepEqual(await running(ayse), []);
    for (const home of [here, there]) {
      Object.assign(ayse, home);
      const seen = await ayse.list('/locations');
      for (const { point } of seen) near(point, AT.school);
    }
    await world.pass('46 min', { step: '11.5 min' });
    Object.assign(ayse, here);
    const { members } = await ayse.get();
    assert.equal(members.find(({ displayName }) => displayName === 'Zeynep').presence.state, 'unreachable');
  });

  /** What her own tablet at home says about her, whoever is holding it. */
  const onTablet = async (zeynep, tablet, world) => {
    const [get, me] = [(path) => tablet.app.get(`/families/${zeynep.fid}${path}`), zeynep.id];
    const { items } = await get('/locations');
    const { points } = await get(`/members/${me}/history?day=${world.today()}`);
    const { items: devices } = await tablet.app.get('/me/devices');
    return {
      point: items.find(({ memberId }) => memberId === me)?.point ?? null,
      way: points.map(([, lat, lng]) => ({ lat, lng })),
      presence: (await get('')).members.find(({ id }) => id === me).presence,
      seenAt: Date.parse(devices.find(({ kind }) => kind === 'phone').lastSeenAt),
      all: JSON.stringify([await tablet.app.get('/me/sos'), await get('/feed'), await get('/today'), tablet.screen.events.all(), tablet.phone.envelopes.all()]),
    };
  };
  const wasAt = (way, spot) => way.some((point) => distance(point, spot) < 150);

  proves('and it looks the same on every other device the person is signed in on, because that may be in the wrong hands;', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await chooses(zeynep, [mehmet]);
    const tablet = await zeynep.signIn({ kind: 'tablet', model: 'Galaxy Tab' });
    await zeynep.phone.goTo(AT.school);
    await soon(async () => near((await onTablet(zeynep, tablet, world)).point, AT.school));
    const began = world.now();
    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    await gets(mehmet);
    await world.pass('2 min');
    await zeynep.phone.goTo(AT.library);
    await soon(async () => near((await sosOf(mehmet, id)).point, AT.library), { within: '11 s' });

    const during = await onTablet(zeynep, tablet, world);
    near(during.point, AT.school);
    assert.ok(!wasAt(during.way, AT.library), 'the history leads after her');
    assert.ok(during.seenAt <= began + 60_000, `her phone was seen at ${new Date(during.seenAt).toISOString()}`);
    await world.pass('46 min', { step: '11.5 min' });
    assert.equal((await onTablet(zeynep, tablet, world)).presence.state, 'unreachable');

    // She is at the park when it ends. That may be seen from then on, but not that she was at the library before.
    await zeynep.phone.goTo(AT.park);
    await soon(async () => near((await sosOf(mehmet, id)).point, AT.park), { within: '11 s' });
    await zeynep.phone.safe();
    await world.pass('2 min');
    await zeynep.phone.goTo(AT.park);
    await soon(async () => near((await onTablet(zeynep, tablet, world)).point, AT.park), { within: '20 s' });
    const after = await onTablet(zeynep, tablet, world);
    assert.ok(!wasAt(after.way, AT.library), 'afterwards the history shows where she was');
    for (const { all } of [during, after]) assert.ok(!all.includes(id) && !/"sos/.test(all), 'something on the tablet tells of an SOS');
    assert.equal((await ayse.locates(zeynep)).point.lat, after.point.lat, 'Ayşe and the tablet see the same');
  }, { within: '2 min' });

  also('Nobody is left out: her other devices show a day like any other, because a gap would be a trace too', async ({ household, world }) => {
    const { mehmet, zeynep } = await household(FAMILY);
    const tablet = await zeynep.signIn({ kind: 'tablet', model: 'Galaxy Tab' });
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    await gets(mehmet);
    await world.pass('2 min');
    await zeynep.phone.goTo(AT.library);
    await soon(async () => near((await onTablet(zeynep, tablet, world)).point, AT.library), { within: '20 s' });
    const { all, presence } = await onTablet(zeynep, tablet, world);
    assert.notEqual(presence.state, 'sos');
    assert.ok(!all.includes(id) && !/"sos/.test(all), 'something on the tablet tells of an SOS');
  });

  onPhone('The page of this choice and the end of a silent SOS ask for the phone\'s own lock.', 'the lock');

  proves('On a phone the person signed in on less than 7 days ago the page stays closed and says the same to everybody, whether they have chosen or not, because somebody who reads their e-mails could have signed in there. The choice itself goes on.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await chooses(zeynep, [mehmet]);
    await world.pass('10 min');
    const answers = [];
    for (const person of [zeynep, nermin]) {
      const { app } = await person.signIn({ kind: 'phone', model: 'Pixel 6' });
      const page = `/families/${person.fid}/members/${person.id}/silent-sos`;
      for (const [how, body] of [['GET'], ['PUT', { to: 'family', contacts: 'all' }], ['PUT', { to: [], contacts: [] }]]) {
        const answer = await app.ask(how, page, body);
        assert.equal(answer.status, 403);
        answers.push(answer.body.error.message);
      }
      const { silentSosFrom } = await app.get('/me');
      isAbout(silentSosFrom, world.later('7 d'));
    }
    assert.match(answers[0], /yeni giriş/);
    // The time until which it stays closed is that of each sign-in.
    assert.equal(new Set(answers.map((words) => words.replace(/\d+/g, '0'))).size, 1);
    same((await zeynep.get(`/members/${zeynep.id}/silent-sos`)).to, ids(mehmet));

    await zeynep.phone.sos({ kind: 'silent' });
    await gets(mehmet);
    for (const { phone } of [ayse, nermin]) await phone.envelopes.none('sos.start');
  });

  proves('A loud SOS always goes to everyone.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await chooses(zeynep, [mehmet]);
    await zeynep.phone.sos();
    await ayse.phone.alarms.next('sos.start');
    await zeynep.phone.safe();
    await ayse.phone.envelopes.next('sos.end');
    ayse.phone.envelopes.clear();

    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    await world.pass('5 min');
    await ayse.phone.envelopes.none();
    await zeynep.phone.goTo(AT.library);
    const loud = world.now();
    await zeynep.phone.makeLoud();
    const alert = await ayse.phone.alarms.next('sos.start');
    assert.ok(Date.parse(alert.data.startedAt) >= loud - 5000, 'she can tell that it had been silent before');
    await soon(async () => {
      const { startedAt, track } = await sosOf(ayse, id);
      assert.ok(Date.parse(startedAt) >= loud - 5000);
      assert.ok(!JSON.stringify(track).includes(String(AT.school.lat)), 'the way from before is in the track');
    });
  });
});
