import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { file } from '../lib/app.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, PIXEL, everythingOf, ids, near, recording, soon, talkOf, wordsOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

const read = async (person, talk = person.fid) => person.list(`/conversations/${talk}/messages`);
const find = async (person, id, talk) => (await read(person, talk)).find((message) => message.id === id);

/** Any word that tells of a report, or that somebody else had a hand in it. */
const REPORT = /bildir|şikâyet|şikayet|[iİ]hbar|\breport|kısıtla|askıya|suspend|\b(biz|tarafımızdan|destek|support|moderat)/i;

/** Reports it, and gives the id with which we find the report. */
async function reported(person, kind, targetId) {
  const id = randomUUID();
  await person.post('/reports', { id, kind, targetId, reason: 'harassment', note: 'Beni korkuttu' });
  return id;
}

/** What everybody else in the family has got since `clear`, and all they can look up. */
async function noticed(person, world) {
  const { phone, screen } = person;
  return JSON.stringify([phone.envelopes.all(), screen.events.all(), await everythingOf(person, world), await person.list('/feed'), (await person.app.get('/notifications')).items]);
}

export default feature(4, 'Chat', ({ proves, onPhone }) => {
  proves('One family conversation and private ones between two members.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await write(ayse, 'Akşama kim geliyor?');
    for (const person of [mehmet, zeynep]) await person.hears('chat', 'Akşama kim geliyor?');
    const secret = await write(ayse, 'Zeynep’e sürpriz yapalım', { to: mehmet });
    await mehmet.hears('chat', 'Zeynep’e sürpriz yapalım');
    await zeynep.hearsNothing('chat');
    const talk = talkOf(ayse, mehmet);
    assert.ok(await find(mehmet, secret.id, talk));
    assert.equal(await zeynep.tries('GET', `/conversations/${talk}/messages`), 404);
    assert.equal(await zeynep.tries('POST', `/conversations/${talk}/messages`, { id: randomUUID(), kind: 'text', body: 'Merhaba' }), 404);
    assert.ok(!JSON.stringify(await zeynep.list('/conversations')).includes(talk));
  });

  proves('Text, voice messages up to **2 min** (hold to record, slide to cancel, play at 1x, 1.5x, 2x, waveform), and one-tap quick replies the person can edit.', async ({ household, newcomer }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const { mediaId } = await ayse.post('/media', recording());
    const speak = (ms) => ayse.make(`/conversations/${ayse.fid}/messages`, { kind: 'voice', voice: { mediaId, ms, wave: [3, 9, 14, 7, 2] } });
    const { id } = await speak(120_000);
    const { voice } = await find(mehmet, id);
    assert.deepEqual([voice.ms, voice.wave], [120_000, [3, 9, 14, 7, 2]]);
    assert.equal((await mehmet.app.ask('GET', `/media/${mediaId}`)).status, 200);
    assert.equal((await (await newcomer('elif')).app.ask('GET', `/media/${mediaId}`)).status, 404);
    await assert.rejects(speak(120_500), { status: 400 });

    await ayse.put('/quick-replies', { items: ['Kapıdayım', 'Tamam'] });
    assert.deepEqual(await ayse.list('/quick-replies'), ['Kapıdayım', 'Tamam']);
    await write(ayse, 'Kapıdayım', { kind: 'quick' });
    await mehmet.hears('chat', 'Kapıdayım');
  });

  proves('Defaults: "Yoldayım", "Geldim", "5 dakikaya oradayım", "Seni arayacağım", "Tamam", "Şu an müsait değilim".', async ({ household }) => {
    const { zeynep } = await household(FAMILY);
    assert.deepEqual(await zeynep.list('/quick-replies'), ['Yoldayım', 'Geldim', '5 dakikaya oradayım', 'Seni arayacağım', 'Tamam', 'Şu an müsait değilim']);
  });

  proves('Works offline: messages wait and send themselves once.', async ({ household }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const id = randomUUID();
    ayse.network.lose();
    const sent = ayse.app.deliver('POST', `/families/${ayse.fid}/conversations/${ayse.fid}/messages`, { id, kind: 'text', body: 'Metrodayım' });
    ayse.network.loseAnswers = 2; // it arrives, but the phone does not get to know
    ayse.network.back();
    assert.equal((await sent).status, 200);
    await mehmet.hears('chat', 'Metrodayım');
    await mehmet.hearsNothing('chat');
    assert.equal((await read(mehmet)).filter(({ body }) => body === 'Metrodayım').length, 1);
  });

  proves('Shows sent, delivered, read.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    mehmet.network.lose();
    zeynep.network.lose();
    await ayse.screen.open();
    const { id } = await write(ayse, 'Süt alır mısın?', { to: mehmet });
    const talk = talkOf(ayse, mehmet);
    const marks = async () => {
      const { deliveredTo, readBy } = await find(ayse, id, talk);
      return [deliveredTo, readBy];
    };
    assert.deepEqual(await marks(), [[], []]);
    mehmet.network.back();
    await mehmet.hears('chat', 'Süt alır mısın?');
    await ayse.screen.events.next(({ type, data }) => type === 'chat.status' && data.memberId === mehmet.id && data.deliveredUpTo, { what: '"iletildi"' });
    assert.deepEqual(await marks(), [[mehmet.id], []]);
    await mehmet.post(`/conversations/${talk}/read`, { messageId: id });
    await ayse.screen.events.next(({ type, data }) => type === 'chat.status' && data.memberId === mehmet.id && data.readUpTo, { what: '"okundu"' });
    assert.deepEqual(await marks(), [[mehmet.id], [mehmet.id]]);
  });

  proves('A sender can delete their message for everyone.', async ({ household }) => {
    const { ayse, mehmet } = await household(FAMILY);
    await mehmet.screen.open();
    const { id } = await write(ayse, 'Yanlış kişiye yazdım');
    assert.ok((await mehmet.tries('DELETE', `/messages/${id}`)) >= 400);
    await ayse.delete(`/messages/${id}`);
    await mehmet.screen.events.next(({ type, data }) => type === 'chat.message' && data.message.id === id && data.message.deletedAt, { what: 'the deletion' });
    const left = await find(mehmet, id);
    assert.ok(left.deletedAt);
    assert.ok(!JSON.stringify(await read(mehmet)).includes('Yanlış kişiye'));
  });

  proves('Somebody who joins later does not see what was written before.', async ({ household, newcomer }) => {
    const { ayse } = await household(FAMILY);
    await write(ayse, 'Doğum günü için plan yapalım');
    const elif = await newcomer('elif');
    await elif.join((await ayse.invite('adult')).code);
    await write(ayse, 'Hoş geldin');
    await elif.hears('chat', 'Hoş geldin');
    const seen = JSON.stringify([await read(elif), await elif.list('/conversations'), await elif.list('/feed')]);
    assert.ok(seen.includes('Hoş geldin'));
    assert.ok(!seen.includes('Doğum günü'));
  });

  proves('A message, a photo or a person can be reported from the message or the person\'s page. The report goes to us, never to the family\'s admin, and nobody in the family learns of it.', async ({ household, dev, settled }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await mehmet.app.put('/me/photo', file(PIXEL));
    const bad = await write(mehmet, 'Çok kötü bir söz');
    for (const { screen } of [ayse, mehmet, zeynep]) await screen.open();
    for (const person of [ayse, zeynep]) await person.hears('chat', 'Çok kötü');
    await settled(); // the marks of the message have come
    await sleep('500 ms');
    for (const { phone, screen } of [ayse, mehmet, zeynep]) {
      phone.envelopes.clear();
      screen.events.clear();
    }
    for (const [kind, targetId] of [['message', bad.id], ['photo', mehmet.id], ['member', mehmet.id]]) {
      const id = randomUUID();
      assert.equal(await zeynep.tries('POST', '/reports', { id, kind, targetId, reason: 'harassment', note: 'Beni korkuttu' }), 204);
      const mail = await soon(async () => {
        const found = (await dev.mail()).find(({ kind: what, text }) => what === 'report' && text.includes(id));
        assert.ok(found, 'no mail to us');
        return found;
      });
      assert.ok(!/Çok kötü|Beni korkuttu|Mehmet|Zeynep|example\.com/.test(`${mail.subject} ${mail.text}`), mail.text);
    }
    for (const { phone, screen } of [ayse, mehmet]) {
      await phone.envelopes.none();
      await screen.events.none(undefined, { during: 0 });
    }
    assert.ok(!JSON.stringify([await ayse.list('/feed'), await mehmet.app.get('/me/export')]).includes('korkuttu'));
  });

  proves('A person can also be blocked in the private conversation; SOS, siren and location stay as they are, and the dialog says so.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await mehmet.phone.goTo(AT.work);
    const talk = talkOf(zeynep, mehmet);
    await write(mehmet, 'Selam', { to: zeynep });
    await zeynep.patch(`/conversations/${talk}`, { blocked: true });
    zeynep.phone.envelopes.clear();
    assert.ok((await mehmet.tries('POST', `/conversations/${talk}/messages`, { id: randomUUID(), kind: 'text', body: 'Neden yazmıyorsun' })) >= 400);
    const his = (await mehmet.list('/conversations')).find(({ id }) => id === talk);
    assert.deepEqual([his.writable, his.blocked], [false, false], 'he reads the same as about somebody who has left');
    await zeynep.hearsNothing('chat');
    await write(mehmet, 'Herkese merhaba');
    await zeynep.hears('chat', 'Herkese merhaba');

    near((await zeynep.locates(mehmet)).point, AT.work);
    await mehmet.make('/sirens', { memberIds: [zeynep.id], message: 'Cevap ver' });
    const siren = await zeynep.phone.alarms.next('siren.start');
    assert.ok(!JSON.stringify(siren).includes('Cevap ver'), 'his words get around the block');
    await mehmet.phone.sos();
    await zeynep.phone.alarms.next('sos.start');
    await ayse.phone.alarms.next('sos.start');
  });

  proves('Reasons: insult or harassment, sexual content, harm to a child, danger, something else.', async ({ household }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const report = (reason) => ayse.tries('POST', '/reports', { id: randomUUID(), kind: 'member', targetId: mehmet.id, reason });
    for (const reason of ['harassment', 'sexual', 'child', 'danger', 'other']) assert.equal(await report(reason), 204, reason);
    assert.equal(await report('spam'), 400);
  });

  onPhone('With "danger" the dialog says first that nobody reads this at once, and shows the emergency number.', 'the dialog');

  proves('After a report we can take away the message, the recording or the photo, suspend the account or close it (`server/scripts/reports.ts`). In the place of the message stands "Bu mesaj kaldırıldı", for its author too.', async ({ household, server }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const decide = (...args) => server.script('reports', ...args);
    await mehmet.app.put('/me/photo', file(PIXEL));
    const { mediaId } = await mehmet.post('/media', recording());
    const spoken = await mehmet.make(`/conversations/${mehmet.fid}/messages`, { kind: 'voice', voice: { mediaId, ms: 4000, wave: [3, 9] } });
    const written = await write(mehmet, 'Çok kötü bir söz', { to: zeynep });
    const photoOf = async () => (await zeynep.sees(mehmet)).avatar.photoUrl;
    assert.ok(await photoOf());
    for (const { screen } of [mehmet, zeynep]) await screen.open();
    for (const [message, people, talk] of [[written, [mehmet, zeynep], talkOf(zeynep, mehmet)], [spoken, [ayse, mehmet, zeynep], zeynep.fid]]) {
      const id = await reported(zeynep, 'message', message.id);
      assert.match(await decide('remove', id), /To go on/); // without --yes it only says what it means
      assert.equal((await find(mehmet, message.id, talk)).deletedAt, null);
      await decide('remove', id, '--yes');
      await mehmet.screen.events.next(({ type, data }) => type === 'chat.message' && data.message.id === message.id && data.message.removed === true, { what: 'that it was removed' });
      for (const person of people) {
        const left = await find(person, message.id, talk);
        assert.deepEqual([left.removed, left.body, left.voice, Boolean(left.deletedAt)], [true, null, null, true], person.name);
      }
    }
    assert.equal((await ayse.app.ask('GET', `/media/${mediaId}`)).status, 404);
    // a message he deletes himself looks different
    const own = await write(mehmet, 'Vazgeçtim');
    await mehmet.delete(`/messages/${own.id}`);
    assert.notEqual((await find(ayse, own.id)).removed, true);

    await decide('remove', await reported(zeynep, 'photo', mehmet.id), '--yes');
    await soon(async () => assert.equal(await photoOf(), null));

    // suspended: he can do nothing to anybody, and is as safe as before
    const about = await reported(zeynep, 'member', mehmet.id);
    await decide('suspend', about, '--yes');
    const tries = async () => [
      await mehmet.tries('POST', `/conversations/${mehmet.fid}/messages`, { id: randomUUID(), kind: 'text', body: 'Merhaba' }),
      await mehmet.tries('POST', '/checkins', { id: randomUUID(), memberIds: ids(zeynep) }),
      await mehmet.tries('POST', '/sirens', { id: randomUUID(), memberIds: ids(ayse) }),
    ];
    assert.deepEqual(await tries(), [403, 403, 403]);
    await mehmet.phone.goTo(AT.work);
    near((await zeynep.locates(mehmet)).point, AT.work);
    await mehmet.phone.sos();
    for (const { phone } of [ayse, zeynep]) await phone.alarms.next('sos.start');
    await mehmet.phone.safe();
    await decide('restore', about);
    assert.deepEqual(await tries(), [200, 200, 200]);

    await decide('close-account', about, '--yes');
    await soon(() => assert.equal(mehmet.phone.signedOut, true));
    assert.equal((await mehmet.app.ask('GET', '/me')).status, 401);
    assert.equal((await ayse.get()).members.some(({ displayName }) => displayName === 'Mehmet'), false);
  }, { within: '3 min' });

  proves('Nobody in the family is told that there was a report, by whom, or that it was us who closed an account. Only whoever we suspend reads that it is because of a report, but not whose.', async ({ household, server, world }) => {
    const { ayse, mehmet, zeynep, can } = await household({ ...FAMILY, can: 'child' });
    const bad = await write(can, 'Çok kötü bir söz');
    await write(mehmet, 'Selam');
    for (const { phone, screen } of [ayse, mehmet, can]) {
      await screen.open();
      phone.envelopes.clear();
    }
    await server.script('reports', 'remove', await reported(zeynep, 'message', bad.id), '--yes');
    const about = await reported(zeynep, 'member', can.id);
    await server.script('reports', 'suspend', about, '--yes');
    for (const person of [ayse, mehmet, can]) {
      await person.phone.envelopes.none(({ notify }) => notify);
      if (person !== can) assert.doesNotMatch(await noticed(person, world), REPORT, `${person.name} is told`);
    }
    const { notice } = (await can.list('/conversations')).find(({ id }) => id === can.fid);
    assert.match(notice, /bildirim/);
    const his = JSON.stringify([can.phone.envelopes.all(), can.screen.events.all(), await everythingOf(can, world)]);
    assert.ok(!his.includes('korkuttu'));
    assert.doesNotMatch(notice, /Zeynep/);
    // Mehmet deletes his account himself, Can's is closed by us, and Ayşe reads the same about both.
    await mehmet.app.delete('/me', { confirm: true });
    const own = wordsOf(await ayse.hears('family', 'Mehmet')).replaceAll('Mehmet', 'X');
    await server.script('reports', 'close-account', about, '--yes');
    const closed = wordsOf(await ayse.hears('family', 'Can')).replaceAll('Can', 'X');
    assert.equal(closed, own);
    assert.doesNotMatch(await noticed(ayse, world), REPORT);
    const entries = (await ayse.list('/feed')).filter(({ type }) => type === 'member.left').map(({ actorId, data }) => [actorId === null, Object.keys(data).sort()]);
    assert.deepEqual(entries[0], entries[1]);
  }, { within: '2 min' });

  proves('Harm to a child is read first by us, within 24 hours.', async ({ household, dev }) => {
    const { ayse, mehmet } = await household(FAMILY);
    const id = randomUUID();
    await ayse.post('/reports', { id, kind: 'member', targetId: mehmet.id, reason: 'child' });
    await soon(async () => {
      const { subject } = (await dev.mail()).find(({ kind, text }) => kind === 'report' && text.includes(id));
      assert.match(subject, /^\W*(\w+\W+){0,3}child/i);
    });
  });
});
