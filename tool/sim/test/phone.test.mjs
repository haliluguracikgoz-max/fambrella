// The virtual phone against the mock server: does it behave like docs/api/device.md and docs/NATIVE.md say a phone does?

import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { shift } from '../lib/geo.mjs';
import { sosOfHelp } from '../lib/phone.mjs';
import { ms, sleep } from '../lib/time.mjs';
import { mockServer, newPhone, world } from './mock.mjs';

const HOME = { lat: 41.0422, lng: 29.0083 };

let server;
let phone;
before(async () => (server = await mockServer()));
after(() => server.stop());
beforeEach(async () => {
  await server.control('reset', {});
  phone = await newPhone(server);
});
afterEach(() => phone.dispose());

const send = (template, more = {}) => server.control('send', { template, ...more });
const states = async (id) => (await server.control('state')).sent.find((one) => one.id === id)?.times ?? {};

describe('the link', () => {
  it('says hello, is greeted and fetches the configuration', async () => {
    assert.equal(phone.config.owner.displayName, 'Ayşe');
    assert.equal((await server.control('state')).link.network, 'wifi');
    assert.equal((await server.calls('config')).length, 1);
  });

  it('confirms an envelope and shows it', async () => {
    const { id } = await send('chat');
    const envelope = await phone.envelopes.next('chat.message');
    assert.equal(envelope.id, id);
    assert.equal(phone.shown.get('chat:c-1').notify.title, 'Mehmet');
    await sleep(50);
    assert.ok((await states(id)).delivered && (await states(id)).shown);
  });

  it('stays silent for good once the phone is put away', async () => {
    phone.dispose();
    phone.switchOn(); // a test that ran out of time goes on by itself
    phone.network.lose();
    phone.network.back();
    await sleep(300);
    assert.equal((await server.control('state')).link, null);
  });

  it('answers pings and stays connected', async () => {
    await server.control('faults', { keepaliveSec: 1 });
    phone.link.tellNetwork();
    await phone.link.diary.next('ping');
    await phone.link.diary.next('ping');
    assert.ok((await server.control('state')).link.pongMs >= 0);
    assert.equal(phone.link.diary.all('closed').length, 0);
  });

  it('gets an unconfirmed envelope again and shows it only once', async () => {
    await server.control('faults', { loseReceipts: true });
    const { id } = await send('chat');
    await phone.link.diary.next('closed', { within: '12 s' }); // sent, sent again after 5 s, closed after 10 s
    await server.control('faults', { none: true });
    await phone.link.diary.next('welcome');
    await sleep(100);
    assert.equal(phone.deliveries.filter((one) => one.id === id).length, 3);
    assert.equal(phone.envelopes.all('chat.message').length, 1);
    assert.ok((await states(id)).delivered);
  });

  it('comes back by itself when the connection is cut, and gets what waited', async () => {
    await server.control('drop', {});
    await phone.link.diary.next('closed');
    await send('siren.start');
    await phone.envelopes.next('siren.start');
  });

  it('signs out when the server says that its token is gone', async () => {
    await server.control('bye', { reason: 'revoked' });
    await sleep(100);
    assert.equal(phone.signedOut, true);
  });

  it('signs out when it cannot open the link with its token', async () => {
    await server.control('faults', { revoked: true });
    await server.control('drop', {});
    for (let tries = 0; !phone.signedOut && tries < 40; tries++) await sleep(50);
    assert.equal(phone.signedOut, true);
  });

  it('fetches waiting envelopes over HTTP while the link cannot be opened', async () => {
    await server.control('faults', { refuseLink: true });
    await server.control('drop', {});
    await send('chat');
    await phone.envelopes.next('chat.message');
    assert.equal(phone.deliveries.at(-1).via, 'http');
  });

  it('trusts the clock of the server, not its own', async () => {
    phone.dispose();
    const wrong = await newPhone(server, { world: world() });
    wrong.skew = ms('5 h');
    wrong.link.close();
    wrong.link.open();
    await wrong.link.diary.next('welcome');
    await send('sos.start', { ttlSec: 60 });
    await wrong.envelopes.next('sos.start');
    assert.ok(Math.abs(wrong.now() - Date.now()) < 1000);
    wrong.dispose();
  });
});

