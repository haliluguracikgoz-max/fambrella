import { describe, expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

const kit = await createKit({ env: { ...BEHIND_PROXY, MAIL_DAILY_LIMIT: 1000 } });
const { newPhone, screens } = createPhones(kit);
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

describe('a code by e-mail', () => {
  test('comes in the language of the app, stands in the subject and opens nothing by itself', async () => {
    await newPhone().app.post('/auth/otp', { email: 'Elif@Example.com ', lang: 'tr' });
    await newPhone().app.post('/auth/otp', { email: 'john@example.com', lang: 'en' });

    const [mail] = kit.mails('elif@example.com');
    expect(mail?.code).toMatch(/^\d{6}$/);
    expect(mail?.subject).toBe(`Fambrella kodun: ${mail?.code}`);
    expect(mail?.text).toContain('Kod 10 dakika geçerli.');
    expect(mail?.html).not.toContain('href');
    expect(kit.mails('john@example.com')[0]?.subject).toMatch(/^Your Fambrella code: \d{6}$/);
  });

  test('may be typed with the digits of an Arabic or Persian keyboard, and with spaces', async () => {
    const [arabic, persian, pasted] = [newPhone(), newPhone(), newPhone()];
    const inDigits = (code: string, zero: number) =>
      code.replace(/\d/g, (digit) => String.fromCharCode(zero + Number(digit)));

    await arabic.enter('nermin@example.com', inDigits(await arabic.code('nermin@example.com'), 0x660));
    await persian.enter('kemal@example.com', inDigits(await persian.code('kemal@example.com'), 0x6f0));
    const code = await pasted.code('zeynep@example.com');
    await pasted.enter('zeynep@example.com', ` ${code.slice(0, 3)}\u00a0${code.slice(3)}\u200f`);

    await pasted.enter('zeynep@example.com', '12345').fails('invalid_request');
  });

  test('says nothing about who has an account', async () => {
    const known = await kit.user('Ayşe');
    const phone = newPhone();
    const ask = (email: string) => phone.app.post('/auth/otp', { email, lang: 'tr' }).raw();
    const enter = (email: string) => phone.enter(email, '000000').raw();

    const before = [await enter(known.email), await enter('nobody@example.com')];
    const asked = [await ask(known.email), await ask('nobody@example.com')];
    const tried = [await enter(known.email), await enter('nobody@example.com')];

    for (const [one, other] of [before, asked, tried]) {
      expect(one?.statusCode).toBe(other?.statusCode);
      expect(one?.body).toBe(other?.body);
    }
    expect(before.map((answer) => answer.json().error.code)).toEqual(['code_expired', 'code_expired']);
    const texts = [known.email, 'nobody@example.com'].map((email) => {
      const [mail] = kit.mails(email);
      return mail?.text.replace(mail.code ?? '', '');
    });
    expect(texts[0]).toBe(texts[1]);
  });

  test('can be asked for again after a minute, and two taps at once send one mail', async () => {
    const phone = newPhone();
    const email = 'mehmet@example.com';
    const ask = () => phone.app.post('/auth/otp', { email, lang: 'tr' });

    const answers = await Promise.all([ask().raw(), ask().raw()]);
    expect(new Set(answers.map((answer) => answer.statusCode))).toEqual(new Set([200, 429]));
    await kit.clock.advance('20s');
    expect((await ask().fails('rate_limited')).details).toEqual({ retryAfterSec: 40 });
    await kit.clock.advance('40s');
    await ask();
    expect(kit.mails(email)).toHaveLength(2);
  });

  test('that could not be sent may be asked for again at once', async () => {
    const phone = newPhone();
    kit.mailProblem = 'the mail service is down';
    await phone.app.post('/auth/otp', { email: 'can@example.com', lang: 'tr' }).fails('mail_unavailable');
    kit.mailProblem = null;
    expect(kit.errors()).toHaveLength(1);

    await phone.signIn('can@example.com');
  });

  test('still counts when a later mail came first', async () => {
    const phone = newPhone();
    const first = await phone.code('derya@example.com');
    await kit.clock.advance('2m');
    const second = await phone.code('derya@example.com');

    // One wrong digit is a try against both of them, and the newer one has as many left.
    expect((await phone.enter('derya@example.com', wrong(second)).fails('code_invalid')).details).toEqual({
      triesLeft: 4,
    });
    await phone.enter('derya@example.com', first);
  });

  test('runs out after ten minutes', async () => {
    const phone = newPhone();
    const code = await phone.code('ece@example.com');
    await kit.clock.advance('10m');
    await phone.enter('ece@example.com', code).fails('code_expired');
    await phone.signIn('ece@example.com');
  });
});

describe('somebody who guesses', () => {
  test('has five tries, and then the right code is worth nothing either', async () => {
    const phone = newPhone();
    const email = 'fatma@example.com';
    const code = await phone.code(email);

    for (const triesLeft of [4, 3, 2, 1, 0]) {
      const { details, message } = await phone.enter(email, wrong(code)).fails('code_invalid');
      expect(details).toEqual({ triesLeft });
      expect(message).toBe('Kod doğru değil. E-postadaki kodu tekrar kontrol et.');
    }
    await phone.enter(email, code).fails('code_expired');

    await kit.clock.advance('1m');
    await phone.signIn(email);
  });

  test('gains nothing by asking many times at the same moment, alone or with many others', async () => {
    const code = await newPhone().code('selin@example.com');
    const guess = async (phones: ReturnType<typeof newPhone>[]) => {
      const answers = await Promise.all(
        phones.map((phone) => phone.enter('selin@example.com', wrong(code)).raw()),
      );
      const codes = answers.map((answer) => answer.json().error.code);
      return ['code_invalid', 'code_expired'].map((kind) => codes.filter((one) => one === kind).length);
    };

    expect(await guess(Array.from({ length: 20 }, () => newPhone({ ip: '192.0.2.1' })))).toEqual([5, 15]);
    expect(await guess(Array.from({ length: 20 }, () => newPhone()))).toEqual([10, 10]);
    await newPhone().enter('selin@example.com', code).fails('code_expired');
  });

  test('shuts out nobody but themselves, neither with wrong codes nor by asking for many', async () => {
    const email = 'zeynep@example.com';
    const [zeynep, mehmet] = [newPhone(), newPhone()];
    for (let i = 0; i < 10; i += 1) {
      await mehmet.code(email);
      await kit.clock.advance('1m');
    }
    await mehmet.app.post('/auth/otp', { email, lang: 'tr' }).fails('rate_limited');

    const code = await zeynep.code(email);
    for (let i = 0; i < 5; i += 1) await mehmet.enter(email, wrong(code)).fails('code_invalid');
    await mehmet.enter(email, wrong(code)).fails('code_expired');
    const { details } = await zeynep.enter(email, wrong(code)).fails('code_invalid');
    expect(details).toEqual({ triesLeft: 4 });
    await zeynep.enter(email, code);
  });

  test('and reads the mail later comes too late: a code works once', async () => {
    const [owner, thief] = [newPhone(), newPhone()];
    const code = await owner.code('burak@example.com');
    await owner.enter('burak@example.com', code);

    await thief.enter('burak@example.com', code).fails('code_expired');
  });

  test('cannot fill the mailbox of somebody else, from however many places', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 32; i += 1) {
      const answer = await newPhone().app.post('/auth/otp', { email: 'murat@example.com', lang: 'tr' }).raw();
      statuses.push(answer.statusCode);
      await kit.clock.advance('1m');
    }
    expect(statuses).toEqual([...Array(30).fill(200), 429, 429]);

    await kit.clock.advance('1h');
    await newPhone().app.post('/auth/otp', { email: 'murat@example.com', lang: 'tr' });
  });

  test('is stopped after thirty addresses, and nobody else is', async () => {
    const ask = async (ip: string, i: number) =>
      (
        await newPhone({ ip })
          .app.post('/auth/otp', { email: `guess${i}@example.com`, lang: 'tr' })
          .raw()
      ).statusCode;

    // The whole network of one household counts as one, whatever address each request comes from.
    const statuses: number[] = [];
    for (let i = 0; i < 31; i += 1) statuses.push(await ask(`2001:db8:0:1::${i.toString(16)}`, i));
    expect(statuses).toEqual([...Array(30).fill(200), 429]);
    expect(await ask('2001:db8:0:2::1', 31)).toBe(200);
  });
});

