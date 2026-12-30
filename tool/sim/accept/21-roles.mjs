import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { AT, PLACES, ids, prescribe, same, soon, sosOf } from './stage.mjs';

/** One of every role. Ayşe is the close contact of everybody but herself. */
const ALL = { ayse: 'owner', mehmet: 'admin', elif: 'adult', nermin: 'elder', zeynep: 'child', kemal: 'caregiver' };
const EVERYBODY = Object.keys(ALL);

/** For whom this works. Everybody else has to be refused and not merely ignored. */
async function whoMay(people, attempt) {
  const names = [];
  for (const [name, person] of Object.entries(people)) {
    const status = await attempt(person);
    if (status < 400) names.push(name);
    else assert.ok([403, 404, 409].includes(status), `${name} gets ${status}`);
  }
  return names;
}

const contact = () => ({ id: randomUUID(), name: 'Selin', phone: '+905550000008', relation: 'Teyze' });

/** What stands in lists, feed, Bugün, notifications and live messages of somebody, as one text. */
async function everythingOf(person) {
  const paths = ['', '/feed', '/today', '/checkins?state=recent', '/checkins?state=open', '/timers', '/timers?status=active', '/trips?status=active', '/sirens', '/meds', '/doses'];
  const answers = [];
  for (const path of paths) answers.push((await person.app.ask('GET', `/families/${person.fid}${path}`)).body);
  answers.push(await person.app.get('/me/sos'), await person.app.get('/notifications'), person.phone.envelopes.all(), person.screen.events.all(), person.phone.config);
  return JSON.stringify(answers);
}

/** Who finds these words anywhere. */
async function whoFinds(people, words) {
  const names = [];
  for (const [name, person] of Object.entries(people)) if ((await everythingOf(person)).includes(words)) names.push(name);
  return names;
}

