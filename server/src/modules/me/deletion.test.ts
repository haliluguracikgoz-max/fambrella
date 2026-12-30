import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { families, users } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from '../auth/testing.ts';
import { stories } from '../sos/testing.ts';

const kit = await createKit({ env: BEHIND_PROXY });
const { newPhone } = createPhones(kit);
const { help, end } = stories(kit);
const { ctx, clock } = kit;

const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult' } });
const exists = async ({ userId }: { userId: string }) =>
  (await ctx.db.select().from(users).where(eq(users.id, userId))).length === 1;
const SURE = { confirm: true };

describe('deleting the account in the app', () => {
  test('takes it away at once, and the family reads who is gone', async () => {
    const { ayse, zeynep } = await home();
    for (const body of [undefined, {}, { confirm: false }]) {
      await zeynep.user.delete('/me', body).fails('invalid_request');
    }
    expect(await exists(zeynep)).toBe(true);
    await zeynep.user.delete('/me', SURE);
    expect(await exists(zeynep)).toBe(false);
    // Whoever did not hear the answer finds that the account is gone.
    await zeynep.user.delete('/me', SURE).fails('unauthorized');
    expect(zeynep.phone.closeCode).toBe(4401);
    expect(kit.pushes(ayse).map((push) => push.title)).toEqual(['Zeynep aileden ayrıldı']);
    expect((await ayse.get('/')).members.map((one: Json) => one.displayName)).toEqual(['Ayşe', 'Mehmet']);
  });

  test('an owner first hands the family over to somebody or deletes it', async () => {
    const { ayse, mehmet } = await home();
    const { ayse: ofTwo, kemal } = await kit.family({
      name: 'Kaya',
      members: { ayse: { role: 'owner', user: ayse.user }, kemal: 'adult' },
    });
    const alone = (await kit.family({ name: 'Boş', members: { ayse: { role: 'owner', user: ayse.user } } }))
      .ayse;

    const { message, details } = await ayse.user.delete('/me', SURE).fails('conflict');
    expect(message).toBe(
      'Başka üyeleri olan bir ailenin kurucususun. Önce kuruculuğu devret ya da aileyi sil.',
    );
    expect(details.families).toHaveLength(2);
    expect(details.families).toEqual(
      expect.arrayContaining([
        { id: ayse.familyId, name: 'Yılmaz' },
        { id: ofTwo.familyId, name: 'Kaya' },
      ]),
    );
    await ayse.post('/owner', { memberId: mehmet.id });
    expect((await ayse.user.delete('/me', SURE).fails('conflict')).details.families).toEqual([
      { id: ofTwo.familyId, name: 'Kaya' },
    ]);
    expect(await exists(ayse)).toBe(true);
    await ofTwo.delete('/');
    await ayse.user.delete('/me', SURE);

    expect(await exists(ayse)).toBe(false);
    expect((await mehmet.get('/')).members).toHaveLength(2);
    await kemal.get('/').fails('not_found');
    for (const familyId of [ofTwo.familyId, alone.familyId]) {
      expect(await ctx.db.select().from(families).where(eq(families.id, familyId))).toEqual([]);
    }
  });

  test('whoever becomes the owner at this very moment still looks after the family, or is already gone', async () => {
    const { ayse, mehmet } = await home();
    const [handed, deleted] = await Promise.all([
      ayse.post('/owner', { memberId: mehmet.id }).raw(),
      mehmet.user.delete('/me', SURE).raw(),
    ]);
    const answers = [handed.statusCode, deleted.statusCode];
    expect([
      [200, 409],
      [404, 204],
    ]).toContainEqual(answers);
    const owner = (await ayse.get('/')).members.find((one: Json) => one.role === 'owner');
    expect(owner.id).toBe(answers[0] === 200 ? mehmet.id : ayse.id);
  });

  test('never silences an SOS: help goes on, and whoever was called still hears how it ended', async () => {
    const { ayse, mehmet, zeynep } = await home();
    const { id } = await help(zeynep);
    await mehmet.phone.offline();
    await zeynep.user.delete('/me', SURE);
    await zeynep.user.get('/me').fails('unauthorized');
    expect((await ayse.user.get('/me/sos')).items).toMatchObject([{ id, endedAt: null }]);

    await end(zeynep, id);
    await clock.advance('5m');
    expect(await exists(zeynep)).toBe(false);
    await mehmet.phone.online();
    const heard = kit.pushes(mehmet).map((push) => push.type);
    expect(heard).toContain('sos.end');
  });
});

