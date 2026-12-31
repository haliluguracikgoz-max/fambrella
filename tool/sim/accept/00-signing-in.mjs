import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { AT, ids, near, prescribe, running, runsOut, soon, wordsOf } from './stage.mjs';

const TABLET = { kind: 'tablet', model: 'Galaxy Tab S10' };

export default feature(0, 'Signing in, and several devices', ({ proves, onPhone, always, explains }) => {
  explains('Numbers follow the owner\'s list. This is the acceptance checklist for Android and later for iOS. Defaults are in **bold**; settings are per member unless noted.');
  explains('Signing in.');

  proves('The person types an e-mail address, Resend sends a six-digit code, they type the code and are in.', async ({ newcomer, dev }) => {
    const ayse = await newcomer('ayse');
    const [mail] = await dev.mail(ayse.email);
    assert.equal(mail.kind, 'otp');
    assert.match(mail.code, /^\d{6}$/);
    assert.equal((await ayse.app.get('/me')).user.email, ayse.email);
    await ayse.phone.link.diary.next('welcome');
  });

  proves('There is no password and no other way to sign in.', async ({ somebody }) => {
    const { app } = somebody('ayse').pickUp();
    for (const way of ['login', 'register', 'password', 'google', 'token', 'magic-link']) {
      const { status } = await app.ask('POST', `/auth/${way}`, { email: 'ayse@example.com', password: 'gizli', device: app.device });
      assert.equal(status, 404, way);
    }
    const { status } = await app.ask('POST', '/auth/verify', { email: 'ayse@example.com', device: app.device, terms: '1' });
    assert.equal(status, 400);
  });

  proves('The code lives 10 minutes', async ({ somebody, dev, world }) => {
    const ayse = somebody('ayse');
    const { app } = ayse.pickUp();
    await app.askForCode(ayse.email);
    const code = await dev.code(ayse.email);
    await world.pass('10.1 min');
    await assert.rejects(app.verify(ayse.email, code), { code: 'code_expired' });
  });

  proves('five tries', async ({ somebody, dev }) => {
    const ayse = somebody('ayse');
    const { app } = ayse.pickUp();
    await app.askForCode(ayse.email);
    const code = await dev.code(ayse.email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (const triesLeft of [4, 3, 2, 1]) {
      await assert.rejects(app.verify(ayse.email, wrong), { code: 'code_invalid', details: { triesLeft } });
    }
    await assert.rejects(app.verify(ayse.email, wrong), { status: 422 });
    await assert.rejects(app.verify(ayse.email, code), { code: 'code_expired' });
  });

  proves('a new one can be asked for after 60 seconds', async ({ somebody, world }) => {
    const ayse = somebody('ayse');
    const { app } = ayse.pickUp();
    const ask = () => app.post('/auth/otp', { email: ayse.email, lang: 'tr' });
    await ask();
    const { code, details } = await ask().catch((refused) => refused);
    assert.equal(code, 'rate_limited');
    assert.ok(details.retryAfterSec > 0 && details.retryAfterSec <= 60, `${details.retryAfterSec} s`);
    await world.pass(`${details.retryAfterSec} s`);
    await ask();
  });

  proves('The phone stays signed in until the person signs out or removes the device from the list of their devices.', async ({ newcomer, world }) => {
    const ayse = await newcomer('ayse');
    const tablet = await ayse.signIn(TABLET);
    await world.pass('90 d', { step: '45 d' });
    const { items } = await ayse.app.get('/me/devices');
    assert.equal(items.length, 2);

    await ayse.app.delete(`/me/devices/${items.find(({ model }) => model === TABLET.model).id}`);
    await soon(() => assert.equal(tablet.phone.signedOut, true));
    assert.equal((await tablet.app.ask('GET', '/me')).status, 401);

    const session = { ...ayse.app.session };
    await ayse.app.signOut();
    ayse.app.session = session;
    assert.equal((await ayse.app.ask('GET', '/me')).status, 401);
    await soon(() => assert.equal(ayse.phone.signedOut, true));
  });

  proves('Going on from the first screen accepts the terms, which are linked right there; the accepted version is kept.', async ({ newcomer, world }) => {
    const ayse = await newcomer('ayse');
    const { terms, health } = (await ayse.app.get('/me')).user.consents;
    assert.equal(terms.version, '1');
    assert.ok(Math.abs(Date.parse(terms.at) - world.now()) < 60_000);
    assert.equal(health, null);
  });

  explains('Words used below. *Visible*: both people share with each other. *Exactly visible*: visible, and the person shares the exact position with the one who looks.');

  proves('*Close contacts*: the ordered members who hear first when something is wrong with a person (default: the family\'s owner; for the owner, the first adult).', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household({ ayse: 'owner', mehmet: 'adult', zeynep: 'child' });
    assert.deepEqual((await zeynep.sees(zeynep)).closeContactIds, [ayse.id]);
    assert.deepEqual((await zeynep.sees(ayse)).closeContactIds, [mehmet.id]);
  });

  proves('If nobody was chosen and Fambrella is off on the phone of that one, the next adult stands in, but only for alarms, the battery and a phone that cannot be reached: not for anything about health, and not for a siren that only close contacts may sound.', async (stage) => {
    const { dev, household, world } = stage;
    const { ayse, zeynep, mehmet, nermin } = await household({ ayse: 'owner', zeynep: 'child', mehmet: 'adult', nermin: 'elder' });
    await nermin.app.consent('health');
    await nermin.setSafety(nermin, { siren: { allow: 'close' }, unreachable: { tellClose: true } });
    await world.until('08:00');
    await prescribe(nermin, nermin, { stock: { left: 6, perDose: 1 } });
    await runsOut(stage, ayse);
    for (const { phone } of [mehmet, zeynep]) phone.envelopes.clear();

    const HEALTH = /Tansiyon|A\+|penisilin/i;
    await nermin.put(`/members/${nermin.id}/health-card`, { bloodType: 'A+', allergies: ['Penisilin'], conditions: [], notes: null, birthDate: null, includeMeds: true, showOnLockScreen: true });
    /** Tries every door to what belongs to health, and the siren. */
    const finds = async (person) => {
      const days = `from=${world.today()}&to=${world.today()}`;
      const open = [];
      const pages = { medicines: `/meds?memberId=${nermin.id}`, doses: `/doses?memberId=${nermin.id}&${days}`, card: `/members/${nermin.id}/health-card`, today: '/today', feed: '/feed' };
      for (const [name, path] of Object.entries(pages)) {
        const { body } = await person.app.ask('GET', `/families/${person.fid}${path}`);
        if (HEALTH.test(JSON.stringify(body))) open.push(name);
      }
      const { status, body } = await person.app.ask('POST', `/families/${person.fid}/sirens`, { id: randomUUID(), memberIds: ids(nermin) });
      if (status === 200 && body.targets[0].state !== 'not_allowed') open.push('siren');
      return open;
    };
    assert.deepEqual(await finds(mehmet), []);
    await world.until('09:31');
    assert.doesNotMatch(wordsOf(await mehmet.hears(null, 'Nermin')), HEALTH);
    await nermin.put('/mood', { day: world.today(), level: 1, note: null });
    await mehmet.phone.envelopes.none('mood.low');
    // The faces themselves are for the whole family (20): he opens what the child opens too, and nothing beyond it.
    const [his, hers] = await Promise.all([mehmet, zeynep].map((person) => person.list(`/moods?from=${world.today()}&to=${world.today()}`)));
    assert.deepEqual(his.map(({ memberId, level }) => [memberId, level]), [[nermin.id, 1]]);
    assert.deepEqual(his, hers);

    await nermin.phone.batteryAt(12);
    await mehmet.hears('safety', 'Nermin', 'pil');
    await zeynep.make('/checkins', { memberIds: ids(nermin) });
    await nermin.phone.press(await nermin.phone.envelopes.next('checkin.ask'), 'Yardım lazım');
    await mehmet.phone.alarms.next('checkin.help');
    await nermin.phone.switchOff({ lastWords: false });
    await world.pass('50 min', { step: '10 min' });
    await mehmet.hears(null, 'Nermin', 'ulaşılam');

    // Ayşe pays, and is the only one again who hears and may see it
    await dev.licence(ayse.email, 'active');
    await ayse.phone.configured(({ off }) => off === false, { what: 'that it is on again' });
    nermin.phone.switchOn();
    await nermin.phone.link.diary.next('welcome');
    for (const { phone } of [ayse, mehmet]) phone.envelopes.clear();
    assert.deepEqual(await finds(mehmet), []);
    assert.deepEqual(await finds(ayse), ['medicines', 'doses', 'card', 'feed', 'siren']);
    await nermin.phone.batteryAt(80, { charging: true });
    await nermin.phone.batteryAt(11);
    await ayse.hears('safety', 'Nermin', 'pil');
    await mehmet.phone.envelopes.none('safety.battery');
  }, { within: '3 min' });

  onPhone('*Critical*: sound and full-screen even when the phone is silent or on Do Not Disturb.', 'the sound and the full screen');
  always('This is kept for SOS, siren, "Yardım lazım", the alert of a safety timer and the last step of an unanswered question (for the close contacts, and for others only when none of these is reached, see 6), and on the person\'s own phone for the louder question and the timer that has run out.');

  proves('*Reached*: the person\'s main device really rang, or they answered on any device. That a phone has received something is not enough, because a phone in a drawer receives too.', async ({ household }) => {
    const { ayse, nermin } = await household({ ayse: 'owner', nermin: 'elder' });
    const { phone: tablet } = await nermin.signIn(TABLET);
    nermin.phone.ringer = 'total_silence';
    await ayse.phone.sos();
    const alert = await tablet.alarms.next('sos.start');
    const { data } = await ayse.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.complete, { within: '15 s', what: 'who was reached' });
    assert.deepEqual(data.reached, []);
    await tablet.press(alert, 'Geliyorum');
    // Everybody stands in one list only, the one that says most about them.
    await ayse.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.coming.includes(nermin.id), { what: 'that Nermin is coming' });
  });

  explains('Several devices.');

  proves('One is the *main device*: the phone the person signed in on last, a tablet only when they have no phone; they can choose another one.', async ({ somebody }) => {
    const ayse = somebody('ayse');
    const main = async () => (await ayse.app.get('/me/devices')).items.filter((device) => device.main).map(({ model }) => model);
    await ayse.signIn(TABLET);
    assert.deepEqual(await main(), [TABLET.model]);
    await ayse.signIn({ model: 'Galaxy S25' });
    assert.deepEqual(await main(), ['Galaxy S25']);
    await ayse.signIn({ model: 'Pixel 9' });
    assert.deepEqual(await main(), ['Pixel 9']);
    await ayse.signIn({ kind: 'tablet', model: 'Pixel Tablet' });
    assert.deepEqual(await main(), ['Pixel 9']);
    const { id } = (await ayse.app.get('/me/devices')).items.find(({ model }) => model === 'Galaxy S25');
    await ayse.app.patch(`/me/devices/${id}`, { main: true });
    assert.deepEqual(await main(), ['Galaxy S25']);
  });

  proves('Position, battery, phone-off, unreachable and inactivity come from it alone, except that during an SOS the position comes from the device it was started on.', async ({ household, settled }) => {
    const { ayse, mehmet } = await household({ ayse: 'owner', mehmet: 'adult' });
    const { phone: tablet } = await ayse.signIn(TABLET);
    const { tracking, geofences, inactivity } = await tablet.configured(() => true);
    assert.deepEqual([tracking.enabled, geofences.length, inactivity.enabled], [false, 0, false]);

    await ayse.phone.goTo(AT.home);
    await ayse.phone.batteryAt(62);
    tablet.put(AT.library);
    await tablet.report({ anyway: true });
    await tablet.batteryAt(8);
    await settled();
    near((await mehmet.locates(ayse)).point, AT.home);
    const { state, battery } = (await mehmet.sees(ayse)).presence;
    assert.deepEqual([state, battery.pct], ['ok', 62]);

    await tablet.sos();
    await soon(async () => near((await running(mehmet))[0]?.point, AT.library));
  });

  proves('Alerts, questions and sirens go to all devices of the person, and an answer on one ends them on the others.', async ({ household }) => {
    const { ayse, nermin } = await household({ ayse: 'owner', nermin: 'elder' });
    const { phone: tablet } = await nermin.signIn(TABLET);
    await tablet.link.diary.next('welcome');

    await ayse.make('/sirens', { memberIds: [nermin.id], message: 'Telefona bak' });
    const { notify: { tag } } = await nermin.phone.alarms.next('siren.start');
    await tablet.alarms.next('siren.start');
    await tablet.answerSiren();
    await nermin.phone.envelopes.next(({ type, data }) => type === 'siren.stop' || (type === 'cancel' && data.tag === tag), { what: 'the end of the siren' });

    await ayse.make('/checkins', { memberIds: [nermin.id] });
    const question = await nermin.phone.envelopes.next('checkin.ask');
    await tablet.envelopes.next('checkin.ask');
    await nermin.phone.press(question, 'İyiyim');
    await tablet.envelopes.next(({ type, data }) => type === 'cancel' && data.tag === question.notify.tag, { what: 'the end of the question' });
  });

  proves('Every sign-in on another device is told at once to all devices that were signed in already, with model, time and a button that signs it out again; if it is the main device now, the message says that too ("Konumun artık Pixel 9 telefonundan paylaşılıyor").', async ({ newcomer }) => {
    const ayse = await newcomer('ayse');
    await ayse.phone.link.diary.next('welcome');
    const thief = await ayse.signIn({ model: 'Pixel 9' });
    const told = await ayse.phone.envelopes.next(({ notify }) => notify?.link === '/devices', { what: 'the message about the new device' });
    const text = `${told.notify.title} ${told.notify.body}`;
    assert.match(text, /\d\d[.:]\d\d/, 'the time');
    assert.match(text, /Konumun artık Pixel 9 telefonundan paylaşılıyor/);
    const { label } = told.notify.actions.find(({ kind }) => kind === 'server');
    await ayse.phone.press(told, label);
    await soon(() => assert.equal(thief.phone.signedOut, true));
    assert.equal((await thief.app.ask('GET', '/me')).status, 401);
  });

  proves('An e-mail says that and when somebody signed in, for whoever has no other device or finds it signed out; which device it was stands only in the app, because somebody else may read the mails.', async ({ newcomer, dev, world }) => {
    const ayse = await newcomer('ayse');
    const told = async () => (await dev.mail(ayse.email)).filter(({ kind }) => kind !== 'otp');
    assert.deepEqual(await told(), [], 'the first time is no news');
    await ayse.app.signOut();
    await world.pass('2 min');
    await ayse.signIn({ model: 'Pixel 9' }); // nobody is there who could be told on a phone
    const mail = await soon(async () => {
      const [found] = await told();
      assert.ok(found, 'no mail');
      return found;
    });
    const text = `${mail.subject}\n${mail.text}`;
    assert.match(text, /\d\d[.:]\d\d/, 'the time');
    assert.doesNotMatch(text, /Pixel|Konumun/);

    // Also when another device is there: whoever has stolen the code may have signed it out before anybody looks.
    await world.pass('2 min');
    await ayse.signIn(TABLET);
    await soon(async () => assert.equal((await told()).length, 2));
    assert.doesNotMatch((await told()).map(({ text }) => text).join(), /Galaxy|tablet/i);
  });

  onPhone('The page of devices shows the new one lit, also one from the 30 days before the sign-in on this phone, until the person has said "Bendim" or has signed it out, the home screen has a banner until then, and one tap signs out all other devices.', 'the page and the banner');
  proves('one tap signs out all other devices.', async ({ newcomer }) => {
    const ayse = await newcomer('ayse');
    const others = [await ayse.signIn({ model: 'Pixel 9' }), await ayse.signIn(TABLET)];
    const [mine] = ayse.handsets;
    await mine.app.delete('/me/devices');
    for (const { app, phone } of others) {
      await soon(() => assert.equal(phone.signedOut, true));
      assert.equal((await app.ask('GET', '/me')).status, 401);
    }
    const { items } = await mine.app.get('/me/devices');
    assert.deepEqual(items.map(({ current, main }) => [current, main]), [[true, true]], 'and this one tells where she is');
  });
  explains('So nobody signs in unnoticed, and nobody has to look for it weeks later.');
});
