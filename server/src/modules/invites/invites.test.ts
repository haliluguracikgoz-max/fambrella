import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import type { Lang } from '../../core/i18n.ts';
import { plus } from '../../core/time.ts';
import { families, invites, members, notificationPrefs, users } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from '../auth/testing.ts';

const kit = await createKit({ env: BEHIND_PROXY });
const { newPhone, screens } = createPhones(kit);
const { ctx, clock } = kit;

const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'admin', zeynep: 'adult' } });
/** Somebody who has the app and has said their name, and is in no family. */
async function guest(name: string, options: { phone?: string; lang?: Lang } = {}): Promise<TestUser> {
  const { phone, ...rest } = options;
  const person = await kit.user(name, rest);
  await person.patch('/me', { displayName: name, ...(phone && { phone }) });
  return person;
}
const invite = (by: TestMember, more: Json = {}) => by.post('/invites', { role: 'adult', ...more });
const accept = (who: TestUser, { code }: { code: string }, more: Json = {}) =>
  who.post(`/invites/${code}/accept`, { mode: 'off', ...more });
const look = async ({ code }: { code: string }): Promise<Json> => newPhone().app.get(`/invites/${code}`);
/** Nobody can tell from the answers why it does not work. */
const isDead = async (one: { code: string }) => {
  expect(await look(one)).toEqual({ valid: false });
  const { message } = await accept(await guest('Kemal'), one).fails('invite_invalid');
  expect(message).toBe('Bu davet artık geçerli değil. Yeni bir davet iste.');
};
const peopleOf = async (who: TestMember): Promise<Json[]> => (await who.get('/')).members;

describe('from an address to a family', () => {
  test('somebody founds one, invites, and the other one joins with the code from the message', async () => {
    const phone = newPhone();
    const ayse = screens(await phone.signIn('ayse@example.com'));
    await ayse.post('/families', { name: 'Yılmaz' }).fails('invalid_request');
    await ayse.patch('/me', { displayName: 'Ayşe', phone: '+90 555 000 00 01' });
    const { family, me } = await ayse.post('/families', { id: randomUUID(), name: '  Yılmaz ' });
    expect(family.name).toBe('Yılmaz');
    const { code, url } = await ayse.post(`/families/${family.id}/invites`, {
      role: 'elder',
      name: 'Anneanne',
    });
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    expect(url).toBe(`https://www.fambrella.online/i/${code}`);

    const other = newPhone({ lang: 'en' });
    expect(await other.app.get(`/invites/${code}`)).toEqual({
      valid: true,
      familyName: 'Yılmaz',
      inviterName: 'Ayşe',
      role: 'elder',
      memberName: 'Anneanne',
    });
    const nermin = screens(await other.signIn('nermin@example.com'));
    expect((await nermin.get('/me')).memberships).toEqual([]);
    await nermin.patch('/me', { displayName: 'Nermin' });
    await clock.advance('1m');
    const state = await nermin.post(`/invites/${code}/accept`, { mode: 'off' });

    expect(state.members).toMatchObject([
      { id: me, displayName: 'Ayşe', role: 'owner', phone: '+905550000001' },
      { id: state.me, displayName: 'Nermin', role: 'elder', status: 'active', simpleMode: true },
    ]);
    expect((await nermin.get('/me')).memberships).toMatchObject([
      { family: { id: family.id, name: 'Yılmaz' }, memberId: state.me, role: 'elder' },
    ]);
  });
});

