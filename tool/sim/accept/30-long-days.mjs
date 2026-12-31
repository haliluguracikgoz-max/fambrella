// Evenings on which everything comes together, as in a real family: what no single feature has to answer for. The diary says
// for every step what each person reads and hears, and that it is nothing else.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { sleep } from '../lib/time.mjs';
import { diary } from './diary.mjs';
import { AT, PLACES, SELIN, everythingOf, ids, knows, near, prescribe, running, soon, sosOf, write } from './stage.mjs';

/** Somebody who is in two families looks at the other one for a moment. */
async function inside(person, place, work) {
  const { fid, id } = person;
  Object.assign(person, place);
  try {
    return await work();
  } finally {
    Object.assign(person, { fid, id });
  }
}

export default feature(30, 'Long days', ({ also }) => {
  also('Grandmother falls in the evening. Her phone is at 12 %, her daughter is on a flight and her son has not paid: somebody comes all the same, and nobody is woken by what is over', async ({ household, dev, run, world }) => {
    // Nermin lives alone and has the big buttons. Ayşe is her daughter, Mehmet her son, Zeynep her granddaughter of 15, Elif looks after her.
    const people = await household({ ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder', elif: 'caregiver' });
    const { ayse, mehmet, zeynep, nermin, elif } = people;
    await world.until('08:30');
    await nermin.app.consent('health');
    await ayse.patch(`/members/${nermin.id}`, { simpleMode: true });
    await nermin.setSafety(nermin, { inactivity: { enabled: true } });
    await knows(nermin, SELIN);
    await prescribe(ayse, nermin, { times: ['19:00'] });
    await nermin.phone.goTo(AT.kuzguncuk);
    await nermin.phone.configured(({ owner, reminders, inactivity }) => owner.families[0].simpleMode && reminders.length && inactivity.enabled, { what: 'big buttons, medicine and the watch' });
    for (const time of ['11:00', '13:50']) {
      await world.until(time);
      await nermin.phone.use('app');
    }
    const now = diary(run, people);

    await world.until('14:30');
    await dev.licence(mehmet.email, 'ended');
    await now('Mehmet has not paid', {
      ayse: ['member.off: Mehmet'], zeynep: ['member.off: Mehmet'], nermin: ['member.off: Mehmet'], elif: ['member.off: Mehmet'],
      mehmet: ['licence.ended'],
    });

    await world.until('15:00');
    ayse.network.lose();
    await world.until('16:00');
    await nermin.phone.batteryAt(12);
    await now('Ayşe is in the air, and the phone of Nermin is at 12 %');

    // Nermin falls at five. The last sign of her is from ten to two.
    await world.until('17:51');
    await now('Four hours without a sign: the phone asks Nermin', { nermin: ['checkin.ask: iyi misin'] });
    await world.pass('5 min');
    await now('It asks louder', { nermin: ['! checkin.ask: iyi misin'] });
    await world.pass('5 min');
    await world.pass('25 s');
    await now('Her close contact is Ayşe, who cannot be reached, so the family hears it', {
      zeynep: ['checkin.unanswered: Nermin'], elif: ['checkin.unanswered: Nermin'], mehmet: ['checkin.unanswered: Nermin'],
    });
    await world.pass('10 min');
    await world.pass('21 s');
    await now('Twenty minutes after the first question. Ayşe cannot be woken, so Elif is, who looks after Nermin', {
      zeynep: ['checkin.unanswered: Nermin + hâlâ'], mehmet: ['checkin.unanswered: Nermin + hâlâ'],
      elif: ['checkin.unanswered: Nermin + hâlâ', '! checkin.unanswered: Nermin + hâlâ + Ayşe'],
    });

    await zeynep.make('/sirens', { memberIds: ids(nermin), message: 'Babaanne, iyi misin?' });
    await now('Zeynep sounds a siren', { nermin: ['! siren.start'] });
    await nermin.phone.answerSiren();
    await now('Nermin reaches the phone', { zeynep: ['siren.answered: Nermin'] });
    const { id } = await nermin.phone.sos();
    await now('She holds the red button', { zeynep: ['! sos.start: Nermin + not bilinmiyor'], elif: ['! sos.start: Nermin + not bilinmiyor'], mehmet: ['! sos.start: Nermin + not bilinmiyor'] });
    near((await sosOf(mehmet, id)).point, AT.kuzguncuk);
    await world.pass('25 s');
    await soon(() => assert.deepEqual(nermin.phone.sms.map(({ to }) => to), [ayse.number]));
    await mehmet.phone.press(mehmet.phone.envelopes.all('sos.start')[0], 'Geliyorum');
    await now('Mehmet is coming');
    await soon(() => assert.deepEqual(nermin.phone.emergency.reach?.coming, [mehmet.id]), { within: '15 s' });

    for (const wait of ['35 s', '2 min']) {
      await world.pass(wait);
      await now('It rings again for whoever has not looked yet, and says where she is', { zeynep: ['! sos.start: Nermin + not bilinmiyor'], elif: ['! sos.start: Nermin + not bilinmiyor'] });
    }
    await world.pass('7 min');
    nermin.phone.battery = { pct: 1, charging: false };
    await nermin.phone.switchOff();
    await now('Her phone is empty', {});
    for (const person of [mehmet, zeynep, elif]) near((await sosOf(person, id)).point, AT.kuzguncuk);

    await world.until('19:31');
    await now('Half an hour after the medicine that no phone could remind her of');
    await world.until('19:40');
    nermin.phone.battery = { pct: 5, charging: true };
    nermin.phone.switchOn();
    await now('Mehmet is there and plugs it in', {});
    await nermin.phone.safe();
    await now('She is all right', { zeynep: ['sos.end: Nermin'], elif: ['sos.end: Nermin'], mehmet: ['sos.end: Nermin'] });
    const [dose] = await nermin.list(`/doses?memberId=${nermin.id}&from=${world.today()}&to=${world.today()}`);
    await nermin.post(`/doses/${dose.id}`, { state: 'taken', at: world.iso() });
    await world.pass('2 min');
    await now('She takes her medicine', {});

    await world.until('21:30');
    ayse.network.back();
    await now('Ayşe has landed. She reads how it ended, and nothing rings', {
      ayse: ['sos.end: Nermin güvende', 'dose.taken: Nermin', '? safety.battery: Nermin'], // whether 12 % at four o'clock is still news stands nowhere
    });
    assert.deepEqual(await running(ayse), []);
  }, { within: '8 min' });

  also('A teenager with two families leaves one of them on her way, with a timer running and a question open: the family she left learns that and nothing more, the other one nothing at all, and an SOS finds those who are left', async ({ household, run, world }) => {
    // Zeynep, 15, lives with her mother Ayşe, her brother Can and her grandfather Kemal. Her father Mehmet and Elif are the other family.
    const { ayse, zeynep, can, kemal } = await household({ ayse: 'owner', zeynep: 'child', can: 'child', kemal: 'elder' });
    const { mehmet, elif } = await household({ mehmet: 'owner', elif: 'adult' }, { name: 'Demir ailesi' });
    const atMothers = { fid: zeynep.fid, id: zeynep.id };
    await zeynep.join((await mehmet.invite('child')).code);
    const atFathers = { fid: zeynep.fid, id: zeynep.id };
    Object.assign(zeynep, atMothers);
    for (const person of [mehmet, elif]) await person.share(atFathers, 'precise');
    const library = await ayse.make('/places', { ...PLACES.school, name: 'Kütüphane', ...AT.library });
    await world.until('16:00');
    await zeynep.phone.goTo(AT.park);
    await world.pass('2 min');
    const now = diary(run, { ayse, zeynep, can, kemal, mehmet, elif });

    const trip = await zeynep.make('/trips', { dest: { placeId: library.id }, followerIds: ids(ayse), dueAt: world.later('60 min') });
    const timer = await zeynep.make('/timers', { minutes: 45, note: 'Karanlık yol', alertIds: ids(ayse) });
    await now('Zeynep sets out for the library. Her mother may follow her', { ayse: ['trip.news: Zeynep + Kütüphane'], zeynep: ['trip.own: Ayşe + Kütüphane'] });
    await zeynep.phone.goTo(AT.school, { motion: 'walking', speed: 1.4 });
    await soon(async () => near((await ayse.locates(zeynep)).point, AT.school));
    await ayse.make('/checkins', { memberIds: ids(zeynep) });
    await now('Ayşe asks how she is', { zeynep: ['checkin.ask: Ayşe'] });

    await zeynep.post('/leave');
    await now('Zeynep leaves her mother\'s family, and reads that nobody waits for her any more', {
      zeynep: ['timer.over: saya', 'trip.own'], ayse: ['member.left: Zeynep', 'trip.news: Zeynep'], can: ['member.left: Zeynep'], kemal: ['member.left: Zeynep'] });
    assert.equal(await ayse.locates(zeynep), undefined);
    await zeynep.phone.goTo(AT.home, { motion: 'walking', speed: 1.4 });
    const words = [AT.home.lat.toFixed(4), 'Karanlık'];
    for (const person of [ayse, can, kemal]) {
      const seen = JSON.stringify(await everythingOf(person, world));
      for (const word of words) assert.ok(!seen.includes(word), `${person.name} still finds ${word}`);
    }
    for (const person of [mehmet, elif]) {
      near((await person.locates(atFathers)).point, AT.home);
      assert.ok(!JSON.stringify([await person.list('/feed'), await person.get(), await person.list('/trips')]).includes('Kütüphane'));
    }
    await world.pass('25 min');
    await now('Half an hour after the question she has not answered');
    await world.pass('15 min');
    await world.pass('8 min');
    await now('Her timer would have run out', {});
    await world.pass('50 min');
    await now('She would have been late', {});
    for (const [what, id] of [['trips', trip.id], ['timers', timer.id]]) run.told.push(`   ${what} ${JSON.stringify((await ayse.app.ask('GET', `/families/${ayse.fid}/${what}/${id}`)).body).slice(0, 300)}`);

    const { id } = await zeynep.phone.sos();
    await now('She needs help', { mehmet: ['! sos.start: Zeynep'], elif: ['! sos.start: Zeynep'] });
    await world.pass('25 s');
    assert.deepEqual(zeynep.phone.sms, [], 'both phones rang, so nobody gets an SMS, least of all the family she left');
    assert.equal(await sosOf(ayse, id), undefined);
    await zeynep.phone.safe();
    await now('She is all right', { mehmet: ['sos.end: Zeynep'], elif: ['sos.end: Zeynep'] });

    assert.equal((await zeynep.app.ask('POST', '/families', { id: randomUUID(), name: 'Kendi ailem' })).status, 403);
    await write(ayse, 'Zeynep’i çok özledim');
    await now('Ayşe writes to those who are left', { can: ['chat.message: özledim'], kemal: ['chat.message: özledim'] });
    await zeynep.join((await ayse.invite('child')).code, { mode: ({ id: member }) => (member === ayse.id ? 'approximate' : 'precise') });
    await now('She comes back, and her mother sees only roughly where she is', {
      ayse: ['member.joined: Zeynep', 'share.limited: Zeynep'], can: ['member.joined: Zeynep'], kemal: ['member.joined: Zeynep'],
    });
    assert.ok(!JSON.stringify(await everythingOf(zeynep, world)).includes('özledim'), 'she reads what was written while she was away');
    await zeynep.phone.goTo(AT.library);
    await soon(async () => assert.equal((await ayse.locates(zeynep)).approximate, true));
    near((await kemal.locates(zeynep)).point, AT.library);
    await inside(zeynep, atFathers, async () => near((await mehmet.locates(zeynep)).point, AT.library));
    await now('She is at the library', {});
  }, { within: '8 min' });

  also('A phone is left on the bus, somebody else signs in on it, and it comes back like that: nobody ever reads a word about the other family', async ({ household, run, world }) => {
    // Can, 14, loses his phone. Elif finds it; she has a family of her own with her father Kemal.
    const { ayse, mehmet, can } = await household({ ayse: 'owner', mehmet: 'adult', can: 'child' });
    const { elif, kemal } = await household({ elif: 'owner', kemal: 'elder' }, { name: 'Demir ailesi' });
    const school = await ayse.make('/places', PLACES.school);
    await ayse.put(`/places/${school.id}/alerts`, { items: [{ memberId: can.id, onArrive: true, onLeave: true }] });
    await can.phone.configured(({ geofences }) => geofences.length === 1, { what: 'the fence around the school' });
    await world.until('13:00');
    await can.phone.goTo(AT.school);
    await world.pass('5 min');
    const now = diary(run, { ayse, mehmet, can, elif, kemal });
    const [lost] = can.handsets;

    await world.until('15:00');
    await lost.phone.goTo(AT.kadikoy, { motion: 'vehicle', speed: 8 });
    await lost.phone.goTo(AT.uskudar, { motion: 'vehicle', speed: 8 });
    await world.pass('2 min');
    await now('The bus drives away with the phone', { ayse: ['place.event: Can + okuldan çıktı'] });
    const tablet = await can.signIn({ kind: 'tablet', model: 'Galaxy Tab' });
    await now('Can signs in on the tablet at home, and the phone on the bus says so', { can: ['device.added: Galaxy Tab'] });
    await tablet.phone.goTo(AT.home);
    near((await ayse.locates(can)).point, AT.uskudar); // so the family can look for it

    const siren = await ayse.make('/sirens', { memberIds: ids(can), message: 'Telefon nerede?' });
    await now('Ayşe lets it ring', { can: ['! siren.start', '! siren.start'] });
    await tablet.phone.answerSiren();
    await soon(async () => assert.equal((await ayse.list('/sirens')).find((one) => one.id === siren.id).targets[0].state, 'answered'));
    await soon(() => assert.equal(lost.phone.siren, null));
    await now('Can answers on the tablet, it is quiet on the bus, and Ayşe reads it once', { ayse: ['siren.answered: Can'] });

    await lost.phone.sos();
    await now('Somebody on the bus holds the red button', { ayse: ['! sos.start: Can'], mehmet: ['! sos.start: Can'] });
    const [{ id }] = await running(ayse);
    near((await sosOf(ayse, id)).point, AT.uskudar);
    await tablet.app.post(`/families/${can.fid}/sos/${id}/end`, { reason: 'mistake' });
    await now('Can sees it on the tablet and says that it was not him', { ayse: ['sos.end: Can'], mehmet: ['sos.end: Can'] });

    const { items } = await tablet.app.get('/me/devices');
    await tablet.app.delete(`/me/devices/${items.find(({ kind }) => kind === 'phone').id}`);
    await soon(() => assert.equal(lost.phone.signedOut, true));
    await tablet.phone.fetchConfig();
    await tablet.phone.goTo(AT.home);
    await soon(async () => near((await ayse.locates(can)).point, AT.home));
    await now('He takes the phone off his list. From now on the tablet says where he is', {});

    const found = await elif.signIn({ installId: lost.app.device.installId });
    await now('Elif has found it and signs in on it', { elif: ['device.added: Pixel 9'] });
    await kemal.phone.batteryAt(11);
    await write(ayse, 'Can, telefon bulundu mu?');
    await now('The battery of her father is low, and Ayşe writes to her family', {
      elif: ['safety.battery: Kemal', 'safety.battery: Kemal'], can: ['chat.message: bulundu'], mehmet: ['chat.message: bulundu'],
    });
    const isClean = ({ app, phone }, ...others) => {
      const seen = JSON.stringify([phone.config, phone.envelopes.all(), app.seen]);
      for (const { name, id: member, fid } of others) for (const word of [name, member, fid]) assert.ok(!seen.includes(word), `${word} stands on a phone where it has no business`);
    };
    isClean(found, ayse, mehmet, can);

    const again = await can.signIn({ installId: lost.app.device.installId });
    await soon(() => assert.equal(found.phone.signedOut, true));
    assert.equal((await found.app.ask('GET', '/me')).status, 401);
    await now('It is back. Can signs in without looking who still was', { can: ['device.added: Pixel 9'] });
    isClean(again, elif, kemal);
    const [own] = elif.handsets; // for a while the found phone said where she was
    await own.phone.configured(({ tracking }) => tracking.enabled, { what: 'that it says again where Elif is' });
    await own.phone.goTo(AT.library);
    await soon(async () => near((await kemal.locates(elif)).point, AT.library));
    await kemal.phone.sos();
    await now('Kemal needs help: only the phone of Elif rings', { elif: ['! sos.start: Kemal'] });
    await mehmet.phone.sos();
    await now('Mehmet needs help: both devices of Can ring', { ayse: ['! sos.start: Mehmet'], can: ['! sos.start: Mehmet', '! sos.start: Mehmet'] });
    isClean(again, elif, kemal);
  }, { within: '8 min' });
});
