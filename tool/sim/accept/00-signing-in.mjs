import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, near, running, soon } from './stage.mjs';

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

  onPhone('*Critical*: sound and full-screen even when the phone is silent or on Do Not Disturb.', 'the sound and the full screen');
  always('This is kept for SOS, siren, "Yardım lazım", the alert of a safety timer and the last step of an unanswered question (close contacts only), and on the person\'s own phone for the louder question and the timer that has run out.');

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

  proves('Every sign-in on another device is told at once to all devices that were signed in already, with model, time and a button that signs it out again; if it is the main device now, the message says that too ("Konumun artık Pixel 9 telefonundan paylaşılıyor"). So nobody signs in unnoticed.', async ({ newcomer }) => {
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
});