describe('an invitation', () => {
  test('is a place in the family that is kept for somebody by name', async () => {
    const { ayse, mehmet } = await home();
    const made = await invite(mehmet, { role: 'elder', name: 'Anneanne', relation: 'Annem' });
    const waiting = (await peopleOf(ayse)).find((one) => one.id === made.memberId);
    expect(waiting).toMatchObject({
      status: 'invited',
      userId: null,
      displayName: 'Anneanne',
      role: 'elder',
      presence: null,
      simpleMode: true,
    });
    expect(kit.events(ayse, 'family.changed')).not.toEqual([]);
    await ayse.patch(`/members/${made.memberId}`, { colorIndex: 7, phone: '+905550000009' });
    await ayse.put(`/members/${made.memberId}/close-contacts`, { memberIds: [mehmet.id] });

    const nermin = await guest('Nermin');
    const { me, members: now } = await accept(nermin, made);

    expect(me).toBe(made.memberId);
    expect(now.find((one: Json) => one.id === me)).toMatchObject({
      status: 'active',
      userId: nermin.id,
      displayName: 'Nermin',
      relation: 'Annem',
      colorIndex: 7,
      phone: '+905550000009',
      closeContactIds: [mehmet.id],
    });
  });

  test('keeps the number of whoever has one, not the one somebody wrote down for them', async () => {
    const { ayse } = await home();
    const made = await invite(ayse, { name: 'Dede' });
    await ayse.patch(`/members/${made.memberId}`, { phone: '+905550000009' });
    const kemal = await guest('Kemal', { phone: '+905550000005' });
    await accept(kemal, made);
    expect((await peopleOf(ayse)).at(-1)).toMatchObject({ displayName: 'Kemal', phone: '+905550000005' });
  });

  test('calls somebody by the name they type, by their own, or as the family does if they have none', async () => {
    const { ayse } = await home();
    const [first, second] = [await guest('Elif'), await kit.user('Can')];
    await accept(first, await invite(ayse, { name: 'Ablam' }), { displayName: 'Elif Abla' });
    await accept(second, await invite(ayse)).fails('invalid_request');
    await clock.advance('1m');
    await accept(second, await invite(ayse, { name: 'Küçük Can' }));
    expect((await peopleOf(ayse)).slice(-2).map((one) => one.displayName)).toEqual([
      'Elif Abla',
      'Küçük Can',
    ]);
  });

  test('can be typed by hand: small letters, spaces and the digits of another keyboard', async () => {
    const { ayse } = await home();
    const made = await invite(ayse);
    const eastern = (text: string) =>
      text.replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));
    const typed = encodeURIComponent(
      ` ${eastern(made.code.slice(0, 3)).toLowerCase()} - ${made.code.slice(3)}`,
    );
    expect(await newPhone().app.get(`/invites/${typed}`)).toMatchObject({ valid: true });
    await (await guest('Elif')).post(`/invites/${typed}/accept`, { mode: 'off' });
  });

  test('makes nobody an admin, because whoever holds the code can use it', async () => {
    const { ayse, zeynep } = await home();
    for (const role of ['owner', 'admin', 'king', undefined]) {
      await ayse.post('/invites', { role }).fails('invalid_request');
    }
    await zeynep.post('/invites', { role: 'adult' }).fails('forbidden');
    await zeynep.get('/invites').fails('forbidden');
  });

  test('stands in the list of the admins until somebody has used it', async () => {
    const { ayse, mehmet } = await home();
    const [plain, named] = [await invite(ayse), await invite(mehmet, { name: 'Dede' })];
    expect((await mehmet.get('/invites')).items).toEqual(expect.arrayContaining([plain, named]));
    await accept(await guest('Kemal'), plain);
    expect((await mehmet.get('/invites')).items).toEqual([named]);
  });
});

describe('an invitation works once', () => {
  test('for whoever comes first, and for nobody after them', async () => {
    const { ayse } = await home();
    const made = await invite(ayse);
    await accept(await guest('Elif'), made);
    await isDead(made);
  });

  test('and answers the same person again, because the answer was lost', async () => {
    const { ayse } = await home();
    const made = await invite(ayse);
    const elif = await guest('Elif');
    const [first, second] = await Promise.all([accept(elif, made), accept(elif, made)]);
    expect(second.me).toBe(first.me);
    expect((await accept(elif, made)).me).toBe(first.me);
    expect(await peopleOf(ayse)).toHaveLength(4);
    expect(kit.pushes(ayse, 'member.joined')).toHaveLength(1);
  });

  test('when two people try it at the same moment', async () => {
    const { ayse } = await home();
    const made = await invite(ayse, { name: 'Dede' });
    const people = await Promise.all([guest('Elif'), guest('Kemal'), guest('Can')]);
    const answers = await Promise.all(people.map((one) => accept(one, made).raw()));
    expect(answers.filter((answer) => answer.statusCode === 200)).toHaveLength(1);
    expect(answers.filter((answer) => answer.statusCode === 422)).toHaveLength(2);
    expect(await peopleOf(ayse)).toHaveLength(4);
  });

  test('and stays good when somebody opens it who is in the family already', async () => {
    const { ayse, zeynep } = await home();
    const made = await invite(ayse);
    await accept(zeynep.user, made).fails('conflict');
    await accept(await guest('Elif'), made);
  });

  test('and not again for whoever has left since', async () => {
    const { ayse } = await home();
    const made = await invite(ayse);
    const elif = await guest('Elif');
    const { me } = await accept(elif, made);
    await ayse.delete(`/members/${me}`);
    await accept(elif, made).fails('invite_invalid');
  });
});