describe('calls', () => {
  it('waits with positions until there is a network, and loses none', async () => {
    await server.control('config', { 'tracking.enabled': true });
    await phone.configured(({ tracking }) => tracking.enabled);
    phone.network.lose();
    for (let i = 0; i < 5; i++) await phone.goTo(shift(HOME, 100 * i), { motion: 'walking' });
    assert.equal((await server.calls('locations')).length, 0);
    phone.network.back('cellular');
    await phone.link.diary.next('welcome');
    await phone.settled();
    const points = (await server.calls('locations')).flatMap(({ body }) => body.points);
    assert.equal(points.length, 5);
    assert.deepEqual(points.map(({ at }) => at), points.map(({ at }) => at).toSorted());
  });

  it('asks again when the answer was lost', async () => {
    phone.network.loseAnswers = 2;
    await phone.ok();
    const calls = await server.calls('device/ok');
    assert.equal(calls.length, 3);
    assert.equal(new Set(calls.map(({ body }) => body.at)).size, 1, 'the same call each time');
  });

  it('sends everything over the link and over HTTP at the same moment when told so', async () => {
    phone.network.twice = 'together';
    await phone.use('unlock');
    const calls = await server.calls('device/activity');
    assert.deepEqual(calls.map(({ via }) => via).toSorted(), ['http', 'link']);
    assert.deepEqual(calls[0].body, calls[1].body);
  });

  it('keeps trying while the server has trouble', async () => {
    phone.link.close();
    await server.control('faults', { http: 503 });
    const done = phone.ok();
    await sleep(200);
    await server.control('faults', { none: true });
    await done;
    assert.equal((await server.calls('device/ok')).length, 1);
  });

  it('crosses a fence once in each direction', async () => {
    await server.control('config', { 'tracking.enabled': true });
    await phone.configured(({ tracking }) => tracking.enabled);
    await phone.goTo(shift(HOME, 500));
    await phone.goTo(shift(HOME, 20));
    await phone.goTo(shift(HOME, 40));
    await phone.goTo(shift(HOME, 400));
    const events = (await server.calls('geofence')).flatMap(({ body }) => body.events);
    assert.deepEqual(events.map(({ kind }) => kind), ['enter', 'exit']);
  });
});

describe('hands', () => {
  it('rings with a siren until somebody answers', async () => {
    const { id, data } = await send('siren.start');
    await phone.envelopes.next('siren.start');
    assert.ok(phone.siren);
    await phone.answerSiren();
    assert.equal(phone.siren, null);
    assert.ok((await states(id)).ringing && (await states(id)).answered);
    assert.equal((await server.calls('actions')).at(-1).body.token, data.answerToken);
  });

  it('presses the button with these words on it', async () => {
    await send('checkin.ask');
    const question = await phone.envelopes.next('checkin.ask');
    assert.equal((await phone.press(question, 'İyiyim')).ok, true);
    await assert.rejects(phone.press(question, 'Belki'), /only İyiyim, Yardım lazım/);
  });

  it('takes a notification away when it was dealt with on another phone', async () => {
    await send('chat');
    await phone.envelopes.next('chat.message');
    await send('cancel', { tag: 'chat:c-1' });
    await phone.envelopes.next('cancel');
    assert.equal(phone.shown.size, 0);
  });

  it('rings a reminder without internet, and again ten minutes after "Ertele"', async () => {
    await server.control('config', { reminder: 1200 });
    await phone.configured(({ reminders }) => reminders.length === 1);
    phone.network.lose();
    await phone.world.pass('15 min');
    await phone.rang.none('dose', { during: 0 });
    await phone.world.pass('5.1 min');
    const dose = await phone.rang.next('dose');
    await phone.press(dose, 'Ertele');
    await phone.world.pass('9 min');
    await phone.rang.none('dose', { during: 0 });
    await phone.world.pass('2 min');
    await phone.rang.next('dose');
  });

  it('stops ringing after a while, although nobody has answered', async () => {
    await server.control('config', { reminder: 60, every: 10, until: 25 });
    await phone.configured(({ reminders }) => reminders.length === 1);
    await phone.world.pass('60 min', { step: '1 min' });
    assert.equal(phone.rang.all('dose').length, 3);
  });

  it('is quiet when it was answered in the app before', async () => {
    await server.control('config', { reminder: 60 });
    await phone.configured(({ reminders }) => reminders.length === 1);
    phone.reminderDone(phone.config.reminders[0].tag);
    await phone.world.pass('20 min');
    await phone.rang.none('dose', { during: 0 });
  });
});