describe('deleting the account on the website', () => {
  /** Zeynep has the app, and somebody sits at a computer and can read her mails. */
  async function zeynepAtComputer() {
    const { ayse, mehmet, zeynep } = await home();
    const computer = newPhone();
    const erase = (code: string, more: Json = {}) =>
      computer.app.post('/auth/delete', { email: zeynep.email, code, ...more });
    return { ayse, mehmet, zeynep, erase, code: () => computer.code(zeynep.email) };
  }

  test('needs the code from the mail, and the same request again is fine', async () => {
    const { ayse, zeynep, erase, code } = await zeynepAtComputer();
    await erase('000000').fails('code_expired');
    const right = await code();
    const wrong = right === '123456' ? '654321' : '123456';
    expect((await erase(wrong).fails('code_invalid')).details).toEqual({ triesLeft: 4 });
    expect(await exists(zeynep)).toBe(true);
    await erase(right);
    expect(await exists(zeynep)).toBe(false);
    await erase(right);
    expect(kit.pushes(ayse).map((push) => push.title)).toEqual(['Zeynep aileden ayrıldı']);
  });

  test('says the same for an address nobody has an account with', async () => {
    const stranger = newPhone();
    const email = `${randomUUID()}@example.com`;
    const code = await stranger.code(email);
    const answer = await stranger.app.post('/auth/delete', { email, code }).raw();
    expect([answer.statusCode, answer.body]).toEqual([204, '']);
  });

  test('a code that has signed somebody in deletes nothing', async () => {
    const { zeynep, erase, code } = await zeynepAtComputer();
    const used = await code();
    await newPhone().enter(zeynep.email, used);
    await erase(used).fails('code_expired');
    expect(await exists(zeynep)).toBe(true);
    await clock.advance('1m');
    await erase(await code());
    expect(await exists(zeynep)).toBe(false);
  });

  test('an owner decides about the family there, with the same code', async () => {
    const { ayse, mehmet } = await zeynepAtComputer();
    const computer = newPhone();
    const code = await computer.code(ayse.email);
    const erase = (more: Json = {}) =>
      computer.app.post('/auth/delete', { email: ayse.email, code, ...more });
    const { details } = await erase().fails('conflict');
    expect(details.families).toEqual([{ id: ayse.familyId, name: 'Yılmaz' }]);
    await erase({ families: 'keep' }).fails('invalid_request');
    expect(await exists(ayse)).toBe(true);
    kit.clear();
    await erase({ families: 'delete' });
    await erase({ families: 'delete' });
    expect(await exists(ayse)).toBe(false);
    expect(await exists(mehmet)).toBe(true);
    await mehmet.get('/').fails('not_found');
    // Their phones must not go on believing that somebody hears their SOS.
    expect(kit.pushes(mehmet, 'family.over')).toHaveLength(1);
  });

  test('somebody who guesses is stopped', async () => {
    const { zeynep, erase, code } = await zeynepAtComputer();
    const right = await code();
    const wrong = right === '123456' ? '654321' : '123456';
    for (const triesLeft of [4, 3, 2, 1, 0]) {
      expect((await erase(wrong).fails('code_invalid')).details).toEqual({ triesLeft });
    }
    await erase(right).fails('code_expired');
    for (let tries = 6; tries < 30; tries += 1) await erase(wrong).fails('code_expired');
    await erase(right).fails('rate_limited');
    expect(await exists(zeynep)).toBe(true);
  });
});
