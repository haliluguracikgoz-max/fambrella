import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { Track, distance } from '../lib/geo.mjs';
import { about } from '../lib/people.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, PLACES, ids, prescribe, running, same, soon, sosOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' }; // Ayşe is Zeynep's close contact

/** Exactly one of these arrives, however long one waits. */
async function once(person, match, what) {
  await person.phone.envelopes.next(match, { what: `${person.name}: ${what}` });
  await person.phone.envelopes.none(match, { what: `${person.name}: ${what} once more`, during: '1 s' });
}

const says = (...words) => about(null, words);

export default feature(26, 'Everything twice, and a quiet configuration', ({ also }) => {
  for (const [when, how] of [['after', 'and again after its answer got lost'], ['together', 'over the link and HTTP at the same moment']]) {
    /** Zeynep's phone sends every single call twice from here on. */
    const twice = async ({ household }) => {
      const people = await household(FAMILY);
      await people.zeynep.phone.settled();
      people.zeynep.network.twice = when;
      return people;
    };

    also(`"İyiyim", a question, battery, off and on have one effect when the phone sends them ${how}`, async (stage) => {
      const { world } = stage;
      const { ayse, mehmet, zeynep } = await twice(stage);
      await zeynep.phone.ok();
      for (const person of [ayse, mehmet]) await once(person, says('Zeynep'), 'her "İyiyim"');
      assert.equal((await ayse.list('/feed')).filter(({ type }) => type === 'checkin.ok').length, 1);

      const asked = await zeynep.phone.askHowAreYou(mehmet.id);
      assert.equal(asked.length, 1);
      await once(mehmet, ({ type }) => type === 'checkin.ask', 'her question');
      assert.equal((await zeynep.list('/checkins?state=open')).length, 1);

      await zeynep.phone.batteryAt(14);
      await once(ayse, says('Zeynep', '14'), 'the low battery');
      await zeynep.phone.switchOff();
      await world.pass('5.5 min'); // before that it may be a restart
      await once(ayse, says('Zeynep', '14'), 'the phone that was switched off');
      assert.equal((await ayse.list('/feed')).filter(({ type }) => type === 'phone.off').length, 1);
    });

    also(`An SOS is one SOS when the phone sends everything ${how}`, async (stage) => {
      const { dev } = stage;
      const { ayse, mehmet, zeynep } = await twice(stage);
      await zeynep.phone.goTo(AT.school);
      const { id } = await zeynep.phone.sos();
      for (const person of [ayse, mehmet]) await once(person, 'sos.start', 'the SOS');
      const [sos, ...more] = await running(ayse);
      assert.deepEqual([sos.id, more.length], [id, 0]);
      await zeynep.phone.goTo(AT.library);
      await zeynep.phone.settled();
      const { track } = await sosOf(ayse, id);
      assert.equal(new Set(track.map((point) => JSON.stringify(point))).size, track.length, 'a position stands there twice');
      await zeynep.phone.safe();
      for (const person of [ayse, mehmet]) await once(person, 'sos.end', 'its end');
      const kinds = (await ayse.list('/feed')).map(({ type }) => type);
      same(kinds.filter((kind) => kind.startsWith('sos.')), ['sos.started', 'sos.ended']);
      const subjects = (await dev.mail(ayse.email)).filter(({ kind }) => kind === 'sos').map(({ subject }) => subject);
      assert.deepEqual([subjects.length, new Set(subjects).size], [2, 2], `one mail at the start and one at the end, not ${subjects}`);
    });

    also(`Buttons, arrivals and positions count once when the phone sends them ${how}`, async (stage) => {
      const { world } = stage;
      const { ayse, zeynep } = await twice(stage);
      await zeynep.app.consent('health');
      await world.until('08:30');
      const { id: med } = await prescribe(zeynep, zeynep, { stock: { left: 20, perDose: 1 } });
      await zeynep.phone.configured(({ reminders }) => reminders.length > 0, { what: 'the reminder' });
      await world.until('09:01');
      await zeynep.phone.press(await zeynep.phone.rang.next('dose'), 'Aldım');
      assert.equal((await zeynep.list(`/meds?memberId=${zeynep.id}`)).find(({ id }) => id === med).stock.left, 19);

      const place = await ayse.make('/places', PLACES.school);
      await ayse.put(`/places/${place.id}/alerts`, { items: [{ memberId: zeynep.id, onArrive: true, onLeave: true }] });
      await zeynep.phone.configured(({ geofences }) => geofences.length > 0, { what: 'the fence around the school' });
      await zeynep.phone.goTo(AT.home);
      await zeynep.phone.goTo(AT.school);
      await world.pass('2 min', { step: '30 s' });
      await once(ayse, says('Zeynep', 'Okul'), 'her arrival');
      assert.equal((await ayse.list(`/place-events?memberId=${zeynep.id}`)).length, 1);
      const { points } = await ayse.get(`/members/${zeynep.id}/history?day=${world.today()}`);
      // The phone itself says twice within a moment that she is there: with a position and at the fence.
      const said = ([sec, lat, lng]) => new Set(zeynep.phone.said.filter((one) => Math.abs(one.at / 1000 - sec) <= 1 && distance(one, { lat, lng }) < 3).map(({ at }) => at)).size;
      for (const point of points) {
        const times = points.filter((other) => JSON.stringify(other) === JSON.stringify(point)).length;
        assert.ok(times <= said(point), `a position stands there ${times} times, and the phone told of it ${said(point)} times`);
      }

      await ayse.make('/checkins', { memberIds: ids(zeynep) });
      await zeynep.phone.press(await zeynep.phone.envelopes.next('checkin.ask'), 'Yardım lazım');
      await once(ayse, ({ priority }) => priority === 'critical', '"Yardım lazım"');
      assert.equal(zeynep.phone.emergency, null);
    });
  }

  also('Whatever is made with an id of its own is made once, and the second time answers the same', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await ayse.app.consent('health');
    await ayse.phone.goTo(AT.home);
    const [{ id: list }] = await ayse.list('/lists');
    const day = world.today(1);
    for (const [path, body, count] of [
      ['/places', PLACES.school, '/places'],
      ['/events', { title: 'Tiyatro', kind: 'other', allDay: true, startsAt: day, endsAt: day }, `/events?from=${day}&to=${day}`],
      ['/meds', { memberId: ayse.id, name: 'Demir', dose: '1', times: ['09:00'], days: { kind: 'daily' } }, `/meds?memberId=${ayse.id}`],
      ['/trips', { dest: { name: 'Kütüphane', ...AT.library }, followerIds: ids(mehmet) }, '/trips?status=active'],
      ['/timers', { minutes: 30, note: null, alertIds: ids(mehmet) }, '/timers?status=active'],
      ['/checkins', { memberIds: ids(mehmet) }, '/checkins?state=open'],
      ['/sirens', { memberIds: ids(zeynep), message: 'Bak' }, '/sirens'],
      [`/conversations/${ayse.fid}/messages`, { kind: 'text', body: 'Merhaba' }, `/conversations/${ayse.fid}/messages`],
      ['/lists', { kind: 'shopping', title: 'Pazar' }, null],
      [`/lists/${list}/items`, { text: 'Ekmek' }, null],
    ]) {
      const id = randomUUID();
      const [first, second] = await Promise.all([1, 2].map(() => ayse.post(path, { id, ...body })));
      assert.deepEqual(stable(second), stable(first), path);
      if (count) assert.equal((await ayse.list(count)).length, 1, path);
    }
    await sleep('500 ms');
    assert.equal(zeynep.phone.alarms.all('siren.start').length, 1);
    assert.equal(mehmet.phone.envelopes.all(says('Merhaba')).length, 1);
    assert.equal((await ayse.list('/lists')).find(({ id }) => id === list).items.length, 1);
  });

  also('A family member who walks does not make all phones fetch the configuration again and again', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.home, { motion: 'walking' });
    await world.pass('1 min');
    const fetches = ({ phone }) => phone.calls.filter(({ path }) => path === '/device/config').length;
    const before = [ayse, mehmet, zeynep].map(fetches);
    const versions = [ayse, mehmet, zeynep].map(({ phone }) => phone.config.version);
    const way = new Track([AT.home, AT.school, AT.primary, AT.park, AT.court].map(({ lat, lng }) => [lat, lng]));
    for (let metres = 0; metres < way.length; metres += 1.4 * 45) {
      await zeynep.phone.carry(way.at(metres), { motion: 'walking', speed: 1.4 });
      await world.pass('45 s');
    }
    const minutes = way.length / 1.4 / 60;
    const [hers, his, walker] = [ayse, mehmet, zeynep].map((person, i) => fetches(person) - before[i]);
    const text = `${minutes.toFixed(0)} min on foot: Ayşe fetched it ${hers} times, Mehmet ${his} times, Zeynep ${walker} times`;
    assert.ok(Math.max(hers, his) <= Math.ceil(minutes / 10) + 1 && walker <= 2, text);
    for (const [i, { phone }] of [ayse, mehmet].entries()) assert.ok(phone.config.version - versions[i] <= Math.ceil(minutes / 10) + 1, text);
  }, { within: '3 min' });

  also('A configuration that did not change keeps its version', async ({ household, world }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    await world.pass('1 h');
    const { version } = ayse.phone.config;
    await ayse.phone.fetchConfig();
    await write(zeynep, 'Merhaba'); // a message concerns no configuration
    await world.pass('30 min');
    await ayse.phone.fetchConfig();
    await soon(() => assert.ok(ayse.phone.config.version - version <= 1, `${version} became ${ayse.phone.config.version}`));
  });
});

/** Without what goes on by itself between two answers. */
function stable(value) {
  return JSON.parse(JSON.stringify(value), (key, inner) => (['remainingM', 'etaAt', 'state', 'targets', 'deliveredTo', 'readBy', 'nextStepAt', 'reachable'].includes(key) ? undefined : inner));
}