describe('SOS', () => {
  const HURRY = { 'sos.serverTimeoutMs': 300 };

  it('reaches the server', async () => {
    phone.put(HOME);
    const sos = await phone.sos();
    assert.equal((await server.control('state')).sos.id, sos.id);
    assert.ok((await server.control('state')).sos.point);
  });

  it('works on a phone that does not have its configuration yet', async () => {
    phone.config = null;
    phone.put(HOME);
    const sos = await phone.sos();
    assert.equal((await server.control('state')).sos.id, sos.id);
    await phone.goTo(shift(HOME, 0, 200));
    assert.deepEqual(phone.sms, []);
  });

  it('goes out as SMS when the server does not answer, and reaches it later', async () => {
    await server.control('config', HURRY);
    await phone.configured(({ sos }) => sos.serverTimeoutMs === 300);
    phone.put(HOME);
    phone.network.lose();
    await phone.sos();
    assert.deepEqual(phone.sms.map(({ to }) => to), phone.config.sos.smsRecipients.map(({ phone: number }) => number));
    assert.match(phone.sms[0].text, /41\.04220,29\.00830/);
    phone.network.back();
    await phone.link.diary.next('welcome');
    await phone.settled();
    assert.equal((await server.calls('device/sos')).at(-1).body.smsSentTo.length, 2);
  });

  it('is told to nobody else when it is silent, and nothing shows on the phone', async () => {
    await server.control('config', { ...HURRY, reminder: 60 });
    await phone.configured(({ sos }) => sos.serverTimeoutMs === 300);
    phone.network.lose();
    await phone.sos({ kind: 'silent' });
    assert.deepEqual(phone.sms.map(({ to }) => to), phone.config.sos.silentSmsRecipients.map(({ phone: number }) => number));
    await phone.world.pass('2 min');
    await phone.rang.none('dose', { during: 0 });
    phone.network.back();
    await phone.link.diary.next('welcome');
    await phone.settled();
    const { id } = await send('chat');
    await phone.envelopes.next('chat.message');
    assert.equal(phone.betrayals.length, 1, 'the phone notices what should never have been sent');
    assert.equal(phone.shown.size, 0);
    assert.equal((await states(id)).shown, undefined);
    await phone.safe();
    assert.equal(phone.shown.size, 1);
    await phone.world.pass('1 min');
    await phone.rang.next('dose');
  });
});

describe('ringing', () => {
  it('says whether the sound really played', async () => {
    const loud = await send('siren.start');
    await phone.alarms.next('siren.start');
    phone.ringer = 'total_silence';
    const mute = await send('siren.start');
    await phone.envelopes.next(({ id }) => id === mute.id);
    await sleep(50);
    assert.ok((await states(loud.id)).ringing);
    assert.ok((await states(mute.id)).failed && !(await states(mute.id)).ringing);
    await phone.alarms.none('siren.start', { during: 0 });
  });

  it('is heard in silent mode', async () => {
    phone.ringer = 'silent';
    await send('siren.start');
    await phone.alarms.next('siren.start');
  });

  it('shows a quiet alarm without a sound', async () => {
    const { id } = await send('sos.start', { 'data.quiet': true });
    await phone.envelopes.next('sos.start');
    await sleep(50);
    assert.ok((await states(id)).shown && !(await states(id)).ringing);
    await phone.alarms.none('sos.start', { during: 0 });
  });
});

describe('a stopped protection', () => {
  const after = (path) => phone.calls.slice(phone.calls.findIndex((call) => call.path === path) + 1).map((call) => call.path);

  it('says nothing by itself and rings its own reminders, and what the person presses still goes out', async () => {
    await server.control('config', { 'tracking.enabled': true, reminder: 60 });
    await phone.configured(({ reminders }) => reminders.length === 1);
    await phone.pause();
    await phone.goTo(HOME);
    await phone.use();
    await phone.world.pass('20 min');
    assert.deepEqual(after('/device/pause'), []);
    await phone.press(await phone.rang.next('dose'), 'Aldım');
    assert.deepEqual(after('/device/pause'), ['/device/actions']);
  });

  it('fetches the configuration once a day, because the reminders reach only a week', async () => {
    await phone.pause();
    await phone.world.pass('3 d', { step: '6 h' });
    assert.deepEqual(after('/device/pause'), ['/device/config', '/device/config', '/device/config']);
  });

  it('is only interrupted by an SOS', async () => {
    await phone.pause();
    phone.link.diary.clear();
    await phone.sos();
    await phone.link.diary.next('welcome');
    await phone.goTo(HOME);
    assert.equal((await server.calls('locations')).length > 0, true);
    await phone.safe();
    assert.equal(phone.paused, true);
    assert.equal(phone.link.ready, false);
  });
});