describe('signing in', () => {
  test('makes an account for somebody new, with a yes to the terms and nothing else', async () => {
    const result = await newPhone().signIn('Yeni.Biri@Example.com');

    expect(result).toMatchObject({
      isNewUser: true,
      user: {
        email: 'yeni.biri@example.com',
        displayName: null,
        phone: null,
        lang: 'tr',
        timezone: 'Europe/Istanbul',
        avatar: { photoUrl: null },
        consents: { terms: { version: '2027-01' }, health: null },
      },
    });
    expect(await screens(result).get('/me')).toMatchObject({ user: result.user, memberships: [] });
  });

  test('finds the families of somebody who comes back, and speaks the language of the new phone', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });

    const result = await newPhone({ lang: 'de' }).signIn(ayse.email);

    expect(result).toMatchObject({ isNewUser: false, user: { id: ayse.userId, lang: 'de' } });
    expect((await screens(result).get('/me')).memberships).toEqual([
      { family: { id: ayse.familyId, name: 'Yılmaz' }, memberId: ayse.id, role: 'owner' },
    ]);
  });

  test('on a tablet as well changes neither the phone they carry nor its language', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });

    const { user } = await newPhone({ kind: 'tablet', lang: 'en' }).signIn(ayse.email);

    expect(user.lang).toBe('tr');
    expect(await kit.ctx.phones.isMain({ id: ayse.phone.deviceId, userId: ayse.userId })).toBe(true);
  });
});
