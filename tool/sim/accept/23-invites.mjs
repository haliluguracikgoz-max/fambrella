import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { AT, near, soon, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'admin', zeynep: 'child' };

const look = async (person, code) => (await person.app.ask('GET', `/invites/${code}`)).body;
const isDead = async (person, code) => {
  assert.deepEqual(await look(person, code), { valid: false });
  await assert.rejects(person.join(code), { code: 'invite_invalid', status: 422 });
};

export default feature(23, 'Adding people to the family', ({ proves }) => {
  proves('Only adults found a family. Whoever is in one as 13–17, or was in the last one they left, is refused with a sentence that says what to do instead. We ask nobody their age, so somebody who has never joined a family is not known to us as a child.', async ({ household, newcomer }) => {
    const { ayse, zeynep, can, kemal } = await household({ ayse: 'owner', zeynep: 'child', can: 'child', kemal: 'adult' });
    const founds = async ({ app }) => {
      const { status, body } = await app.ask('POST', '/families', { id: randomUUID(), name: 'Yeni ailem' });
      return status === 200 ? 200 : [status, body.error.code, /18.*davet et/s.test(body.error.message)];
    };
    const refused = [403, 'forbidden', true];
    assert.deepEqual(await founds(zeynep), refused);
    await zeynep.post('/leave');
    assert.deepEqual(await founds(zeynep), refused, 'also after leaving');
    await ayse.delete(`/members/${can.id}`);
    assert.deepEqual(await founds(can), refused, 'also when an admin removed him');
    // the last family counts: there she is an adult, because whoever invites her says so
    const elif = await newcomer('elif');
    await elif.found('Demir ailesi');
    await zeynep.join((await elif.invite('adult')).code);
    assert.equal(await founds(zeynep), 200);
    // only an admin makes a child an adult
    await can.join((await ayse.invite('child')).code);
    assert.ok((await can.tries('PATCH', `/members/${can.id}`, { role: 'adult' })) >= 400);
    assert.deepEqual(await founds(can), refused);
    await ayse.patch(`/members/${can.id}`, { role: 'adult' });
    assert.equal(await founds(can), 200);
    await kemal.post('/leave');
    assert.equal(await founds(kemal), 200);
    assert.equal(await founds(await newcomer('nermin')), 200);
  });

  proves('An admin invites by link, QR code, six-character code or e-mail, choosing the role, optionally preparing the person\'s name first.', async ({ household, somebody, dev }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const kemal = somebody('kemal');
    const invite = await mehmet.invite('elder', { name: 'Dede', relation: 'Dede', email: kemal.email });
    assert.match(invite.code, /^[23456789A-HJ-NP-Z]{6}$/);
    assert.ok(invite.url.includes(invite.code));
    const prepared = (await ayse.get()).members.find(({ id }) => id === invite.memberId);
    assert.deepEqual([prepared.status, prepared.displayName, prepared.role, prepared.presence], ['invited', 'Dede', 'elder', null]);
    const mail = await soon(async () => {
      const found = (await dev.mail(kemal.email)).find(({ kind }) => kind === 'invite');
      assert.ok(found, 'no mail');
      return found;
    });
    assert.ok(mail.text.includes(invite.code));

    await kemal.signIn();
    await kemal.join(invite.code);
    assert.equal(kemal.id, invite.memberId, 'he is the one who was prepared');
    assert.equal((await ayse.sees(kemal)).status, 'active');
  });

  proves('An invite works once and for **48 h**; it can be withdrawn.', async ({ household, newcomer, world }) => {
    const { ayse } = await household(FAMILY);
    const [elif, kemal] = [await newcomer('elif'), await newcomer('kemal')];
    const once = await ayse.invite('adult');
    await elif.join(once.code);
    await isDead(kemal, once.code);
    const withdrawn = await ayse.invite('adult', { name: 'Dede' });
    await ayse.delete(`/invites/${withdrawn.id}`);
    await isDead(kemal, withdrawn.code);
    assert.ok(!(await ayse.get()).members.some(({ displayName }) => displayName === 'Dede'), 'the prepared member is still there');
    const old = await ayse.invite('adult');
    await world.pass('47 h', { step: '12 h' });
    assert.equal((await look(kemal, old.code)).valid, true);
    await world.pass('61 min');
    await isDead(kemal, old.code);
    assert.deepEqual(await look(kemal, 'ZZZZZZ'), { valid: false }, 'one that never existed looks the same');
  });

  proves('The code alone is the key, also when it was sent to one address and is opened with another; so it carries every role except *owner* and *admin*. Somebody becomes admin after joining.', async ({ household, newcomer }) => {
    const { ayse } = await household(FAMILY);
    for (const role of ['owner', 'admin']) assert.equal(await ayse.tries('POST', '/invites', { role }), 400);
    const elif = await newcomer('elif');
    const { code } = await ayse.invite('caregiver', { email: 'baska.adres@example.com' });
    await elif.join(code);
    assert.equal((await ayse.sees(elif)).role, 'caregiver');
    await ayse.patch(`/members/${elif.id}`, { role: 'admin' });
    await elif.invite('adult');
  });

  proves('An invite ends when the person who made it leaves, is removed or is no longer an admin.', async ({ household, newcomer }) => {
    const { ayse, mehmet, elif } = await household({ ...FAMILY, elif: 'admin' });
    const kemal = await newcomer('kemal');
    const demoted = await mehmet.invite('adult');
    await ayse.patch(`/members/${mehmet.id}`, { role: 'adult' });
    await isDead(kemal, demoted.code);
    await ayse.patch(`/members/${mehmet.id}`, { role: 'admin' });
    const left = await mehmet.invite('adult');
    await mehmet.post('/leave');
    await isDead(kemal, left.code);
    const removed = await elif.invite('adult');
    await ayse.delete(`/members/${elif.id}`);
    await isDead(kemal, removed.code);
  });

  proves('The invited person signs in with their e-mail, sees who invites them to which family, chooses with whom to share location, and joins.', async ({ household, newcomer }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const { code } = await mehmet.invite('adult', { name: 'Teyze' });
    const elif = await newcomer('elif');
    assert.deepEqual(await look(elif, code), { valid: true, familyName: 'Yılmaz ailesi', inviterName: 'Mehmet', role: 'adult', memberName: 'Teyze' });
    await elif.join(code, { mode: ({ id }) => ({ [ayse.id]: 'precise', [mehmet.id]: 'off', [zeynep.id]: 'approximate' })[id] });
    await elif.phone.configured(({ tracking }) => tracking.enabled, { what: 'that somebody can see her' });
    await elif.phone.goTo(AT.library);
    near((await ayse.locates(elif)).point, AT.library);
    assert.equal(await mehmet.locates(elif), undefined);
    assert.equal((await zeynep.locates(elif)).approximate, true);
  });

  proves('Everyone is told, and the message says in the same breath whether this person can see my position once they share theirs, and opens the sharing screen.', async ({ household, newcomer }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await mehmet.share(zeynep, 'off'); // so he begins with off towards anybody new as well
    const elif = await newcomer('elif');
    await elif.join((await ayse.invite('adult')).code, { mode: 'off' });
    const told = {};
    for (const person of [ayse, mehmet, zeynep]) {
      const message = await person.hears(null, 'Elif');
      assert.equal(message.notify.link, `/sharing?family=${ayse.fid}`);
      told[person.name] = wordsOf(message);
    }
    assert.equal(told['Ayşe'], told.Zeynep, 'it is judged by one\'s own switch, not by hers');
    assert.notEqual(told['Ayşe'], told.Mehmet);
  });

  proves('Towards a new member everybody starts with the most careful setting they have towards any other member, caregivers aside, so with exact sharing if they never limited anything; a pause that is running counts for the new member too and ends for them like for the others; towards a *caregiver* everybody starts with off. Otherwise a second address of the same person would bring back a position that was switched off.', async ({ household, newcomer, world }) => {
    const { ayse, mehmet, zeynep, kemal } = await household({ ...FAMILY, kemal: 'caregiver' });
    const towards = async (person, other) => (await person.list('/shares')).find(({ memberId }) => memberId === other.id).mine.mode;
    for (const person of [ayse, mehmet, zeynep]) assert.equal(await towards(person, kemal), 'off');
    await zeynep.share(mehmet, 'approximate');
    await mehmet.share(zeynep, 'off');
    const elif = await newcomer('elif');
    await elif.join((await ayse.invite('adult')).code);
    assert.deepEqual([await towards(ayse, elif), await towards(zeynep, elif), await towards(mehmet, elif)], ['precise', 'approximate', 'off']);
    await mehmet.phone.goTo(AT.work);
    assert.equal(await elif.locates(mehmet), undefined);

    await ayse.put('/shares', { temp: { mode: 'off', until: world.later('1 h') } }); // a pause towards everybody
    const can = await newcomer('can');
    await can.join((await ayse.invite('adult')).code);
    await ayse.phone.goTo(AT.library);
    for (const viewer of [elif, can]) assert.equal(await viewer.locates(ayse), undefined, `${viewer.name} sees her during the pause`);
    await world.pass('61 min');
    await ayse.phone.goTo(AT.park);
    for (const viewer of [elif, can]) await soon(async () => near((await viewer.locates(ayse))?.point, AT.park));
  });

  proves('People can leave; admins can remove; the owner can hand over ownership.', async ({ household }) => {
    const { ayse, mehmet, zeynep, can } = await household({ ...FAMILY, can: 'child' });
    await zeynep.post('/leave');
    await mehmet.delete(`/members/${can.id}`);
    for (const person of [zeynep, can]) assert.equal(await person.tries('GET', ''), 404);
    await ayse.post('/owner', { memberId: mehmet.id });
    await ayse.post('/leave');
    const { members } = await mehmet.get();
    assert.deepEqual(members.map(({ role }) => role), ['owner']);
  });

  proves('A person can belong to more than one family.', async ({ household, newcomer }) => {
    const { ayse, zeynep } = await household(FAMILY);
    const elif = await newcomer('elif');
    await elif.found('Kaya ailesi');
    const second = await elif.invite('adult');
    const first = ayse.fid;
    await zeynep.join(second.code);
    const { memberships } = await zeynep.app.get('/me');
    assert.deepEqual(memberships.map(({ family }) => family.name).sort(), ['Kaya ailesi', 'Yılmaz ailesi']);
    await zeynep.phone.configured(({ owner }) => owner.families.length === 2, { what: 'both families' });
    await zeynep.phone.goTo(AT.school);
    near((await ayse.locates({ id: memberships.find(({ family }) => family.id === first).memberId })).point, AT.school);
    near((await elif.locates(zeynep)).point, AT.school);
    assert.equal(await elif.app.ask('GET', `/families/${first}`).then(({ status }) => status), 404, 'the families know nothing of each other');

    // Out of the first one: phone and widget know nobody of it from then on, and go on for the other.
    const before = memberships.find(({ family }) => family.id === first).memberId;
    await ayse.delete(`/members/${before}`);
    assert.match(wordsOf(await zeynep.hears(null, 'SOS')), /SOS/);
    const { summary, tracking } = await zeynep.phone.configured(({ owner }) => owner.families.length === 1, { what: 'only the other family' });
    assert.equal(summary.familyId, elif.fid);
    assert.doesNotMatch(JSON.stringify(summary), /Ayşe|Mehmet/);
    assert.equal(tracking.enabled, true);
    await zeynep.phone.goTo(AT.park);
    await soon(async () => near((await elif.locates(zeynep)).point, AT.park));
    assert.equal(await ayse.locates({ id: before }), undefined);
  });

  proves('Whoever is removed, and everybody when a family is deleted, is told at once that an SOS no longer reaches anybody there.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await ayse.delete(`/members/${zeynep.id}`);
    assert.match(wordsOf(await zeynep.hears(null)), /SOS/);
    await ayse.app.delete(`/families/${ayse.fid}`);
    for (const person of [ayse, mehmet]) assert.match(wordsOf(await person.hears(null, 'SOS')), /SOS/);
  });
});