describe('an invitation ends', () => {
  test('after 48 hours', async () => {
    const { ayse } = await home();
    const made = await invite(ayse);
    await clock.jump('47h');
    expect(await look(made)).toMatchObject({ valid: true });
    await clock.jump('61m');
    await isDead(made);
    expect((await ayse.get('/invites')).items).toEqual([]);
  });

  test('when an admin takes it back, and with it the place that was kept', async () => {
    const { ayse, mehmet, zeynep } = await home();
    const made = await invite(ayse, { name: 'Dede' });
    await zeynep.delete(`/invites/${made.id}`).fails('forbidden');
    await mehmet.delete(`/invites/${made.id}`);
    await isDead(made);
    expect(await peopleOf(ayse)).toHaveLength(3);
    await mehmet.delete(`/invites/${made.id}`).fails('not_found');
  });

  test('but one that was used a moment ago cannot be taken back, and the admin learns it', async () => {
    const { ayse } = await home();
    const made = await invite(ayse, { name: 'Dede' });
    await accept(await guest('Kemal'), made);
    const { message } = await ayse.delete(`/invites/${made.id}`).fails('conflict');
    expect(message).toContain('kişi artık ailede');
    expect(await peopleOf(ayse)).toHaveLength(4);
  });

  test('when whoever made it is removed, leaves, is no longer an admin or may not write any more', async () => {
    const { ayse, mehmet } = await home();
    const demoted = await invite(mehmet);
    await ayse.patch(`/members/${mehmet.id}`, { role: 'adult' });
    await isDead(demoted);
    // Being an admin again does not bring it back.
    await ayse.patch(`/members/${mehmet.id}`, { role: 'admin' });
    await isDead(demoted);

    const limited = await invite(mehmet);
    await ctx.accounts.suspend(mehmet.userId);
    await isDead(limited);
    const { message } = await mehmet.post('/invites', { role: 'adult' }).fails('forbidden');
    expect(message).toContain('support@fambrella.online');
    await ctx.accounts.restore(mehmet.userId);
    expect(await look(limited)).toMatchObject({ valid: true });

    await ayse.delete(`/members/${mehmet.id}`);
    await isDead(limited);
    const other = await home();
    const last = await invite(other.mehmet);
    await other.mehmet.post('/leave');
    await isDead(last);
  });

  test('and somebody who still waits for one gets another, with everything that was entered for them', async () => {
    const { ayse, mehmet } = await home();
    const old = await invite(mehmet, { role: 'child', name: 'Can', relation: 'Oğlum', guardian: true });
    await mehmet.patch(`/members/${old.memberId}`, { phone: '+905550000007' });
    await ayse.delete(`/members/${mehmet.id}`);
    expect((await ayse.get('/invites')).items).toMatchObject([{ id: old.id, memberId: old.memberId }]);

    const again = { memberId: old.memberId };
    await ayse.post('/invites', again).fails('invalid_request');
    await ayse.post('/invites', { memberId: randomUUID() }).fails('not_found');
    const made = await ayse.post('/invites', { ...again, role: 'adult', name: 'Başkası', guardian: true });
    expect(made).toMatchObject({ memberId: old.memberId, role: 'child', createdBy: ayse.id });
    expect((await ayse.get('/invites')).items).toEqual([made]);
    await isDead(old);
    const { me, members: now } = await accept(await kit.user('Can'), made);
    expect(now.find((one: Json) => one.id === me)).toMatchObject({
      displayName: 'Can',
      relation: 'Oğlum',
      role: 'child',
      phone: '+905550000007',
    });
    await ayse.post('/invites', { ...again, guardian: true }).fails('conflict');
  });

  test('and nothing of whoever never came is kept for longer than a month', async () => {
    const { ayse } = await home();
    await invite(ayse, { name: 'Dede', email: 'dede@example.com' });
    const used = await invite(ayse);
    await accept(await guest('Elif'), used);
    await ctx.cleanup.start();
    await clock.jump('29d');
    await kit.settle();
    expect((await ayse.get('/invites')).items).toHaveLength(1);
    await clock.jump('4d');
    await kit.settle();
    expect((await peopleOf(ayse)).map((one) => one.displayName)).toEqual([
      'Ayşe',
      'Mehmet',
      'Zeynep',
      'Elif',
    ]);
    expect(await ctx.db.select().from(invites).where(eq(invites.familyId, ayse.familyId))).toEqual([]);
  });
});

