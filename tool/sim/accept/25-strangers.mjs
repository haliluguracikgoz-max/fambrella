import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { feature } from '../lib/accept.mjs';
import { distance, shift } from '../lib/geo.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, PLACES, hides, ids, near, prescribe, running, soon, sosOf, talkOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

/** Every call of a family that stands in the documents: `PATCH /places/:id`. The family itself has an empty path. */
function documented() {
  const calls = new Set();
  for (const name of ['core', 'features']) {
    const text = readFileSync(new URL(`../../../docs/api/${name}.md`, import.meta.url), 'utf8').replace(/^```[^]*?^```/gm, '');
    for (const [, code] of text.matchAll(/`([^`\n]+)`/g)) {
      const [, methods, path] = /^((?:GET|POST|PUT|PATCH|DELETE)(?:\/(?:GET|POST|PUT|PATCH|DELETE))*) (…?\/[^\s?]*)/.exec(code) ?? [];
      if (!path || /^\/(me|auth|v1|invites|notifications|families$|dev|device|customers)\b/.test(path)) continue; // `customers` is at RevenueCat
      for (const method of methods.split('/')) calls.add(`${method} ${path.replace(/^(\/families\/:fid|…)/, '')}`);
    }
  }
  return calls;
}

/** A family with one of everything. */
async function furnished({ household, world }) {
  const people = await household(FAMILY);
  const { ayse, mehmet, zeynep } = people;
  await zeynep.app.consent('health');
  await zeynep.phone.goTo(AT.school);
  const place = await ayse.make('/places', PLACES.school);
  const med = await prescribe(zeynep, zeynep, { name: 'Ventolin', stock: { left: 20, perDose: 1 } });
  const [dose] = await zeynep.list(`/doses?memberId=${zeynep.id}&from=${world.today(1)}&to=${world.today(1)}`);
  await zeynep.put('/mood', { day: world.today(), level: 4, note: 'Güneşli' });
  const trip = await zeynep.make('/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(mehmet) });
  const timer = await zeynep.make('/timers', { minutes: 60, note: 'Yürüyorum', alertIds: ids(mehmet) });
  const { items: [question] } = await ayse.make('/checkins', { memberIds: ids(zeynep) });
  const siren = await ayse.make('/sirens', { memberIds: ids(mehmet), message: 'Bak' });
  const event = await ayse.make('/events', { title: 'Tiyatro', kind: 'other', allDay: true, startsAt: world.today(1), endsAt: world.today(1) });
  const [list] = await ayse.list('/lists');
  const item = await ayse.make(`/lists/${list.id}/items`, { text: 'Kömür' });
  const message = await write(zeynep, 'Sürpriz parti');
  const invite = await ayse.invite('adult', { name: 'Teyze' });
  const { id: sos } = await zeynep.phone.sos();
  await soon(async () => assert.ok((await running(mehmet)).length));
  return { ...people, place, med, dose, trip, timer, question, siren, event, list, item, message, invite, sos };
}

/** What somebody would have to send for each call. `[path, body]`; the path has the ids already in it. */
function callsOf(world, { ayse, zeynep, place, med, dose, trip, timer, question, siren, event, list, item, message, invite, sos }) {
  const id = randomUUID();
  const [mid, day] = [zeynep.id, world.today()];
  const settings = { inactivity: { enabled: false, hours: 4, from: '09:00', to: '22:00' }, escalation: { louderMin: 5, closeMin: 10, familyMin: 20 }, battery: { alertPct: 15 }, unreachable: { tellClose: false }, crash: { enabled: false, sensitivity: 'normal' }, siren: { allow: 'nobody' } };
  return {
    'GET ': [''], 'PATCH ': ['', { name: 'Başkasının ailesi' }], 'DELETE ': [''],
    'POST /leave': ['/leave'], 'POST /owner': ['/owner', { memberId: mid }],
    'PATCH /members/:mid': [`/members/${mid}`, { displayName: 'Başkası' }], 'DELETE /members/:mid': [`/members/${mid}`],
    'GET /members/:mid/protection': [`/members/${mid}/protection`],
    'PUT /members/:mid/close-contacts': [`/members/${mid}/close-contacts`, { memberIds: [] }],
    'GET /members/:mid/emergency-contacts': [`/members/${mid}/emergency-contacts`],
    'PUT /members/:mid/emergency-contacts': [`/members/${mid}/emergency-contacts`, { items: [] }],
    'POST /reports': ['/reports', { id, kind: 'member', targetId: mid, reason: 'other' }],
    'GET /invites': ['/invites'], 'POST /invites': ['/invites', { role: 'adult' }], 'DELETE /invites/:id': [`/invites/${invite.id}`],
    'GET /feed': ['/feed'], 'GET /notification-prefs': ['/notification-prefs'],
    'PUT /notification-prefs': ['/notification-prefs', { arrivals: true, battery: true, moods: true, chat: true, calendar: true, lists: true, meds: true, family: true }],
    'GET /locations': ['/locations'], 'GET /shares': ['/shares'], 'PUT /shares': ['/shares', { mode: 'precise' }],
    'PUT /shares/:memberId': [`/shares/${mid}`, { mode: 'precise' }],
    'GET /members/:mid/history': [`/members/${mid}/history?day=${day}`],
    'GET /places': ['/places'], 'POST /places': ['/places', { id, ...PLACES.home }],
    'PATCH /places/:id': [`/places/${place.id}`, { name: 'Başka' }], 'DELETE /places/:id': [`/places/${place.id}`],
    'GET /places/alerts': ['/places/alerts'],
    'PUT /places/:id/alerts': [`/places/${place.id}/alerts`, { items: [{ memberId: mid, onArrive: true, onLeave: true }] }],
    'GET /place-events': [`/place-events?memberId=${mid}`],
    'GET /trips': ['/trips?status=active'], 'GET /trips/:id': [`/trips/${trip.id}`],
    'POST /trips': ['/trips', { id, dest: { placeId: place.id }, followerIds: [mid] }], 'POST /trips/:id/end': [`/trips/${trip.id}/end`],
    'POST /trips/estimate': ['/trips/estimate', { dest: { placeId: place.id } }], 'GET /trips/:id/way': [`/trips/${trip.id}/way`],
    'POST /checkins': ['/checkins', { id, memberIds: [mid] }], 'GET /checkins': ['/checkins?state=open'],
    'GET /checkins/:id': [`/checkins/${question.id}`], 'POST /checkins/:id/settle': [`/checkins/${question.id}/settle`],
    'POST /checkins/:id/answer': [`/checkins/${question.id}/answer`, { answer: 'ok' }], 'POST /checkins/:id/cancel': [`/checkins/${question.id}/cancel`],
    'POST /ok': ['/ok', { id }],
    'GET /members/:mid/safety': [`/members/${mid}/safety`], 'PUT /members/:mid/safety': [`/members/${mid}/safety`, settings],
    'POST /protection/test': ['/protection/test'],
    'GET /timers': ['/timers?status=active'], 'GET /timers/:id': [`/timers/${timer.id}`], 'POST /timers': ['/timers', { id, minutes: 15, note: null, alertIds: [mid] }],
    'POST /timers/:id/extend': [`/timers/${timer.id}/extend`, { minutes: 15 }], 'POST /timers/:id/done': [`/timers/${timer.id}/done`],
    'POST /timers/:id/cancel': [`/timers/${timer.id}/cancel`],
    'POST /sos/:id/respond': [`/sos/${sos}/respond`, { state: 'coming' }],
    'POST /sos/:id/end': [`/sos/${sos}/end`, { reason: 'helped' }],
    'POST /sirens': ['/sirens', { id, memberIds: [mid], message: 'Bak' }], 'GET /sirens': ['/sirens'], 'POST /sirens/:id/stop': [`/sirens/${siren.id}/stop`],
    'GET /members/:mid/silent-sos': [`/members/${mid}/silent-sos`], 'PUT /members/:mid/silent-sos': [`/members/${mid}/silent-sos`, { to: 'family', contacts: 'all' }],
    'GET /meds': [`/meds?memberId=${mid}`], 'POST /meds': ['/meds', { id, memberId: mid, name: 'Zehir', dose: '1', times: ['09:00'], days: { kind: 'daily' } }],
    'PATCH /meds/:id': [`/meds/${med.id}`, { name: 'Zehir' }], 'DELETE /meds/:id': [`/meds/${med.id}`], 'POST /meds/:id/restock': [`/meds/${med.id}/restock`, { id, add: 5 }],
    'GET /doses': [`/doses?memberId=${mid}`], 'POST /doses/:id': [`/doses/${dose.id}`, { state: 'skipped', at: world.iso() }],
    'GET /members/:mid/health-card': [`/members/${mid}/health-card`],
    'PUT /members/:mid/health-card': [`/members/${mid}/health-card`, { bloodType: null, allergies: [], conditions: [], notes: '', birthDate: null, includeMeds: false, showOnLockScreen: false }],
    'GET /conversations': ['/conversations'], 'POST /conversations': ['/conversations', { memberId: mid }],
    'PATCH /conversations/:id': [`/conversations/${talkOf(ayse, zeynep)}`, { muted: true }],
    'GET /conversations/:id/messages': [`/conversations/${ayse.fid}/messages`],
    'POST /conversations/:id/messages': [`/conversations/${ayse.fid}/messages`, { id, kind: 'text', body: 'Merhaba' }],
    'POST /conversations/:id/read': [`/conversations/${ayse.fid}/read`, { messageId: message.id }], 'DELETE /messages/:id': [`/messages/${message.id}`],
    'GET /quick-replies': ['/quick-replies'], 'PUT /quick-replies': ['/quick-replies', { items: ['Tamam'] }], 'POST /media': ['/media', {}],
    'GET /events': [`/events?from=${day}&to=${world.today(7)}`], 'GET /events/:id': [`/events/${event.id}`],
    'POST /events': ['/events', { id, title: 'Tuzak', kind: 'other', allDay: true, startsAt: day, endsAt: day, memberIds: [mid] }],
    'PATCH /events/:id': [`/events/${event.id}`, { title: 'Tuzak' }], 'DELETE /events/:id': [`/events/${event.id}`],
    'GET /lists': ['/lists'], 'POST /lists': ['/lists', { id, kind: 'tasks', title: 'Tuzak' }], 'PATCH /lists/:id': [`/lists/${list.id}`, { title: 'Tuzak' }],
    'DELETE /lists/:id': [`/lists/${list.id}`], 'POST /lists/:id/items': [`/lists/${list.id}/items`, { id, text: 'Tuzak' }],
    'PATCH /lists/:id/items/:itemId': [`/lists/${list.id}/items/${item.id}`, { done: true }], 'DELETE /lists/:id/items/:itemId': [`/lists/${list.id}/items/${item.id}`],
    'POST /lists/:id/clear-done': [`/lists/${list.id}/clear-done`, { itemIds: [item.id] }], 'GET /lists/suggestions': ['/lists/suggestions?kind=shopping'],
    'PUT /mood': ['/mood', { day, level: 1, note: null }], 'DELETE /moods/:day': [`/moods/${day}`], 'GET /moods': [`/moods?from=${day}&to=${day}`],
    'GET /mood-reminder': ['/mood-reminder'], 'PUT /mood-reminder': ['/mood-reminder', { enabled: true, at: '20:00' }], 'GET /today': ['/today'],
  };
}

/** What the family looks like for its owner, without what changes by itself. */
async function photo({ ayse, zeynep }, world) {
  const paths = ['', '/places', '/invites', '/lists', `/events?from=${world.today()}&to=${world.today(7)}`, `/meds?memberId=${zeynep.id}`, `/moods?from=${world.today()}&to=${world.today()}`,
    `/conversations/${ayse.fid}/messages`, '/checkins?state=open', `/members/${zeynep.id}/safety`, '/feed'];
  const answers = [await running(ayse)];
  for (const path of paths) answers.push(await ayse.get(path));
  return JSON.parse(JSON.stringify(answers), (key, value) => (['presence', 'point', 'track', 'lastSeenAt'].includes(key) ? undefined : value));
}

const WORDS = /Zeynep|Ayşe|Mehmet|Yılmaz|Okul|Ventolin|Kütüphane|Tiyatro|Kömür|Sürpriz|Güneşli|Teyze/i;

export default feature(25, 'Strangers, people who left, and what a viewer may not find out', ({ also }) => {
  also('This list knows every call of a family that stands in docs/api', async (stage) => {
    const known = Object.keys(callsOf(stage.world, await furnished(stage)));
    assert.deepEqual([...documented()].filter((call) => !known.includes(call)), []);
  });

  also('A family the caller is not in answers 404 for everything, and nothing in it changes', async (stage) => {
    const things = await furnished(stage);
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    const before = await photo(things, stage.world);
    const wrong = [];
    for (const [call, [path, body]] of Object.entries(callsOf(stage.world, things))) {
      const answer = await elif.app.ask(call.split(' ')[0], `/families/${things.ayse.fid}${path}`, body);
      if (answer.status !== 404 || WORDS.test(JSON.stringify(answer.body))) wrong.push(`${call} → ${answer.status}`);
    }
    assert.deepEqual(wrong, []);
    assert.equal(await sosOf(elif, things.sos), undefined);
    assert.deepEqual(await running(elif), []);
    assert.deepEqual(await photo(things, stage.world), before);
  }, { within: '3 min' });

  also('An id of another family is not found, wherever it stands', async (stage) => {
    const things = await furnished(stage);
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    const before = await photo(things, stage.world);
    const wrong = [];
    for (const [call, [path, body]] of Object.entries(callsOf(stage.world, things))) {
      const names = JSON.stringify([path, body]);
      if (!names.includes(things.zeynep.id) && !/:\w+/.test(call)) continue; // nothing of theirs in it
      if (/:day/.test(call)) continue;
      const answer = await elif.app.ask(call.split(' ')[0], `/families/${elif.fid}${path}`, body);
      const empty = answer.status === 200 && Array.isArray(answer.body?.items) && !answer.body.items.length;
      if (!([400, 403, 404].includes(answer.status) || empty) || WORDS.test(JSON.stringify(answer.body))) wrong.push(`${call} → ${answer.status}`);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual(await photo(things, stage.world), before);
    for (const { phone } of [things.zeynep, things.mehmet]) assert.ok(!JSON.stringify(phone.envelopes.all()).includes('Elif'));
  }, { within: '3 min' });

  also('Without a session every call answers 401, and a device token opens none of them', async (stage) => {
    const things = await furnished(stage);
    const { ayse, zeynep } = things;
    const wrong = [];
    for (const [call, [path, body]] of Object.entries(callsOf(stage.world, things))) {
      const url = `${stage.api}/v1/families/${ayse.fid}${path}`;
      const options = { method: call.split(' ')[0], body: body && JSON.stringify(body), headers: body && { 'content-type': 'application/json' } };
      const nobody = await ayse.network.request(url, options);
      const device = await ayse.network.request(url, { ...options, headers: { ...options.headers, authorization: `Device ${zeynep.phone.token}` } });
      if (nobody.status !== 401 || device.status !== 401) wrong.push(`${call} → ${nobody.status}, ${device.status}`);
    }
    assert.deepEqual(wrong, []);
    for (const path of ['config', 'envelopes']) {
      const { status } = await ayse.app.ask('GET', `/device/${path}`);
      assert.equal(status, 401, `a session opens /device/${path}`);
    }
  }, { within: '3 min' });

  also('What is found by person and not by family, a timer or an SOS, is found only by those it concerns', async (stage) => {
    const { world, api } = stage;
    const { ayse, mehmet, zeynep, nermin } = await stage.household({ ...FAMILY, nermin: 'elder' });
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.make('/timers', { minutes: 15, note: 'Yürüyorum', alertIds: ids(mehmet) });
    const calls = [['GET', ''], ['POST', '/done'], ['POST', '/cancel'], ['POST', '/extend', { minutes: 15 }]];
    const wrong = [];
    const isClosed = async (when, ...people) => {
      for (const person of people) {
        if ((await person.app.get('/me/timers')).items.length) wrong.push(`${when}: ${person.name} finds it in the list`);
        for (const [method, path, body] of calls) {
          const { status } = await person.app.ask(method, `/me/timers/${id}${path}`, body);
          if (status !== 404) wrong.push(`${when}: ${person.name} ${method} ${path} → ${status}`);
        }
      }
      for (const [method, path] of calls) {
        const { status } = await ayse.network.request(`${api}/v1/me/timers/${id}${path}`, { method });
        if (status !== 401) wrong.push(`${when}: nobody ${method} ${path} → ${status}`);
      }
    };
    await isClosed('while it runs', elif, ayse, nermin);
    await world.pass('17.1 min', { step: '1 min' });
    await mehmet.phone.alarms.next('timer.alert');
    await isClosed('after the alert', elif, ayse, nermin);
    for (const [method, path, body] of calls.slice(1)) {
      const { status } = await mehmet.app.ask(method, `/me/timers/${id}${path}`, body);
      if (status !== 404) wrong.push(`whoever is alerted ${method} ${path} → ${status}`);
    }
    assert.deepEqual(wrong, []);
    assert.equal((await zeynep.app.get(`/me/timers/${id}`)).status, 'alerted');

    await zeynep.phone.sos();
    const [sos] = await soon(async () => {
      const found = await running(mehmet);
      assert.ok(found.length);
      return found;
    });
    assert.equal(await sosOf(elif, sos.id), undefined);
    for (const [path, body] of [['respond', { state: 'coming' }], ['end', { reason: 'safe' }]]) {
      assert.equal((await elif.app.ask('POST', `/families/${elif.fid}/sos/${sos.id}/${path}`, body)).status, 404);
    }
  }, { within: '2 min' });

  also('Buttons, receipts and calls of another person\'s phone do nothing', async (stage) => {
    const { ayse, mehmet, zeynep } = await stage.household(FAMILY);
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    await ayse.make('/checkins', { memberIds: ids(zeynep) });
    const { data } = await zeynep.phone.envelopes.next('checkin.ask');
    for (const thief of [elif, mehmet]) {
      const { status } = await thief.phone.ask('POST', '/device/actions', { token: data.helpToken, at: thief.phone.iso() });
      assert.ok(status >= 400, `${thief.name} presses her button: ${status}`);
    }
    await ayse.hearsNothing('checkin');

    const { id } = await zeynep.phone.sos();
    const alert = await mehmet.phone.alarms.next('sos.start');
    for (const thief of [elif, mehmet]) assert.ok((await thief.phone.ask('POST', `/device/sos/${id}/end`, { reason: 'safe' })).status >= 400);
    await elif.phone.ask('POST', '/device/receipts', { items: [{ id: alert.id, state: 'failed', at: elif.phone.iso() }] });
    const asked = await elif.phone.ask('POST', '/device/checkins', { id: randomUUID(), memberIds: ids(ayse) });
    assert.ok(asked.status >= 400 || !asked.body.items.length);
    await sleep('500 ms');
    const [sos] = await running(ayse);
    assert.equal(sos.id, id);
    assert.equal(sos.responses.find(({ memberId }) => memberId === mehmet.id).reached, true);
  });

  also('The live connection tells a stranger nothing, whatever family she names', async (stage) => {
    const { ayse, zeynep } = await stage.household(FAMILY);
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    await elif.screen.open();
    elif.screen.watch(ayse.fid);
    elif.screen.typing(ayse.fid);
    await ayse.screen.open();
    await zeynep.phone.goTo(AT.school);
    await write(zeynep, 'Sürpriz parti');
    await ayse.screen.events.next('chat.message');
    await sleep('1 s');
    assert.deepEqual(elif.screen.events.all(({ type }) => type !== 'ready'), []);
    await ayse.screen.events.none('chat.typing', { during: 0 });
    assert.equal(zeynep.phone.live, null, 'her phone was woken for a stranger');
  });

  also('Whoever was removed gets 404 for everything from that moment, with the old session too, and hears nothing more', async (stage) => {
    const things = await furnished(stage);
    const { ayse, mehmet, zeynep, sos } = things;
    await mehmet.screen.open();
    const [button] = (await mehmet.phone.alarms.next('siren.start')).notify?.actions ?? [];
    await ayse.delete(`/members/${mehmet.id}`);
    await sleep('1 s');
    mehmet.phone.envelopes.clear();
    mehmet.screen.events.clear();
    const wrong = [];
    for (const [call, [path, body]] of Object.entries(callsOf(stage.world, things))) {
      if (path.startsWith('/sos')) continue; // whoever got an SOS keeps it until it is over
      const { status } = await mehmet.app.ask(call.split(' ')[0], `/families/${mehmet.fid}${path}`, body);
      if (status !== 404) wrong.push(`${call} → ${status}`);
    }
    assert.deepEqual(wrong, []);
    if (button?.token) assert.ok((await mehmet.phone.ask('POST', '/device/actions', { token: button.token, at: mehmet.phone.iso() })).status >= 400);
    assert.equal((await sosOf(mehmet, sos))?.id, sos);

    await write(zeynep, 'Artık yok');
    await zeynep.phone.safe();
    await mehmet.phone.envelopes.next('sos.end');
    await stage.settled();
    await sleep('500 ms');
    await mehmet.phone.envelopes.none(({ type }) => type !== 'config.changed', { during: 0 }); // the SOS stood in it until now
    mehmet.phone.envelopes.clear();
    await zeynep.phone.batteryAt(9);
    await mehmet.phone.envelopes.none();
    await mehmet.screen.events.none(({ type }) => type !== 'sos.changed');
    const { summary, tracking } = await mehmet.phone.configured(({ owner }) => !owner.families.length, { what: 'a phone without a family' });
    assert.ok(!JSON.stringify(summary ?? null).includes('Zeynep'));
    assert.equal(tracking.enabled, false);
    hides([await mehmet.app.get('/me'), await mehmet.app.get('/notifications')], AT.school);
  }, { within: '3 min' });

  also('Nobody can bring in the ids of strangers: as followers, contacts, guests, or for a siren', async (stage) => {
    const { ayse, zeynep } = await stage.household(FAMILY);
    const elif = await stage.newcomer('elif');
    await elif.found('Kaya ailesi');
    elif.phone.envelopes.clear();
    const [{ id: list }] = await ayse.list('/lists');
    const place = await ayse.make('/places', PLACES.school);
    const { world } = stage;
    const tries = {
      follower: ['POST', '/trips', { id: randomUUID(), dest: { placeId: place.id }, followerIds: ids(elif) }],
      timer: ['POST', '/timers', { id: randomUUID(), minutes: 15, note: null, alertIds: ids(elif) }],
      question: ['POST', '/checkins', { id: randomUUID(), memberIds: ids(elif) }],
      siren: ['POST', '/sirens', { id: randomUUID(), memberIds: ids(elif), message: 'Bak' }],
      close: ['PUT', `/members/${zeynep.id}/close-contacts`, { memberIds: ids(elif) }],
      silent: ['PUT', `/members/${zeynep.id}/silent-sos`, { to: ids(elif), contacts: 'all' }],
      guest: ['POST', '/events', { id: randomUUID(), title: 'Tuzak', kind: 'other', allDay: true, startsAt: world.today(), endsAt: world.today(), memberIds: ids(elif) }],
      task: ['POST', `/lists/${list}/items`, { id: randomUUID(), text: 'Tuzak', assigneeId: elif.id }],
      alert: ['PUT', `/places/${place.id}/alerts`, { items: [{ memberId: elif.id, onArrive: true, onLeave: true }] }],
      talk: ['POST', '/conversations', { memberId: elif.id }],
      share: ['PUT', `/shares/${elif.id}`, { mode: 'precise' }],
    };
    const wrong = [];
    for (const [what, [method, path, body]] of Object.entries(tries)) {
      const status = await zeynep.tries(method, path, body);
      if (status < 400 || status >= 500) wrong.push(`${what} → ${status}`);
    }
    assert.deepEqual(wrong, []);
    await stage.world.pass('2 min');
    await elif.phone.envelopes.none();
  });

  also('A hidden position stands in no answer, no envelope and no live message, neither exactly nor roughly', async (stage) => {
    const { household, world } = stage;
    const { ayse, mehmet, zeynep, can } = await household({ ...FAMILY, can: 'child' });
    await ayse.make('/places', PLACES.school);
    await zeynep.share(mehmet, 'off');
    await zeynep.share(can, 'approximate');
    for (const { screen, fid } of [mehmet, can, ayse]) {
      await screen.open();
      screen.watch(fid);
    }
    const way = [AT.school, AT.library, AT.park];
    for (const spot of way) {
      await zeynep.phone.goTo(spot);
      await world.pass('3 min', { step: '1 min' });
      await zeynep.phone.goTo(shift(spot, 0, 320), { motion: 'walking' });
      await world.pass('1 min');
    }
    await zeynep.phone.batteryAt(12);
    near((await ayse.locates(zeynep)).point, shift(AT.park, 0, 320));
    for (const person of [mehmet, can]) {
      const answers = [person.phone.envelopes.all(), person.screen.events.all(), await person.phone.fetchConfig(), person.phone.config];
      for (const path of ['', '/locations', '/shares', `/members/${zeynep.id}/history?day=${world.today()}`, `/place-events?memberId=${zeynep.id}`, '/feed', '/today', '/trips?status=active']) {
        answers.push((await person.app.ask('GET', `/families/${person.fid}${path}`)).body);
      }
      const circles = [];
      const theirs = JSON.parse(JSON.stringify(answers), (key, value) => {
        if (value?.approximate) circles.push(value.point);
        return value?.approximate || key === 'geofences' || (value?.name === 'Okul' && 'radiusM' in value) ? undefined : value;
      });
      hides(theirs, ...way, ...way.map((spot) => shift(spot, 0, 320)));
      // The middle of a circle lies near one of these spots in one run of twelve, by chance. It betrays nothing as long as
      // it does not follow her: either it stays where it is, or it is far away.
      assert.equal(circles.length > 0, person === can);
      const apart = circles.map((point) => distance(point, circles[0]));
      assert.ok(circles.every((one) => circles.every((other) => distance(one, other) < 1 || distance(one, other) > 1000)), `the circle goes with her: ${apart.map(Math.round)} m`);
      assert.equal((await person.sees(zeynep)).presence.place, null);
      assert.ok(!(await person.list('/feed')).some(({ type }) => type.startsWith('place.a') && type !== 'place.added'), `${person.name} reads where she arrived`);
    }
  }, { within: '3 min' });
});