export default feature(21, 'Roles and big-button mode', ({ proves, onPhone, explains }) => {
  explains('Roles: *owner*, *admin*, *adult*, *elder*, *child* (shown as "13–17 yaş"; the app is made for people from 13 on), *caregiver*.');
  explains('| owner, admin | adult | elder | child | caregiver |');

  proves('invite, remove, change roles | yes | no | no | no | no', async ({ household }) => {
    const people = await household({ ...ALL, can: 'child' });
    const { can, ...others } = people;
    assert.deepEqual(await whoMay(others, (person) => person.tries('POST', '/invites', { role: 'adult' })), ['ayse', 'mehmet']);
    assert.deepEqual(await whoMay(others, (person) => person.tries('GET', '/invites')), ['ayse', 'mehmet']);
    assert.deepEqual(await whoMay(others, (person) => person.tries('PATCH', `/members/${can.id}`, { role: 'adult' })), ['ayse', 'mehmet']);
    const { elif, nermin, zeynep, kemal, mehmet } = others;
    assert.deepEqual(await whoMay({ elif, nermin, zeynep, kemal }, (person) => person.tries('DELETE', `/members/${can.id}`)), []);
    await mehmet.delete(`/members/${can.id}`);
  });

  proves('edit places | yes | yes | no | no | no', async ({ household }) => {
    const people = await household(ALL);
    const { id } = await people.ayse.make('/places', PLACES.school);
    const may = ['ayse', 'mehmet', 'elif'];
    assert.deepEqual(await whoMay(people, (person) => person.tries('POST', '/places', { id: randomUUID(), ...PLACES.home })), may);
    assert.deepEqual(await whoMay(people, (person) => person.tries('PATCH', `/places/${id}`, { name: `Okul ${person.name}` })), may);
    const { nermin, zeynep, kemal } = people;
    assert.deepEqual(await whoMay({ nermin, zeynep, kemal }, (person) => person.tries('DELETE', `/places/${id}`)), []);
  });

  proves('edit others\' medicines, health card | yes | own only | own only | own only | medicines', async ({ household }) => {
    const people = await household(ALL);
    const { nermin, zeynep } = people;
    await nermin.app.consent('health');
    await zeynep.app.consent('health');
    const med = { name: 'Tansiyon ilacı', dose: '1 tablet', times: ['09:00'], days: { kind: 'daily' } };
    const card = { bloodType: 'A+', allergies: [], conditions: [], notes: null, birthDate: '1954-05-12', includeMeds: false, showOnLockScreen: false };
    const writesFor = (target) => (person) => person.tries('POST', '/meds', { id: randomUUID(), memberId: target.id, ...med });
    assert.deepEqual(await whoMay(people, writesFor(nermin)), ['ayse', 'mehmet', 'nermin', 'kemal']);
    assert.deepEqual(await whoMay(people, writesFor(zeynep)), ['ayse', 'mehmet', 'zeynep', 'kemal']);
    assert.deepEqual(await whoMay(people, (person) => person.tries('PUT', `/members/${nermin.id}/health-card`, card)), ['ayse', 'mehmet', 'nermin']);
  });

  proves('edit others\' safety settings, close and emergency contacts, phone number | of children and elders | own only | own only | own only | emergency contacts of children and elders', async ({ household }) => {
    const people = await household(ALL);
    const { ayse, elif, nermin, zeynep } = people;
    const settings = await ayse.get(`/members/${ayse.id}/safety`);
    const edits = (target) => ({
      safety: (person) => person.tries('PUT', `/members/${target.id}/safety`, settings),
      close: (person) => person.tries('PUT', `/members/${target.id}/close-contacts`, { memberIds: ids(ayse) }),
      emergency: (person) => person.tries('PUT', `/members/${target.id}/emergency-contacts`, { items: [contact()] }),
      phone: (person) => person.tries('PATCH', `/members/${target.id}`, { phone: target.number }),
    });
    for (const [name, target] of [['nermin', nermin], ['zeynep', zeynep]]) {
      const { safety, close, emergency, phone } = edits(target);
      for (const edit of [safety, close, phone]) same(await whoMay(people, edit), ['ayse', 'mehmet', name]);
      same(await whoMay(people, emergency), ['ayse', 'mehmet', 'kemal', name]);
    }
    for (const edit of Object.values(edits(elif))) assert.deepEqual(await whoMay(people, edit), ['elif']);
  });

  proves('siren | yes | yes | yes | not to other children | yes', async ({ household }) => {
    const { can, ...people } = await household({ ...ALL, can: 'child' });
    const rings = (target) => async (person) => {
      if (person === target) return 404;
      const { status, body } = await person.app.ask('POST', `/families/${person.fid}/sirens`, { id: randomUUID(), memberIds: ids(target), message: 'Bak' });
      return status === 200 && body.targets[0].state === 'not_allowed' ? 403 : status;
    };
    assert.deepEqual(await whoMay(people, rings(can)), EVERYBODY.filter((name) => name !== 'zeynep'));
    assert.deepEqual(await whoMay({ zeynep: people.zeynep }, rings(people.elif)), ['zeynep']);
  });

  proves('calendar, lists, chat, check-in, SOS, mood | yes | yes | yes | yes | yes', async ({ household, world }) => {
    const people = await household(ALL);
    for (const person of Object.values(people)) await person.app.consent('health');
    const { id: list } = (await people.ayse.list('/lists'))[0];
    const { ayse, mehmet } = people;
    const things = {
      calendar: (person) => person.tries('POST', '/events', { id: randomUUID(), title: 'Piknik', kind: 'other', allDay: true, startsAt: world.today(2), endsAt: world.today(2) }),
      lists: (person) => person.tries('POST', `/lists/${list}/items`, { id: randomUUID(), text: `Ekmek ${person.name}` }),
      chat: (person) => person.tries('POST', `/conversations/${person.fid}/messages`, { id: randomUUID(), kind: 'text', body: 'Merhaba' }),
      checkIn: (person) => person.tries('POST', '/checkins', { id: randomUUID(), memberIds: ids(person === ayse ? mehmet : ayse) }),
      ok: (person) => person.tries('POST', '/ok', { id: randomUUID() }),
      mood: (person) => person.tries('PUT', '/mood', { day: world.today(), level: 4, note: null }),
    };
    for (const [what, attempt] of Object.entries(things)) assert.deepEqual(await whoMay(people, attempt), EVERYBODY, what);
    for (const { phone } of Object.values(people)) {
      assert.equal((await phone.sos()).told.length, 1);
      await phone.safe();
    }
  });

  proves('The owner cannot be removed or get another role; only handing over changes that.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(ALL);
    assert.equal(await mehmet.tries('DELETE', `/members/${ayse.id}`), 409);
    for (const person of [mehmet, ayse]) assert.equal(await person.tries('PATCH', `/members/${ayse.id}`, { role: 'adult' }), 409);
    assert.equal(await ayse.tries('POST', '/leave'), 409);
    assert.equal(await mehmet.tries('PATCH', `/members/${mehmet.id}`, { role: 'owner' }), 409);
    assert.equal(await mehmet.tries('POST', '/owner', { memberId: mehmet.id }), 403);
    assert.equal(await ayse.tries('POST', '/owner', { memberId: zeynep.id }), 409);
    await ayse.post('/owner', { memberId: mehmet.id });
    const roleOf = async (person) => (await zeynep.sees(person)).role;
    assert.deepEqual([await roleOf(mehmet), await roleOf(ayse)], ['owner', 'admin']);
  });

  proves('*Child* and *elder* give others power over a person, so nobody can be turned into one: the role comes with the invite, where the person reads what it means before joining, or the person chooses it themselves.', async ({ household }) => {
    const { ayse, mehmet, elif } = await household(ALL);
    for (const role of ['child', 'elder']) {
      for (const admin of [ayse, mehmet]) assert.ok((await admin.tries('PATCH', `/members/${elif.id}`, { role })) >= 400);
    }
    assert.equal((await ayse.sees(elif)).role, 'adult');
    await elif.patch(`/members/${elif.id}`, { role: 'elder' });
    assert.equal((await ayse.sees(elif)).role, 'elder');
  });

  proves('An *elder* can take it back alone at any time.', async ({ household }) => {
    const { ayse, nermin } = await household(ALL);
    await nermin.patch(`/members/${nermin.id}`, { role: 'adult' });
    assert.equal((await ayse.sees(nermin)).role, 'adult');
    assert.equal(await ayse.tries('PUT', `/members/${nermin.id}/close-contacts`, { memberIds: ids(ayse) }), 403, 'the power over her is gone');
  });

  proves('A *child* becomes *adult* only through an admin and cannot choose *elder*.', async ({ household }) => {
    const { mehmet, elif, zeynep } = await household(ALL);
    const becomes = (person, role) => person.tries('PATCH', `/members/${zeynep.id}`, { role });
    for (const role of ['adult', 'elder', 'admin', 'caregiver']) assert.ok((await becomes(zeynep, role)) >= 400, role);
    assert.ok((await becomes(elif, 'adult')) >= 400);
    assert.equal((await mehmet.sees(zeynep)).role, 'child');
    assert.equal(await becomes(mehmet, 'adult'), 200);
  });

  proves('What an admin changes for somebody is told to that person, with the admin\'s name.', async ({ household }) => {
    const { mehmet, zeynep, nermin } = await household(ALL);
    await zeynep.setSafety(zeynep, { battery: { alertPct: 20 } });
    await zeynep.hearsNothing();
    await mehmet.setSafety(zeynep, { siren: { allow: 'close' } });
    await zeynep.hears(null, 'Mehmet');
    await mehmet.put(`/members/${nermin.id}/emergency-contacts`, { items: [contact()] });
    await nermin.hears(null, 'Mehmet');
    await mehmet.patch(`/members/${zeynep.id}`, { role: 'adult' });
    await zeynep.hears(null, 'Mehmet');
  });

  explains('Who may *see* what. Everybody else is refused, and finds nothing about it in lists, feed, Bugün and notifications either:');
  explains('| seen by |');

  proves('medicines, doses | the person, admins, caregivers, the person\'s close contacts', async ({ household, world }) => {
    const people = await household(ALL);
    const { elif, nermin } = people;
    await nermin.app.consent('health');
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: ids(elif) });
    await world.until('08:30');
    const { id } = await prescribe(nermin, nermin, { name: 'Beloc', stock: { left: 3, perDose: 1 } });
    await world.until('09:31'); // missed
    const seers = ['ayse', 'mehmet', 'elif', 'nermin', 'kemal'];
    assert.deepEqual(await whoMay(people, (person) => person.tries('PATCH', `/meds/${id}`, { note: 'Tok karnına' })), ['ayse', 'mehmet', 'nermin', 'kemal']);
    assert.deepEqual(await whoFinds(people, 'Beloc'), seers);
  });

  proves('health card | the person, admins, caregivers', async ({ household }) => {
    const people = await household(ALL);
    const { nermin, elif } = people;
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: ids(elif) });
    assert.deepEqual(await whoMay(people, (person) => person.tries('GET', `/members/${nermin.id}/health-card`)), ['ayse', 'mehmet', 'nermin', 'kemal']);
  });

  proves('emergency contacts | the person; of children and elders also admins and caregivers', async ({ household }) => {
    const people = await household(ALL);
    const { zeynep, elif } = people;
    const looks = (target) => (person) => person.tries('GET', `/members/${target.id}/emergency-contacts`);
    assert.deepEqual(await whoMay(people, looks(zeynep)), ['ayse', 'mehmet', 'zeynep', 'kemal']);
    assert.deepEqual(await whoMay(people, looks(elif)), ['elif']);
  });

  proves('safety settings, "Koruma durumu" | the person, admins', async ({ household }) => {
    const people = await household(ALL);
    const { zeynep } = people;
    await zeynep.phone.heartbeat();
    for (const page of ['safety', 'protection']) {
      assert.deepEqual(await whoMay(people, (person) => person.tries('GET', `/members/${zeynep.id}/${page}`)), ['ayse', 'mehmet', 'zeynep'], page);
    }
  });

  proves('trips | the traveller and the followers', async ({ household }) => {
    const people = await household(ALL);
    const { zeynep, elif } = people;
    await zeynep.phone.goTo(AT.home);
    const { id } = await zeynep.make('/trips', { dest: { name: 'Gizli bahçe', ...AT.park }, followerIds: ids(elif) });
    await elif.hears(null, 'Zeynep');
    assert.deepEqual(await whoMay(people, (person) => person.tries('GET', `/trips/${id}`)), ['elif', 'zeynep']);
    assert.deepEqual(await whoFinds(people, 'Gizli bahçe'), ['elif', 'zeynep']);
  });

  proves('safety timers | the person, and once it was alerted the people chosen for it', async ({ household, world }) => {
    const people = await household(ALL);
    const { zeynep, elif } = people;
    await zeynep.make('/timers', { minutes: 15, note: 'Karanlık sokak', alertIds: ids(elif) });
    await world.pass('10 min');
    assert.deepEqual(await whoFinds(people, 'Karanlık sokak'), ['zeynep']);
    await world.pass('7.5 min', { step: '2.5 min' });
    await elif.phone.alarms.next('timer.alert');
    assert.deepEqual(await whoFinds(people, 'Karanlık sokak'), ['elif', 'zeynep']);
  });

  proves('questions | who asked, who was asked, and whoever was told because nobody answered', async ({ household, world }) => {
    const people = await household(ALL);
    const { elif, nermin } = people;
    const { items: [{ id }] } = await elif.make('/checkins', { memberIds: ids(nermin), note: 'Neredesin' });
    assert.deepEqual(await whoFinds(people, id), ['elif', 'nermin']);
    await world.pass('10.2 min', { step: '5.1 min' });
    await people.ayse.hears('checkin', 'Nermin');
    assert.deepEqual(await whoFinds(people, id), ['ayse', 'elif', 'nermin']);
  });

  proves('sirens | the sender and those who were rung', async ({ household }) => {
    const people = await household(ALL);
    const { elif, nermin } = people;
    const { id } = await elif.make('/sirens', { memberIds: ids(nermin), message: 'Kapıyı aç' });
    await nermin.phone.alarms.next('siren.start');
    await nermin.phone.answerSiren();
    await soon(async () => assert.equal((await elif.list('/sirens'))[0].targets[0].state, 'answered'));
    assert.deepEqual(await whoFinds(people, id), ['elif', 'nermin']);
    assert.deepEqual(await whoFinds(people, 'Kapıyı aç'), ['elif', 'nermin']);
  });

  proves('a silent SOS | whoever was meant to get it', async ({ household }) => {
    const people = await household(ALL);
    const { zeynep, elif } = people;
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: ids(elif), contacts: 'all' });
    const { id } = await zeynep.phone.sos({ kind: 'silent' });
    await elif.phone.envelopes.next('sos.start');
    const { ayse, mehmet, nermin, kemal } = people;
    assert.deepEqual(await whoMay({ ayse, mehmet, elif, nermin, kemal }, async ({ app }) => (await app.ask('GET', `/me/sos/${id}`)).status), ['elif']);
    assert.deepEqual(await whoFinds({ ayse, mehmet, elif, nermin, kemal }, id), ['elif']);
  });

  proves('the choice who gets the silent SOS | the person alone', async ({ household }) => {
    const people = await household(ALL);
    const { zeynep } = people;
    assert.deepEqual(await whoMay(people, (person) => person.tries('GET', `/members/${zeynep.id}/silent-sos`)), ['zeynep']);
  });

  proves('SOS, places, calendar, lists, mood, battery and state | the whole family', async ({ household, world }) => {
    const people = await household(ALL);
    const { ayse, elif } = people;
    await elif.app.consent('health');
    await ayse.make('/places', PLACES.school);
    await ayse.make('/events', { title: 'Piknik', kind: 'other', allDay: true, startsAt: world.today(), endsAt: world.today() });
    await ayse.make(`/lists/${(await ayse.list('/lists'))[0].id}/items`, { text: 'Kömür' });
    await elif.put('/mood', { day: world.today(), level: 5, note: 'Harika' });
    await elif.phone.batteryAt(44);
    const { id } = await elif.phone.sos();
    for (const person of Object.values(people)) {
      const today = world.today();
      const seen = JSON.stringify([
        await person.list('/places'), await person.list(`/events?from=${today}&to=${today}`), await person.list('/lists'), await person.list(`/moods?from=${today}&to=${today}`),
      ]);
      for (const word of ['Okul', 'Piknik', 'Kömür', 'Harika']) assert.ok(seen.includes(word), `${person.name} does not find ${word}`);
      const { state, battery } = (await person.sees(elif)).presence;
      assert.deepEqual([state, battery.pct], ['sos', 44]);
      assert.equal((await sosOf(person, id))?.memberId, elif.id);
    }
  });

  onPhone('The big-button mode replaces the whole interface with four to six large tiles.', 'the interface');

  proves('It can be switched on by the person or by an admin for them, and is suggested for *elder*.', async ({ household }) => {
    const people = await household(ALL);
    const { nermin, elif, kemal, zeynep } = people;
    const isSimple = (simple) => nermin.phone.configured(({ owner }) => owner.families[0].simpleMode === simple, { what: `simple mode ${simple}` });
    for (const [person, simpleMode] of [[nermin, true], [people.mehmet, false], [people.ayse, true]]) {
      await person.patch(`/members/${nermin.id}`, { simpleMode });
      await isSimple(simpleMode);
    }
    for (const person of [elif, kemal, zeynep]) assert.equal(await person.tries('PATCH', `/members/${nermin.id}`, { simpleMode: false }), 403);
  });
});