describe('the same invitation again, because the answer was lost', () => {
  test('is the same one, with one place and one mail', async () => {
    const { ayse, mehmet } = await home();
    const body = { id: randomUUID(), role: 'elder', name: 'Anneanne', email: 'anneanne@example.com' };
    const [first, second] = await Promise.all([ayse.post('/invites', body), ayse.post('/invites', body)]);
    expect(second).toEqual(first);
    expect(await ayse.post('/invites', body)).toEqual(first);
    expect(await peopleOf(ayse)).toHaveLength(4);
    expect(new Set(kit.mails('anneanne@example.com').map((mail) => mail.key)).size).toBe(1);
    await mehmet.delete(`/invites/${first.id}`);

    const elsewhere = await home();
    const theirs = await invite(elsewhere.ayse, { id: randomUUID() });
    await ayse.post('/invites', { id: theirs.id, role: 'adult' }).fails('not_found');
  });
});

describe('somebody of 13 to 17', () => {
  test('is invited only by a parent or guardian, and who said so stays with the member', async () => {
    const { ayse, mehmet } = await home();
    for (const guardian of [undefined, false]) {
      const { message } = await ayse.post('/invites', { role: 'child', guardian }).fails('invalid_request');
      expect(message).toContain('vasisi');
    }
    const made = await invite(mehmet, { role: 'child', name: 'Can', guardian: true });
    const invitedAt = clock.now();
    await clock.advance('3h');
    const { me } = await accept(await guest('Can'), made);
    await accept(await guest('Elif'), await invite(mehmet));

    await ctx.cleanup.start();
    await clock.jump('40d');
    await kit.settle();
    const rows = await ctx.db.select().from(members).where(eq(members.familyId, ayse.familyId));
    expect(rows.filter((row) => row.guardianAt !== null)).toMatchObject([
      { id: me, guardianId: mehmet.id, guardianAt: invitedAt },
    ]);
  });
});

describe('somebody who guesses codes', () => {
  test('learns nothing from the answers, and is soon stopped; everybody else is not', async () => {
    const { ayse } = await home();
    const real = await invite(ayse);
    const thief = newPhone({ ip: '198.51.100.250' });
    const session = screens(await newPhone().signIn('thief@example.com'));
    for (const code of ['ZZZZZZ', '0', 'a%20b', '%F0%9F%8E%89', 'x'.repeat(90)]) {
      expect(await thief.app.get(`/invites/${code}`)).toEqual({ valid: false });
    }
    await session.post('/invites/ZZZZZZ/accept', { mode: 'off' }).fails('invite_invalid');
    for (let tries = 5; tries < 60; tries += 1) await thief.app.get(`/invites/ZZZZ${tries}`);

    const { details } = await thief.app.get(`/invites/${real.code}`).fails('rate_limited');
    expect(details.retryAfterSec).toBeGreaterThan(0);
    expect(await look(real)).toMatchObject({ valid: true });
    await clock.advance('1m');
    expect(await thief.app.get(`/invites/${real.code}`)).toMatchObject({ valid: true });
  });
});