describe('an SMS', () => {
  const start = async (options) => {
    await server.control('config', { 'sos.serverTimeoutMs': 300 });
    await phone.configured(({ sos }) => sos.serverTimeoutMs === 300);
    phone.smsAfter = { notRinging: 400, noReaction: 900 };
    return phone.sos(options);
  };
  const reach = (reached, unreached, seen = reached, complete = true) =>
    send('sos.reach', { sosId: phone.emergency.id, 'data.reached': reached, 'data.unreached': unreached, 'data.seen': seen, 'data.coming': [], 'data.complete': complete });
  const NERMIN = { memberId: 'm-nermin', name: 'Nermin', phone: '+90 555 000 00 02' };

  it('goes to everybody when nobody was reached in time', async () => {
    await start();
    await sleep(600);
    assert.equal(phone.sms.length, 2);
  });

  it('goes only to those who were not reached when somebody was', async () => {
    await start();
    await reach(['m-mehmet'], [NERMIN]);
    await sleep(600);
    assert.deepEqual(phone.sms.map(({ to }) => to), [NERMIN.phone]);
  });

  it('goes to everybody but those named as reached when only the first good news arrived', async () => {
    await start();
    await reach(['m-mehmet'], [], [], false);
    await sleep(600);
    assert.deepEqual(phone.sms.map(({ to }) => to), [NERMIN.phone]);
  });

  it('is not sent for a silent SOS that reached somebody', async () => {
    await start({ kind: 'silent' });
    await reach(['m-mehmet'], [NERMIN]);
    await sleep(600);
    assert.equal(phone.sms.length, 0);
  });

  it('is not sent to whoever is close to a silent one, although nobody was reached', async () => {
    await start({ kind: 'silent' });
    const [nermin, ...others] = phone.config.sos.silentSmsRecipients.map(({ phone: number }) => number);
    assert.equal(nermin, NERMIN.phone);
    await send('sos.reach', { sosId: phone.emergency.id, 'data.reached': [], 'data.unreached': [NERMIN], 'data.seen': [], 'data.coming': [], 'data.complete': true, 'data.quiet': ['m-nermin'] });
    await sleep(1100);
    assert.deepEqual(phone.sms.map(({ to }) => to), others);
  });

  it('goes to everybody when all phones ring and nobody reacts', async () => {
    await start();
    await reach(['m-mehmet', 'm-nermin'], [], []);
    await sleep(600);
    assert.equal(phone.sms.length, 0);
    await sleep(600);
    assert.equal(phone.sms.length, 2);
  });
});

describe('"Yardım lazım"', () => {
  const ask = async (more) => {
    await server.control('config', { 'sos.serverTimeoutMs': 300 });
    await phone.configured(({ sos }) => sos.serverTimeoutMs === 300);
    await send('checkin.ask', more);
    return phone.envelopes.next('checkin.ask');
  };

  it('becomes an SOS when the server does not answer, and then goes out as an SMS too', async () => {
    const question = await ask();
    phone.network.lose();
    const sos = await phone.press(question, 'Yardım lazım');
    assert.equal(sos.id, sosOfHelp(question.data.helpToken));
    assert.equal(phone.sms.length, 2);
    phone.network.back();
    await phone.settled();
    assert.equal(phone.calls.filter(({ path }) => path === '/device/actions').length, 0, 'the button was given up');
  });

  it('becomes an SOS when the question is over', async () => {
    const question = await ask();
    question.notify.actions.find(({ id }) => id === 'help').token = 'expired';
    const sos = await phone.press(question, 'Yardım lazım');
    assert.equal(sos.id, sosOfHelp('expired'));
    assert.equal((await server.control('state')).sos.id, sos.id);
  });

  it('gives that SOS the id both sides can work out', () => {
    assert.equal(sosOfHelp('help-checkin-1'), '708c72d2-29aa-8f73-bd5a-0bb46451b1d9');
  });
});

describe('the end', () => {
  it('stops everything, also what it was still trying', async () => {
    phone.network.lose();
    const waiting = assert.rejects(phone.ok(), /gone/);
    phone.dispose();
    await waiting;
  });

  it('waits with what it has to say while it is switched off', async () => {
    await phone.switchOff({ lastWords: false });
    const later = phone.use('steps');
    await sleep(100);
    assert.equal((await server.calls('activity')).length, 0);
    phone.switchOn();
    await later;
    assert.equal((await server.calls('activity')).length, 1);
  });
});
