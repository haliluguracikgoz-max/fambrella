import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, PLACES, near, running, soon, sosOf, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' };

const ends = (person, id) => person.phone.envelopes.next(({ type, data }) => type === 'sos.end' && data.sosId === id, { what: `${person.name}: the end of the SOS` });

export default feature(5, 'Emergency button', ({ proves, onPhone }) => {
  onPhone('Press and hold for **2 s**. The ring fills, the phone vibrates, releasing early cancels.', 'the button');

  proves('Then the SOS is live at once: every family member gets a critical alert with name, place, map, **Geliyorum**, **Ara** and the local emergency number.', async ({ household, world }) => {
    const { zeynep, ...others } = await household(FAMILY);
    await others.ayse.make('/places', PLACES.school);
    await zeynep.phone.goTo(AT.school);
    await world.pass('3 min');
    await zeynep.phone.sos();
    // She knows it nearly as soon as they do. Whoever is in danger must not read for ten seconds that nobody knows.
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.reached.length > 0, { within: '3 s', what: 'that the first phone rings' });
    for (const { phone } of Object.values(others)) {
      const alert = await phone.alarms.next('sos.start');
      const { name, kind, quiet, point, place } = alert.data;
      assert.deepEqual([alert.priority, name, kind, quiet, place, alert.data.phone], ['critical', 'Zeynep', 'sos', false, 'Okul', zeynep.number]);
      near(point, AT.school);
      const words = phone.buttons(alert).map(({ label }) => label);
      for (const word of ['Geliyorum', 'Ara']) assert.ok(words.includes(word), `only ${words}`);
    }
  });

  proves('Whoever has not reacted is alerted again after **1 min** and after **3 min**.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.sos();
    const alerts = ({ phone }) => phone.alarms.all().filter(({ type }) => type === 'sos.start').length;
    const have = (...counts) => soon(() => assert.deepEqual([ayse, mehmet, nermin].map(alerts), counts), { within: '10 s' });
    await have(1, 1, 1);
    await mehmet.phone.press(mehmet.phone.alarms.all()[0], 'Geliyorum');
    await world.pass('55 s');
    await have(1, 1, 1);
    await world.pass('6 s');
    await have(2, 1, 2);
    await ayse.post(`/sos/${(await running(ayse))[0].id}/respond`, { state: 'seen' });
    await world.pass('2 min');
    await have(2, 1, 3);
    await world.pass('30 min');
    await have(2, 1, 3);
  });

  proves('While an SOS is live, the person\'s precise position goes to the whole family every 5 to 10 s, whatever the sharing switches say, and the person sees who has seen it and who is coming.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await zeynep.share(ayse, 'approximate');
    await zeynep.share(mehmet, 'off');
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos();
    await soon(() => assert.ok(zeynep.phone.live?.intervalSec <= 10));
    zeynep.phone.put(AT.library, { motion: 'walking' });
    for (const person of [ayse, mehmet]) {
      await soon(async () => near((await running(person))[0]?.point, AT.library), { within: '11 s' });
      near((await person.locates(zeynep)).point, AT.library);
    }
    await ayse.phone.press(await ayse.phone.alarms.next('sos.start'), 'Gördüm');
    await mehmet.phone.press(await mehmet.phone.alarms.next('sos.start'), 'Geliyorum');
    await zeynep.phone.envelopes.next(
      ({ type, data }) => type === 'sos.reach' && data.seen.includes(ayse.id) && data.coming.includes(mehmet.id),
      { within: '15 s', what: 'who has seen it and who is coming' },
    );
    const { responses } = await sosOf(zeynep, id);
    assert.ok(responses.find(({ memberId }) => memberId === ayse.id).seenAt);
    assert.ok(responses.find(({ memberId }) => memberId === mehmet.id).comingAt);

    await zeynep.phone.safe();
    await ends(mehmet, id);
    assert.equal(await mehmet.locates(zeynep), undefined, 'he still sees where she is');
    assert.equal((await ayse.locates(zeynep)).approximate, true);
  });

  onPhone('The 112 shortcut opens the dialler with the emergency number of the country the phone is in (**112** where unknown).', 'the dialler');

  proves('The person ends it with "Güvendeyim" (or "Yanlışlıkla bastım"); a phone with a screen lock asks for that first, so that nobody else ends it for them.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    for (const reason of ['safe', 'mistake']) {
      const { id } = await mehmet.phone.sos();
      for (const other of [ayse, zeynep]) assert.equal(await other.tries('POST', `/sos/${id}/end`, { reason: 'safe' }), 403);
      await mehmet.phone.safe(reason);
      for (const other of [ayse, zeynep, nermin]) {
        const { data } = await ends(other, id);
        assert.deepEqual([data.reason, data.endedBy], [reason, mehmet.id]);
      }
      assert.deepEqual(await running(ayse), []);
    }
  });

  proves('For a *child* or an *elder* an admin can end it too, but never a silent one.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    for (const person of [zeynep, nermin]) {
      const loud = await person.phone.sos();
      assert.equal(await mehmet.tries('POST', `/sos/${loud.id}/end`, { reason: 'helped' }), 403);
      await ayse.post(`/sos/${loud.id}/end`, { reason: 'helped' });
      await ends(person, loud.id);
      assert.equal(person.phone.emergency, null);
      const silent = await person.phone.sos({ kind: 'silent' });
      assert.equal(await ayse.tries('POST', `/sos/${silent.id}/end`, { reason: 'helped' }), 403);
      await person.phone.safe();
    }
  });

  proves('Everyone is told who ended it and how; when it was not the person, the text says that the person has not confirmed.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const herself = await zeynep.phone.sos();
    await zeynep.phone.safe();
    const confirmed = wordsOf(await ends(mehmet, herself.id));
    assert.match(confirmed, /Zeynep/);
    const helped = await zeynep.phone.sos();
    await ayse.post(`/sos/${helped.id}/end`, { reason: 'helped' });
    const { data, notify } = await ends(mehmet, helped.id);
    assert.deepEqual([data.reason, data.endedBy], ['helped', ayse.id]);
    const text = wordsOf({ notify });
    assert.match(text, /Ayşe/);
    assert.match(text, /onayla|doğrula|teyit|kendisi/i, 'that Zeynep has not confirmed it');
    assert.doesNotMatch(confirmed, /onaylamad|doğrulamad|teyit etmed/i);
  });

  proves('After **12 h** it ends by itself and everyone is told that nobody confirmed.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const { id } = await zeynep.phone.sos();
    await world.pass('11.9 h', { step: '30 min' });
    assert.equal((await running(ayse)).length, 1);
    await world.pass('10 min');
    for (const person of [ayse, mehmet]) {
      const { data, notify } = await ends(person, id);
      assert.deepEqual([data.reason, data.endedBy], ['expired', null]);
      assert.match(wordsOf({ notify }), /onayla|doğrula|teyit|kimse|bildirmedi/i);
    }
    await soon(() => assert.equal(zeynep.phone.emergency, null));
  });

  proves('Leaving the family, being removed', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    for (const [person, goes] of [
      [zeynep, () => ayse.delete(`/members/${zeynep.id}`)],
      [mehmet, () => mehmet.post('/leave')],
    ]) {
      await person.phone.goTo(AT.school);
      const { id } = await person.phone.sos();
      await nermin.phone.alarms.next('sos.start');
      await goes();
      person.phone.put(AT.library);
      await soon(async () => near((await sosOf(nermin, id))?.point, AT.library), { within: '11 s' });
      await person.phone.safe();
      assert.equal((await ends(nermin, id)).data.reason, 'safe');
      assert.equal(await person.tries('GET', ''), 404);
    }
  });

  proves('signing out', async ({ household, world }) => {
    const { ayse, mehmet } = await household(FAMILY);
    await mehmet.phone.goTo(AT.work);
    const { id } = await mehmet.phone.sos();
    await mehmet.app.signOut();
    mehmet.phone.put(AT.karakoy);
    await soon(async () => near((await sosOf(ayse, id))?.point, AT.karakoy), { within: '11 s' });
    await mehmet.phone.safe();
    await ends(ayse, id);
    await world.pass('2 min'); // the phone still hears the answer to its last call
    await soon(() => assert.equal(mehmet.phone.signedOut, true));
  });

  proves('or deleting the family does not end it, and whoever got it keeps it until it is over.', async ({ household }) => {
    const { ayse, mehmet, zeynep, nermin } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos();
    const alert = await mehmet.phone.alarms.next('sos.start');
    await ayse.delete(`/members/${mehmet.id}`); // whoever got it is removed
    await ayse.app.delete(`/families/${ayse.fid}`); // and then the whole family goes
    assert.equal(await nermin.tries('GET', ''), 404);
    zeynep.phone.put(AT.library);
    for (const person of [mehmet, nermin]) {
      await soon(async () => near((await sosOf(person, id))?.point, AT.library), { within: '11 s' });
    }
    await mehmet.phone.press(alert, 'Geliyorum');
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.coming.includes(mehmet.id), { within: '15 s', what: 'that Mehmet is coming' });
    await zeynep.phone.safe();
    for (const person of [mehmet, nermin]) await ends(person, id);
  });

  proves('If the family has verified e-mail addresses, they also get an e-mail; the person in danger never does.', async ({ household, dev }) => {
    const { zeynep, ...others } = await household(FAMILY);
    await zeynep.phone.sos();
    const mailTo = async ({ email }) => (await dev.mail(email)).find(({ kind }) => kind === 'sos');
    for (const person of Object.values(others)) {
      const mail = await soon(async () => {
        const found = await mailTo(person);
        assert.ok(found, `no mail to ${person.name}`);
        return found;
      });
      assert.match(`${mail.subject} ${mail.text}`, /Zeynep/);
    }
    assert.equal(await mailTo(zeynep), undefined);
  });

  proves('Afterwards the position and track of that time stay readable for those who could see them, like history. Nothing new is added.', async ({ household, settled }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.phone.goTo(AT.school);
    const { id } = await zeynep.phone.sos();
    await zeynep.phone.goTo(AT.library);
    await settled();
    await zeynep.phone.safe();
    await ends(ayse, id);
    const before = await sosOf(ayse, id);
    near(before.point, AT.library);
    assert.ok(before.track.length >= 2);
    await zeynep.phone.goTo(AT.park);
    await settled();
    assert.deepEqual(await sosOf(ayse, id), before);
  });
});
