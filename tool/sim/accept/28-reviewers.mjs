// Walks the ways that stand in store/console/reviewer.md, as somebody of Google would with one phone.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { REVIEWERS } from '../lib/server.mjs';
import { AT, SELIN, knows, soon, wordsOf, write } from './stage.mjs';

/** Kate on a phone somewhere in the world. */
async function kate(run, account = 'play') {
  const person = run.person({ name: 'Kate', lang: 'en', ...REVIEWERS[account] });
  await person.signIn({ timezone: 'America/Los_Angeles' });
  await opens(person);
  return person;
}

/** The app on the start page: whose family it is, and who else is in it. */
async function opens(person) {
  const { memberships: [mine] } = await person.app.get('/me');
  Object.assign(person, { fid: mine.family.id, id: mine.memberId });
  await person.screen.open();
  person.family = await person.get();
  person.tom = person.family.members.find(({ displayName }) => displayName === 'Tom');
}

const said = async (person) => (await person.list(`/conversations/${person.fid}/messages`)).map(({ body }) => body);
const forTom = { within: '3 min' };

export default feature(28, 'Whoever tests the app for a shop', ({ also }) => {
  also('Signs in with a code that never changes, also after a wrong one, and finds Tom with two days behind him', async ({ run, world }) => {
    const { email, code } = REVIEWERS.play;
    const { app } = run.person({ name: 'Kate', lang: 'en' }).pickUp();
    await app.askForCode(email);
    await assert.rejects(app.verify(email, '000000'), { code: 'code_invalid' });
    await app.verify(email, code);

    const person = await kate(run);
    assert.equal(person.family.family.name, 'Our family');
    assert.deepEqual(person.family.members.map(({ displayName, role, phone }) => [displayName, role, phone]), [['Kate', 'owner', null], ['Tom', 'adult', null]]);
    assert.deepEqual((await person.list('/places')).map(({ name }) => name).sort(), ['Home', 'Library']);
    assert.ok((await person.locates(person.tom)).point);
    for (const ago of [0, 1]) {
      const { stays } = await person.get(`/members/${person.tom.id}/history?day=${world.today(-ago)}`);
      assert.ok(stays.length > 0, `Tom has no history ${ago} days ago`);
    }
    assert.equal((await said(person)).length, 5);
    assert.equal(await person.tries('POST', '/invites', { role: 'adult' }), 403);
  }, forTom);

  also('SIREN, SOS and ASK arrive 15 seconds later, and any other word is explained', async ({ run, world }) => {
    const person = await kate(run);
    person.screen.close(); // the phone is locked meanwhile
    await write(person, 'SIREN');
    await person.phone.alarms.none();
    await world.pass('16 s');
    await person.phone.alarms.next('siren.start');
    await write(person, 'ask');
    await world.pass('16 s');
    await person.phone.envelopes.next('checkin.ask');
    await write(person, 'Sos');
    await world.pass('16 s');
    assert.match(wordsOf(await person.phone.alarms.next('sos.start')), /Tom/);
    await world.pass('130 s', { step: '10 s' });
    await person.phone.envelopes.next('sos.end');
    await write(person, 'What can you do?');
    await world.pass('16 s');
    await soon(async () => assert.match((await said(person))[0], /SIREN.*SOS.*ASK.*GO/s));
  }, forTom);

  also('GO: he leaves one place, moves on the map and arrives at the other', async ({ run, world }) => {
    const person = await kate(run);
    const { point: before } = await person.locates(person.tom);
    await write(person, 'GO');
    await world.pass('3 min', { step: '15 s' });
    assert.equal((await person.locates(person.tom)).point.motion, 'walking');
    await world.pass('6 min', { step: '15 s' });
    assert.notDeepEqual((await person.locates(person.tom)).point.lat, before.lat);
    for (const kind of ['leave', 'arrive']) await person.phone.envelopes.next(({ type, data }) => type === 'place.event' && data.kind === kind, { what: `Tom's ${kind}` });
  }, forTom);

  also('Tom answers the SOS, the siren and the question of a tester', async ({ run, world }) => {
    const person = await kate(run);
    await person.phone.goTo(AT.library);
    await person.phone.sos();
    await world.pass('12 s');
    await person.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.coming.includes(person.tom.id), { what: 'that Tom is coming' });
    await person.phone.safe();
    await person.make('/sirens', { memberIds: [person.tom.id] });
    await person.make('/checkins', { memberIds: [person.tom.id] });
    await world.pass('12 s');
    await soon(async () => assert.equal((await person.list('/sirens'))[0].targets[0].state, 'answered'));
    await soon(async () => assert.equal((await person.list('/checkins?state=recent'))[0].state, 'ok'));
  }, forTom);

  also('No number can be saved but on the phone it was typed on, which then sends its SOS there', async ({ run }) => {
    const [person, other] = [await kate(run), await kate(run)];
    assert.equal((await person.app.ask('PATCH', '/me', { phone: SELIN.phone })).status, 409);
    await knows(person, SELIN);
    await person.phone.configured(({ sos }) => sos.smsRecipients.length === 1, { what: 'the number' });
    assert.deepEqual((await other.phone.fetchConfig(), other.phone.config.sos.smsRecipients), []);
    assert.deepEqual(await other.list(`/members/${other.id}/emergency-contacts`), []);
    person.network.lose();
    const pressed = person.phone.sos();
    await soon(() => assert.deepEqual(person.phone.sms.map(({ to }) => to), [SELIN.phone]), { within: '12 s' });
    person.network.back();
    await pressed;
    await person.phone.safe();
  }, forTom);

  also('Reports, blocks, deletes the family and the account, and the next one finds everything as it was', async ({ run, world }) => {
    const person = await kate(run);
    const [message] = await person.list(`/conversations/${person.fid}/messages`);
    await person.make('/reports', { kind: 'message', targetId: message.id, reason: 'other' });
    const talk = await person.post('/conversations', { memberId: person.tom.id });
    await person.patch(`/conversations/${talk.id}`, { blocked: true });
    await write(person, 'Not for the next one');
    await person.app.delete(`/families/${person.fid}`);
    await person.app.delete('/me', { confirm: true });
    person.dispose();
    await world.pass('6 min'); // so long Tom believes that somebody still waits for him

    const next = await kate(run);
    assert.equal(next.fid, person.fid);
    assert.equal(next.family.members.length, 2);
    assert.ok(!(await said(next)).includes('Not for the next one'));
  }, forTom);

  also('The second account finds the page that sells, and with a licence the same family behind it', async ({ run, dev, world }) => {
    const person = await kate(run, 'buy');
    assert.equal((await person.app.get('/me')).licence.state, 'ended');
    assert.equal((await person.app.ask('GET', `/families/${person.fid}/locations`)).status, 402);
    await dev.licence(person.email, 'active');
    await soon(async () => assert.ok((await person.locates(person.tom)).point));
    await write(person, 'siren');
    await world.pass('16 s');
    await person.phone.alarms.next('siren.start');
    await dev.licence(person.email, 'ended');
  }, forTom);

  also('Neither sees nor changes anything of a real family, and a real family has no Tom', async ({ run, world, household }) => {
    const { ayse, mehmet } = await household({ ayse: 'owner', mehmet: 'adult' });
    const person = await kate(run);
    for (const path of ['', '/locations', '/feed']) assert.equal((await person.app.ask('GET', `/families/${ayse.fid}${path}`)).status, 404);
    const { code } = await ayse.invite('adult');
    assert.equal((await person.app.ask('POST', `/invites/${code}/accept`, { displayName: 'Kate', mode: 'off' })).status, 403);
    await write(ayse, 'siren', { id: randomUUID() });
    await world.pass('20 s');
    await mehmet.phone.alarms.none();
    assert.equal((await ayse.get()).members.length, 2);
  }, forTom);
});
