// The session of the app: one sign-in, and then it never ends by accident.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { App } from '../lib/app.mjs';
import { Dev } from '../lib/dev.mjs';
import { Inbox } from '../lib/inbox.mjs';
import { mentioned, spotted } from '../lib/leaks.mjs';
import { Network } from '../lib/net.mjs';
import { Run } from '../lib/people.mjs';
import { Screen } from '../lib/screen.mjs';
import { addDays, dayOf, momentOf, ms, timeOf, weekday } from '../lib/time.mjs';
import { world } from './mock.mjs';
import { stubServer } from './stub.mjs';

describe('the session', () => {
  let server;
  let app;
  before(async () => (server = await stubServer()));
  after(() => server.stop());
  beforeEach(async () => {
    server.shorten(ms('30 min'));
    app = new App({ world: world(), api: server.api, dev: new Dev(server.api), network: new Network() });
    await app.signIn('ayse@example.com');
    server.log.length = 0;
  });
  const refreshes = () => server.log.filter((line) => line.startsWith('POST /auth/refresh')).length;

  it('begins with the code from the mail', () => {
    assert.equal(app.user.email, 'ayse@example.com');
  });

  it('says what the server had against it', async () => {
    await assert.rejects(app.verify('ayse@example.com', '000000'), (error) => {
      assert.equal(error.code, 'code_invalid');
      assert.equal(error.details.triesLeft, 4);
      return true;
    });
  });

  it('refreshes before the access token runs out, once for many calls', async () => {
    app.forgetAccess();
    await Promise.all([app.get('/me'), app.get('/a'), app.get('/b')]);
    assert.equal(refreshes(), 1);
  });

  it('refreshes when the server no longer takes the access token', async () => {
    server.shorten(-1);
    app.forgetAccess();
    await app.ask('GET', '/me');
    server.shorten(ms('30 min'));
    assert.equal((await app.ask('GET', '/me')).status, 200);
  });

  it('survives a lost answer while refreshing', async () => {
    app.forgetAccess();
    app.network.loseAnswers = 1;
    await assert.rejects(app.get('/me'), { name: 'NoAnswer' });
    await app.get('/me');
    assert.equal(refreshes(), 2);
    app.forgetAccess();
    await app.get('/me');
  });

  it('waits for the internet with what must not be lost', async () => {
    app.network.lose();
    const sent = app.deliver('POST', '/something', {});
    setTimeout(() => app.network.back(), 300);
    assert.equal((await sent).status, 200);
  });

  it('ends when the server has ended it', async () => {
    server.end();
    app.forgetAccess();
    assert.equal((await app.ask('GET', '/me')).status, 401);
    assert.equal(app.session, null);
  });

  it('hears what changes over the live connection', async () => {
    const screen = await new Screen(app).open();
    server.live({ type: 'member.changed', data: { id: 'm-1' } });
    assert.equal((await screen.events.next('member.changed')).data.id, 'm-1');
    screen.close();
  });
});

describe('waiting', () => {
  it('finds what is already here, then waits for what comes, each thing once', async () => {
    const inbox = new Inbox();
    inbox.add({ type: 'a', n: 1 });
    assert.equal((await inbox.next('a')).n, 1);
    setTimeout(() => inbox.add({ type: 'a', n: 2 }), 20);
    assert.equal((await inbox.next('a')).n, 2);
    await inbox.none('a', { during: '50 ms' });
  });

  it('says what came instead', async () => {
    const inbox = new Inbox();
    setTimeout(() => inbox.add({ type: 'b' }), 10);
    await assert.rejects(inbox.next('a', { within: '60 ms' }), /a did not arrive within 0.06 s, but b/);
    await assert.rejects(inbox.none('b', { during: '50 ms' }), /must not arrive/);
  });
});

describe('a run', () => {
  it('lets nobody in any more when it is over', () => {
    const run = new Run({ api: 'http://127.0.0.1:1' });
    run.somebody('ayse');
    run.end();
    assert.equal(run.people.size, 0);
    assert.throws(() => run.somebody('mehmet'), /over/);
  });
});

describe('days', () => {
  const zone = 'Europe/Istanbul';

  it('knows what the clocks on the wall show', () => {
    const at = Date.parse('2026-12-30T21:30:00.000Z');
    assert.equal(dayOf(at, zone), '2026-12-31');
    assert.equal(timeOf(at, zone), '00:30');
    assert.equal(momentOf('2026-12-31', '00:30', zone), at);
  });

  it('gets over the end of summer time', () => {
    assert.equal(new Date(momentOf('2026-10-25', '09:00', 'Europe/Berlin')).toISOString(), '2026-10-25T08:00:00.000Z');
    assert.equal(new Date(momentOf('2026-10-24', '09:00', 'Europe/Berlin')).toISOString(), '2026-10-24T07:00:00.000Z');
  });

  it('counts days and weekdays', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(weekday('2026-12-30'), 3);
    assert.equal(weekday('2027-01-03'), 7);
  });
});

describe('the leak detector', () => {
  const SECRET = { lat: 41.04221, lng: 29.00832 };
  const person = (body) => ({
    email: 'x@example.com',
    run: { dev: { mail: async () => [] } },
    handsets: [{ app: { seen: [{ what: 'GET /somewhere', body }] }, phone: { calls: [], envelopes: new Inbox() }, screen: { events: new Inbox() } }],
  });

  it('finds a position in an object, in a list, in a text and in strings', async () => {
    for (const body of [
      { items: [{ point: { lat: 41.0423, lng: 29.0085 } }] },
      { points: [[1798624800, 41.0421, 29.0083, 12]] },
      { body: 'https://www.google.com/maps?q=41.04220,29.00830' },
      { latitude: '41.0422', longitude: '29.0083' },
    ]) assert.deepEqual(await spotted(person(body), SECRET), ['GET /somewhere']);
  });

  it('leaves a circle a kilometre away alone', async () => {
    assert.deepEqual(await spotted(person({ lat: 41.0512, lng: 29.0101 }), SECRET), []);
  });

  it('finds words', async () => {
    assert.deepEqual(await mentioned(person({ title: 'Can okula vardı' }), 'okul'), ['GET /somewhere']);
    assert.deepEqual(await mentioned(person({ title: 'Can' }), 'okul'), []);
  });
});
