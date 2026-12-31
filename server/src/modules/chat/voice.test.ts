import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { LANGS, media } from '../../db/schema/index.ts';
import type { Client } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';
import { conversation, joinLater, leave, openWith, readers } from './testing.ts';

const kit = await createKit();

/** The first bytes of a real recording; the rest does not matter to us. */
const recording = (size = 2000) =>
  Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A \0\0\0\0'), Buffer.alloc(size, 7)]);
const WAVE = [3, 40, 100, 0];

async function upload(who: TestMember, bytes: Buffer) {
  const edge = 'edge-of-the-parts';
  const head = `--${edge}\r\ncontent-disposition: form-data; name="file"; filename="a.exe"\r\n\r\n`;
  const response = await kit.app.inject({
    method: 'POST',
    url: `/v1/families/${who.familyId}/media`,
    headers: { ...(await who.user.bearer()), 'content-type': `multipart/form-data; boundary=${edge}` },
    payload: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${edge}--\r\n`)]),
  });
  await kit.settle();
  return { status: response.statusCode, body: response.json() };
}

const voice = (mediaId: string, id: string = randomUUID()) => ({
  id,
  kind: 'voice',
  voice: { mediaId, ms: 18_400, wave: WAVE },
});
const sendTo = (who: Client, conversationId: string, message: object) =>
  who.post(`/conversations/${conversationId}/messages`, message);
const file = (who: { user: TestUser }, id: string) => who.user.get(`/media/${id}`);

describe('a recording', () => {
  test('is sent once and heard by those who are in the conversation', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const id = await openWith(ayse, mehmet);
    const bytes = recording();

    const { mediaId, url } = (await upload(ayse, bytes)).body;
    expect(url).toBe(`${kit.ctx.env.API_URL}/v1/media/${mediaId}`);
    // As long as it is not sent, it is nobody's business.
    for (const one of [ayse, mehmet]) await file(one, mediaId).fails('not_found');
    const sent = await sendTo(ayse, id, voice(mediaId));

    expect(sent).toMatchObject({ kind: 'voice', body: null, voice: { mediaId, ms: 18_400, wave: WAVE } });
    expect(kit.pushes(mehmet)).toMatchObject([{ title: 'Ayşe', body: 'Sesli mesaj, 0:18' }]);
    for (const one of [ayse, mehmet]) {
      const answer = await file(one, mediaId).raw();
      expect(answer.headers).toMatchObject({ 'content-type': 'audio/mp4', 'cache-control': 'no-store' });
      expect(answer.rawPayload.equals(bytes)).toBe(true);
    }
    for (const one of [can, kemal]) await file(one, mediaId).fails('not_found');
    const stranger = await kit.app.inject({ method: 'GET', url: `/v1/media/${mediaId}` });
    expect(stranger.statusCode).toBe(401);
  });

  test('is announced in the language of everybody, with the name only as the face', async () => {
    const { mehmet, ...others } = await kit.family({
      name: 'Bizimkiler',
      members: { mehmet: 'owner', ...readers },
    });
    const { mediaId } = (await upload(mehmet, recording())).body;
    await sendTo(mehmet, mehmet.familyId, voice(mediaId));

    const said = Object.fromEntries(
      LANGS.map((lang) => {
        const [push] = kit.pushes(others[lang]);
        expect(push).toMatchObject({ title: 'Bizimkiler', notify: { face: { name: 'Mehmet' } } });
        return [lang, push?.body];
      }),
    );
    expect(said).toEqual({
      tr: 'Sesli mesaj, 0:18',
      en: 'Voice message, 0:18',
      fr: 'Message vocal, 0:18',
      de: 'Sprachnachricht, 0:18',
      es: 'Mensaje de voz, 0:18',
      pt: 'Áudio, 0:18',
      ar: 'رسالة صوتية، 0:18',
    });
  });

  test('not by somebody who came later, nor by somebody who has left', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { mediaId } = (await upload(ayse, recording())).body;
    await sendTo(ayse, ayse.familyId, voice(mediaId));
    await kit.clock.advance('1m');

    const nermin = await joinLater(kit, ayse.familyId, 'Nermin');
    await file(nermin, mediaId).fails('not_found');
    await file(mehmet, mediaId);
    await leave(kit, mehmet);
    await file(mehmet, mediaId).fails('not_found');
  });

  test('of somebody else, or one that is already used, cannot be sent', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { mediaId } = (await upload(ayse, recording())).body;

    const problem = await sendTo(mehmet, ayse.familyId, voice(mediaId)).fails('invalid_request');
    expect(problem.message).toBe('Bu ses kaydı artık yok. Tekrar kaydedip gönderebilirsin.');
    const first = voice(mediaId);
    await sendTo(ayse, ayse.familyId, first);
    await sendTo(ayse, ayse.familyId, first);
    await sendTo(ayse, ayse.familyId, voice(mediaId)).fails('invalid_request');
    await sendTo(ayse, ayse.familyId, voice(randomUUID())).fails('invalid_request');
    expect((await conversation(mehmet, ayse.familyId)).unread).toBe(1);
  });

  test('has a length and a wave that make sense', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { mediaId } = (await upload(ayse, recording())).body;
    for (const wrong of [
      { ms: 0 },
      { ms: 126_000 },
      { wave: [] },
      { wave: [101] },
      { wave: Array.from({ length: 121 }, () => 1) },
    ]) {
      const message = voice(mediaId);
      Object.assign(message.voice, wrong);
      await sendTo(ayse, ayse.familyId, message).fails('invalid_request');
    }
  });

  test('is gone after 90 days, and the message says so', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { mediaId } = (await upload(ayse, recording())).body;
    await sendTo(ayse, ayse.familyId, voice(mediaId));

    await kit.clock.jump('89d');
    await cleanUp();
    await file(mehmet, mediaId);
    await kit.clock.jump('25h');
    await cleanUp();

    await file(mehmet, mediaId).fails('not_found');
    const { last } = await conversation(mehmet, ayse.familyId);
    expect(last).toMatchObject({
      kind: 'voice',
      deletedAt: null,
      removed: false,
      voice: { mediaId: null, ms: 18_400, wave: WAVE },
    });
  });

  test('is gone at once when the message is deleted, and the file within the hour', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { mediaId } = (await upload(ayse, recording())).body;
    const { id } = await sendTo(ayse, ayse.familyId, voice(mediaId));

    await ayse.delete(`/messages/${id}`);

    for (const one of [ayse, mehmet]) await file(one, mediaId).fails('not_found');
    expect((await conversation(mehmet, ayse.familyId)).last).toMatchObject({ voice: null });
    await kit.clock.advance('61m');
    await cleanUp();
    expect(await stored(mediaId)).toBe(false);
  });

  test('waits a week for its message, because the phone may be without a network', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const [late, never] = [(await upload(ayse, recording())).body, (await upload(ayse, recording())).body];

    await kit.clock.jump('6d');
    await cleanUp();
    await sendTo(ayse, ayse.familyId, voice(late.mediaId));
    await kit.clock.jump('26h');
    await cleanUp();

    expect(await stored(late.mediaId)).toBe(true);
    expect(await stored(never.mediaId)).toBe(false);
  });
});

describe('uploading', () => {
  test('only what we can play, whatever the phone calls it', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });

    const program = await upload(ayse, Buffer.from('MZ this program cannot be run in DOS mode'));
    const photo = await upload(ayse, Buffer.from([0xff, 0xd8, 0xff, ...Buffer.alloc(40)]));

    for (const { status, body } of [program, photo]) {
      expect(status).toBe(400);
      expect(body.error.message).toBe('Bu dosya türünü açamıyoruz.');
    }
  });

  test('not too much', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    for (const size of [3 * 1024 * 1024 + 1, 9 * 1024 * 1024]) {
      const { status, body } = await upload(ayse, recording(size));
      expect(status).toBe(400);
      expect(body.error.message).toBe('Bu dosya çok büyük. Daha küçük bir dosya seç.');
    }
  });

  test('and not into the family of somebody else', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const attempt = await upload({ ...kemal, familyId: ayse.familyId }, recording());
    expect(attempt.status).toBe(404);
  });
});

describe('a photo of a person', () => {
  test('is for the person and their family; a signed address needs no sign-in', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const bytes = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 1]),
      Buffer.from([0xff, 0xda, 0, 4, 1, 1, 9, 9, 9, 9, 0xff, 0xd9]),
    ]);
    const { id } = await kit.ctx.media.store({ kind: 'photo', bytes, ownerId: ayse.userId });

    for (const one of [ayse, mehmet])
      expect((await file(one, id)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    await file(kemal, id).fails('not_found');

    const address = new URL(kit.ctx.media.photoUrl(id) ?? '');
    const signed = await kit.app.inject({ method: 'GET', url: address.pathname + address.search });
    expect(signed.statusCode).toBe(200);
    expect(signed.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'cache-control': 'private, max-age=2592000, immutable',
    });
    address.searchParams.set('until', String(Number(address.searchParams.get('until')) + 1));
    const forged = await kit.app.inject({ method: 'GET', url: address.pathname + address.search });
    expect(forged.statusCode).toBe(404);
  });
});

/** The hourly clean-up, now. */
async function cleanUp(): Promise<void> {
  await kit.ctx.jobs.schedule({
    key: 'system:cleanup',
    kind: 'system.cleanup',
    runAt: kit.clock.now(),
    payload: {},
  });
  await kit.settle();
}

async function stored(id: string): Promise<boolean> {
  const rows = await kit.ctx.db.select({ id: media.id }).from(media);
  return rows.some((row) => row.id === id);
}
