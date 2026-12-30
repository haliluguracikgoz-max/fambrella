import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { ms } from '../lib/time.mjs';
import { AT, ids, near, prescribe, running, soon, sosOf, wordsOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', nermin: 'elder' };

const licenceOf = ({ app }) => app.get('/me/licence');

/** Somebody who signs in for the first time in their life. Everybody else in these tests has a licence without an end. */
async function beginner({ somebody, dev }, key, like) {
  const person = somebody(key);
  if (like) person.email = like.email;
  dev.startsFree(person.email);
  await person.signIn();
  await person.app.patch('/me', { displayName: person.name });
  return person;
}

/** Their time is over, and their phone knows it. */
async function runsOut({ dev }, ...people) {
  for (const { email } of people) await dev.licence(email, 'ended');
  for (const { phone } of people) await phone.configured(({ off }) => off === true, { what: 'that it is off' });
}

async function isClosed(person, method, path, body) {
  const { status, body: answer } = await person.app.ask(method, path, body);
  assert.deepEqual([status, answer?.error?.code], [402, 'licence_required'], `${method} ${path} answers ${status}`);
}

const MONEY = /abone|lisans|ücret|öde|para\b|satın|deneme|subscri|licen|pay/i;

export default feature(29, 'The subscription', ({ proves, onPhone }) => {
  proves('The first 7 days are free, with everything and without a card.', async (stage) => {
    const { world } = stage;
    const ayse = await beginner(stage, 'ayse');
    const began = world.now();
    const { state, until, renews, store } = await licenceOf(ayse);
    assert.deepEqual([state, renews, store], ['trial', false, null]);
    assert.ok(Math.abs(Date.parse(until) - began - ms('7 d')) < 60_000, `the trial ends at ${until}`);
    await ayse.found('Yılmaz ailesi');
    await world.pass('167 h', { step: '6 h' });
    await ayse.get('/locations');
    await ayse.make('/lists', { title: 'Pazar', kind: 'shopping' });
    await world.pass('62 min', { step: '10 min' });
    assert.equal((await licenceOf(ayse)).state, 'ended');
    await isClosed(ayse, 'GET', `/families/${ayse.fid}/locations`);
  }, { within: '3 min' });

  proves('They begin with the first sign-in of an e-mail; there is one trial per e-mail, also after the account was deleted and made again.', async (stage) => {
    const { world } = stage;
    const ayse = await beginner(stage, 'ayse');
    const { until, licenceId } = await licenceOf(ayse);
    await world.pass('3 d', { step: '12 h' });
    await ayse.app.delete('/me', { confirm: true });
    const again = await beginner(stage, 'ayse', ayse);
    assert.notEqual(again.app.user.id, ayse.app.user.id);
    const now = await licenceOf(again);
    assert.deepEqual([now.state, now.until, now.licenceId], ['trial', until, licenceId]);
    await again.app.delete('/me', { confirm: true });
    await world.pass('10 d', { step: '1 d' });
    assert.equal((await licenceOf(await beginner(stage, 'ayse', ayse))).state, 'ended');
  }, { within: '3 min' });

  onPhone('After that a subscription is needed: 4.99 USD a year, in the currency and at the price that the store shows.', 'the store names the price; that one is needed is proven above');
  onPhone('It renews itself until it is cancelled in the store.', 'the store');

  proves('It belongs to the account, that is to the e-mail: on every phone where somebody signs in with it, the app is licensed.', async ({ household, dev, world }) => {
    const { mehmet } = await household(FAMILY);
    await dev.licence(mehmet.email, 'active', world.later('200 d'));
    const other = await mehmet.signIn({ platform: 'ios' });
    const [here, there] = [await licenceOf(mehmet), await licenceOf(other)];
    assert.equal(here.state, 'active');
    assert.deepEqual(there, here);
    await other.app.get(`/families/${mehmet.fid}/locations`);
  });

  proves('Everybody in a family has their own, a *child* too; there is no plan for families and no smaller version for free.', async (stage) => {
    const { ayse, mehmet } = await stage.household({ ayse: 'owner', mehmet: 'child' });
    await runsOut(stage, mehmet);
    const { family } = await ayse.get();
    assert.deepEqual(Object.keys(family).sort(), ['id', 'name']);
    await ayse.get('/locations');
    for (const path of ['/locations', '/feed', '/lists', '/places', `/conversations/${mehmet.fid}/messages`]) {
      await isClosed(mehmet, 'GET', `/families/${mehmet.fid}${path}`);
    }
  });

  onPhone('A single year at the same price, bought once and not renewing itself, is there for whoever cannot take a subscription:', 'the page and the store');
  onPhone('Google lets a teenager ask a parent for a purchase inside an app, but not for a subscription that renews, and one Google account can hold the subscription only once.', 'a rule of the store');
  onPhone('The role *child* is offered the single year; others see it when their Google account has the subscription already.', 'the page');
  onPhone('It counts from the end of what the account still has.', 'a purchase; the tests of the server play one');

  proves('Only the server decides.', async (stage) => {
    const { mehmet } = await stage.household(FAMILY);
    await runsOut(stage, mehmet);
    assert.equal((await mehmet.app.post('/me/licence/refresh')).state, 'ended', 'the app says that it was paid, but it was not');
    await stage.dev.licence(mehmet.email, 'active');
    await mehmet.phone.configured(({ off }) => off === false, { what: 'that it is on again' });
    await mehmet.get('/locations');
  });

  onPhone('A phone without a connection never locks itself, and nobody loses protection because a payment is being retried or RevenueCat does not answer, for 3 days at the most.', 'the app; how RevenueCat answers is played by the tests of the server');

  proves('When the time is over, these stay open: signing in and out, the page of the subscription, help, legal texts, export, leaving a family, deleting the account and the emergency number.', async (stage) => {
    const { mehmet, nermin } = await stage.household(FAMILY);
    await runsOut(stage, mehmet, nermin);
    await mehmet.signIn({ platform: 'ios' });
    for (const path of ['/me', '/me/licence', '/me/export', '/me/devices', `/families/${mehmet.fid}`]) await mehmet.app.get(path);
    await mehmet.post('/leave');
    await mehmet.app.signOut();
    await nermin.app.delete('/me', { confirm: true });
  });

  proves('SOS and sirens keep working in both directions (LICENCE_ALARMS=open), and what was running (an SOS, a timer, a trip, a question) runs to its end.', async (stage) => {
    const { ayse, mehmet, nermin } = await stage.household(FAMILY);
    await mehmet.phone.goTo(AT.work);
    await runsOut(stage, mehmet);
    // he calls for help
    const { id } = await mehmet.phone.sos();
    near((await ayse.phone.alarms.next('sos.start')).data.point, AT.work);
    mehmet.phone.put(AT.karakoy);
    await soon(async () => near((await sosOf(ayse, id))?.point, AT.karakoy), { within: '11 s' });
    await mehmet.phone.safe();
    await ayse.phone.envelopes.next('sos.end');
    // and he is called
    await nermin.phone.goTo(AT.kuzguncuk);
    await nermin.phone.sos();
    await mehmet.phone.alarms.next('sos.start');
    near((await running(mehmet))[0].point, AT.kuzguncuk);
    await nermin.phone.safe();
    await ayse.make('/sirens', { memberIds: ids(mehmet) });
    await mehmet.phone.alarms.next('siren.start');

    // Nermin's time ends in the middle of a timer
    const timer = await nermin.make('/timers', { label: 'Pazardayım', minutes: 30 });
    await stage.dev.licence(nermin.email, 'ended');
    await stage.world.pass('10 min');
    assert.equal(nermin.phone.config.off, false, 'it waits for the timer');
    await nermin.post(`/timers/${timer.id}/ok`);
    await stage.world.pass('2 min');
    await nermin.phone.configured(({ off }) => off === true, { what: 'that it is off' });
  }, { within: '3 min' });

  proves('The others see at once that Fambrella is off on this person\'s phone, without a word about money, and are told once.', async (stage) => {
    const { ayse, mehmet, nermin } = await stage.household(FAMILY);
    await runsOut(stage, mehmet);
    for (const person of [ayse, nermin]) {
      const news = await person.phone.envelopes.next('member.off');
      assert.match(wordsOf(news), /Mehmet/);
      assert.doesNotMatch(wordsOf(news), MONEY);
      const { presence } = await person.sees(mehmet);
      assert.deepEqual([presence.off, presence.state, presence.battery], [true, 'paused', null]);
    }
    await stage.world.pass('2 d', { step: '6 h' });
    await ayse.phone.envelopes.none('member.off');
    assert.doesNotMatch(JSON.stringify([await ayse.get('/feed'), await ayse.app.get('/notifications')]), MONEY);
  }, { within: '2 min' });

  proves('Inactivity (6) and questions (7) do not run for them, and nobody may believe they do.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await stage.household(FAMILY);
    await nermin.setSafety(nermin, { inactivity: { enabled: true } });
    await prescribe(ayse, ayse);
    await world.until('10:00');
    await runsOut(stage, nermin);
    assert.equal(await ayse.tries('POST', '/checkins', { memberIds: ids(nermin) }), 409);
    await world.pass('8 h', { step: '30 min' });
    for (const person of [ayse, mehmet]) await person.phone.envelopes.none(({ type }) => type.startsWith('checkin.'));
    assert.equal((await ayse.sees(nermin)).presence.off, true);
    await write(ayse, 'Anne?');
    await nermin.phone.envelopes.none('chat.message');
  }, { within: '2 min' });

  proves('It is said in time: a quiet line in the settings during the trial, a message two days before the end and on the last day, never beside or during an alarm.', async (stage) => {
    const { dev, household, world } = stage;
    const { ayse, mehmet } = await household(FAMILY);
    const { envelopes } = ayse.phone;
    await world.until('12:00');
    await dev.licence(ayse.email, 'trial', world.later('3 d'));
    await world.until('09:50', { step: '1 h' });
    await envelopes.none('licence.ending');
    await world.pass('20 min', { step: '5 min' });
    const first = await envelopes.next('licence.ending');
    assert.equal(first.notify.link.split('?')[0], '/licence');
    assert.notEqual(first.priority, 'critical');
    await world.until('09:50', { step: '1 h' });
    await world.until('09:50', { step: '1 h' });
    await envelopes.none('licence.ending');
    // the last day begins with an SOS
    await ayse.phone.sos();
    await world.pass('30 min', { step: '5 min' });
    await envelopes.none('licence.ending');
    await ayse.phone.safe();
    await world.pass('30 min', { step: '5 min' });
    await envelopes.next('licence.ending');
    await mehmet.phone.envelopes.none('licence.ending');
  }, { within: '3 min' });

  onPhone('Payments run through Google Play (later the App Store) and RevenueCat, which only gets a number that tells nothing about the person: never a name, an e-mail or a position.', 'what the app sends to RevenueCat');

  proves('Their own phone, widgets and watch say plainly that they are off.', async (stage) => {
    const { mehmet } = await stage.household(FAMILY);
    await runsOut(stage, mehmet);
    const { off, summary, tracking, geofences, reminders, healthCard } = mehmet.phone.config;
    assert.deepEqual({ off, summary, tracking: tracking.enabled, geofences, reminders, healthCard },
      { off: true, summary: null, tracking: false, geofences: [], reminders: [], healthCard: null });
    const news = await mehmet.phone.envelopes.next('licence.ended');
    assert.equal(news.notify.link.split('?')[0], '/licence');
  });
});