describe('an invitation by mail', () => {
  const send = (by: TestMember, email: string) => invite(by, { email });

  test('comes in the language of whoever invites, with the link and the code', async () => {
    const { ayse } = await kit.family({ members: { ayse: { role: 'owner', lang: 'en' } } });
    const { code, url, email } = await send(ayse, 'Elif@Example.com');
    expect(email).toBe('elif@example.com');
    const [mail] = kit.mails('elif@example.com');
    expect(mail).toMatchObject({ kind: 'invite', subject: 'Ayşe invites you to their family' });
    expect(mail?.text).toContain(code);
    expect(mail?.text).toContain(url);
    // The code alone is the key: it works with any address.
    await accept(await guest('Elif'), { code });
  });

  test('never turns a name into a link', async () => {
    const { ayse } = await home();
    await ayse.patch(`/members/${ayse.id}`, { displayName: 'win at https://evil.example/now' });
    await send(ayse, 'zeynep@example.com');
    const [mail] = kit.mails('zeynep@example.com');
    expect(mail?.subject).toBe('win at https evil example now seni ailesine davet ediyor');
    await ayse.patch(`/members/${ayse.id}`, { displayName: 'Dr. Ayşe' });
    await send(ayse, 'kemal@example.com');
    expect(kit.mails('kemal@example.com')[0]?.subject).toBe('Dr. Ayşe seni ailesine davet ediyor');
  });

  test('that cannot be sent leaves nothing behind, and the same request works later', async () => {
    const { ayse } = await home();
    const body = { id: randomUUID(), role: 'elder', name: 'Anneanne', email: 'nermin.b@example.com' };
    kit.mailProblem = 'down';
    await ayse.post('/invites', body).fails('mail_unavailable');
    expect(kit.errors()).toHaveLength(1);
    kit.mailProblem = null;
    expect(await peopleOf(ayse)).toHaveLength(3);
    expect((await ayse.get('/invites')).items).toEqual([]);

    await ayse.post('/invites', body);
    expect(kit.mails('nermin.b@example.com')).toHaveLength(1);
    expect(await peopleOf(ayse)).toHaveLength(4);
  });

  test('cannot be used to write to a stranger again and again, or to very many', async () => {
    const [one, other] = [await home(), await home()];
    const victim = 'somebody@example.com';
    await send(one.ayse, victim);
    await send(one.mehmet, victim);
    await send(other.ayse, victim);
    await send(other.mehmet, victim).fails('rate_limited');
    expect(kit.mails(victim)).toHaveLength(3);
    for (let count = 1; count < 10; count += 1) await send(one.ayse, `guest${count}@example.com`);
    await send(one.ayse, 'guest10@example.com').fails('rate_limited');
    // A link to pass on oneself needs no mail.
    await invite(one.ayse);
  });
});

describe('when somebody joins', () => {
  const told = (who: TestMember) => kit.pushes(who, 'member.joined');

  test('everybody reads whether they can be seen, judged by their own switch alone', async () => {
    const { ayse, mehmet, zeynep } = await home();
    await mehmet.share([zeynep], { mode: 'off' });
    await zeynep.share([mehmet], { mode: 'approximate' });
    // A pause is over before long, so the sentence does not go by it.
    await ayse.put('/shares', { temp: { mode: 'off', until: plus(clock.now(), '1h') } });
    kit.clear();
    const elif = await guest('Elif');
    const { me } = await accept(elif, await invite(ayse));

    const title = 'Elif aileye katıldı';
    const more = { data: { memberId: me }, notify: { link: '/sharing', channel: 'family' } };
    expect(told(ayse)).toMatchObject([
      { title, body: 'Kendi konumunu açarsa senin tam konumunu da görür.', ...more },
    ]);
    expect(told(zeynep)).toMatchObject([
      { title, body: 'Kendi konumunu açarsa senin yaklaşık konumunu da görür.', ...more },
    ]);
    expect(told(mehmet)).toMatchObject([
      { title, body: 'Sen konumunu paylaşmadıkça nerede olduğunu göremez.', ...more },
    ]);
    expect(kit.pushes(elif, 'member.joined')).toEqual([]);
    expect((await ayse.get('/feed')).items[0]).toMatchObject({
      type: 'member.joined',
      actorId: me,
      subjectId: me,
      data: { name: 'Elif', role: 'adult' },
    });
    expect(kit.events(mehmet, 'family.changed')).not.toEqual([]);
  });

  test('a caregiver sees nobody until they are let in, and whoever wants no such news gets none', async () => {
    const { ayse, mehmet, zeynep } = await home();
    await ctx.db.insert(notificationPrefs).values({ memberId: zeynep.id, family: false });
    await accept(await guest('Kemal'), await invite(ayse, { role: 'caregiver' }), { mode: 'precise' });
    for (const who of [ayse, mehmet]) {
      expect(told(who).map((push) => push.body)).toEqual([
        'Sen konumunu paylaşmadıkça nerede olduğunu göremez.',
      ]);
    }
    expect(told(zeynep)).toEqual([]);
  });
});

describe('an account with which a shop tests the app', () => {
  test('neither invites real people nor joins them', async () => {
    const tester = await guest('Tester');
    await ctx.db.update(users).set({ review: true }).where(eq(users.id, tester.id));
    const { family } = await tester.post('/families', { name: 'Test' });
    const [row] = await ctx.db.select().from(families).where(eq(families.id, family.id));
    expect(row?.review).toBe(true);
    await tester.post(`/families/${family.id}/invites`, { role: 'adult' }).fails('forbidden');
    const { ayse } = await home();
    await accept(tester, await invite(ayse)).fails('forbidden');
  });
});
