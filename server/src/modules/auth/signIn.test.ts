import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from './testing.ts';

const kit = await createKit({ env: BEHIND_PROXY });
const { newPhone, screens, native, online } = createPhones(kit);

describe('the same request again, because the answer was lost', () => {
  test('is answered again, on the same phone and as long as the code lives', async () => {
    const phone = newPhone();
    const code = await phone.code('ayse@example.com');
    const lost = await phone.enter('ayse@example.com', code);
    await kit.clock.advance('30s');

    const heard = await phone.enter('ayse@example.com', code);

    expect(heard).toMatchObject({ isNewUser: true, deviceId: lost.deviceId, user: { id: lost.user.id } });
    await screens(heard).get('/me');
    await native(heard).get('/config');
    await kit.clock.advance('10m');
    await phone.enter('ayse@example.com', code).fails('code_expired');
  });

  test('at the very same moment makes one account and one device', async () => {
    const phone = newPhone();
    const code = await phone.code('mehmet@example.com');
    const [one, other] = await Promise.all([
      phone.enter('mehmet@example.com', code),
      phone.enter('mehmet@example.com', code),
    ]);
    expect(one.user.id).toBe(other.user.id);
    expect(one.deviceId).toBe(other.deviceId);
  });

  test('does not bring a phone back that was signed out meanwhile', async () => {
    const phone = newPhone();
    const code = await phone.code('can@example.com');
    const { refreshToken } = await phone.enter('can@example.com', code);
    await phone.app.post('/auth/logout', { refreshToken });

    await phone.enter('can@example.com', code).fails('code_expired');
  });
});

describe('a phone that somebody else used before', () => {
  test('belongs to whoever signs in last', async () => {
    const phone = newPhone();
    const before = await phone.signIn('kemal@example.com');
    const now = await phone.signIn('nermin@example.com');

    await screens(before).get('/me').fails('unauthorized');
    await native(before).get('/config').fails('unauthorized');
    expect((await screens(now).get('/me')).user.email).toBe('nermin@example.com');
  });
});

describe('a sign-in on one more device', () => {
  const home = () => kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  const told = (who: { phone: TestMember['phone'] }) => kit.pushes(who, 'device.added');
  const theOnly = (who: TestMember) => {
    const [push, ...rest] = told(who);
    if (!push || rest.length > 0) throw new Error(`${who.name} was told ${told(who).length} times`);
    return push;
  };
  const isSignedIn = async (result: { accessToken: string }) =>
    (await screens(result).get('/me').raw()).statusCode === 200;

  test('is told at once to every device that was signed in already, and to nobody else', async () => {
    const { ayse, mehmet } = await home();
    const tablet = await kit.user('Ayşe', { email: ayse.email, kind: 'tablet' });

    const phone = newPhone({ model: 'Galaxy S25' });
    const result = await phone.signIn(ayse.email);
    const itself = await online(result);

    for (const own of [ayse, tablet]) {
      expect(told(own)).toMatchObject([
        {
          priority: 'high',
          title: 'Hesabına yeni bir cihazdan giriş yapıldı',
          body: expect.stringMatching(
            /^Galaxy S25, 1 Mart Pazartesi \d\d:\d\d\. Konumun artık Galaxy S25 telefonundan paylaşılıyor\. Sen değilsen hemen çıkış yaptır\.$/,
          ),
          notify: { channel: 'safety', link: '/devices' },
          data: { deviceId: result.deviceId },
        },
      ]);
    }
    expect(told({ phone: itself })).toEqual([]);
    expect(told(mehmet)).toEqual([]);
  });

  test('says nothing about the position when it is a tablet beside the phone they carry', async () => {
    const { ayse } = await home();
    await newPhone({ kind: 'tablet', model: 'Galaxy Tab' }).signIn(ayse.email);
    expect(theOnly(ayse).body).toMatch(/^Galaxy Tab, [^.]+\. Sen değilsen hemen çıkış yaptır\.$/);
  });

  test('ends with one tap on the message, and the phone they had is the main one again', async () => {
    const { ayse } = await home();
    const stranger = await newPhone().signIn(ayse.email);
    const theirs = await online(stranger);
    expect(await kit.ctx.phones.isMain({ id: ayse.phone.deviceId, userId: ayse.userId })).toBe(false);

    const answer = await ayse.phone.press(theOnly(ayse), 'signOut');

    expect(answer).toContain('e-posta şifreni de değiştir');
    expect(await isSignedIn(stranger)).toBe(false);
    expect(theirs.closeCode).toBe(4401);
    expect(await kit.ctx.phones.isMain({ id: ayse.phone.deviceId, userId: ayse.userId })).toBe(true);
    // Once more, on the other device that shows the same message.
    await ayse.phone.press(theOnly(ayse), 'signOut');
  });

  test('is still told to a phone that was off for days, and a wrong clock does not void the button', async () => {
    const { ayse } = await home();
    await ayse.phone.offline();
    const stranger = await newPhone().signIn(ayse.email);
    await kit.clock.jump('5d');
    await ayse.phone.online();

    const [button] = theOnly(ayse).notify?.actions ?? [];
    if (button?.kind !== 'server') throw new Error('There is no button');
    await ayse.phone.post('/actions', { token: button.token, at: '2027-01-01T00:00:00.000Z' });
    expect(await isSignedIn(stranger)).toBe(false);
  });

  test('is not ended by an old press that arrives after they signed in there again', async () => {
    const { ayse } = await home();
    const phone = newPhone();
    const { refreshToken } = await phone.signIn(ayse.email);
    const [button] = theOnly(ayse).notify?.actions ?? [];
    if (button?.kind !== 'server') throw new Error('There is no button');
    const pressedAt = kit.clock.now().toISOString();
    await kit.clock.advance('2m');
    await phone.app.post('/auth/logout', { refreshToken });
    const again = await phone.signIn(ayse.email);

    await ayse.phone.post('/actions', { token: button.token, at: pressedAt }).fails('gone');
    expect(await isSignedIn(again)).toBe(true);
    // The new sign-in was told as well, and its button works.
    await ayse.phone.press(told(ayse)[1] ?? theOnly(ayse), 'signOut');
    expect(await isSignedIn(again)).toBe(false);
  });

  test('is told once, however often the answer was lost, and not when they were signed in there', async () => {
    const { ayse } = await home();
    const phone = newPhone();
    const code = await phone.code(ayse.email);
    await phone.enter(ayse.email, code);
    await phone.enter(ayse.email, code);
    await kit.clock.advance('5m');
    await phone.signIn(ayse.email);
    expect(told(ayse)).toHaveLength(1);
  });

  test('cannot silence an SOS from the phone it takes over, and nothing gives that away', async () => {
    const { ayse, mehmet } = await home();
    const stranger = await newPhone().signIn(ayse.email);
    const theirs = await online(stranger);
    await kit.ctx.emergencies.start({
      sosId: randomUUID(),
      userId: ayse.userId,
      deviceId: stranger.deviceId,
      kind: 'sos',
      at: kit.clock.now(),
      point: null,
    });
    await kit.settle();

    const answer = await ayse.phone.press(theOnly(ayse), 'signOut');

    expect(answer).toContain('çıkış yapıldı');
    expect(await isSignedIn(stranger)).toBe(false);
    expect((await kit.ctx.phones.all(ayse.userId)).map(({ device }) => device.id)).toEqual([
      ayse.phone.deviceId,
    ]);
    // Whoever holds that phone may be the one in danger.
    expect(theirs.connected).toBe(true);
    await theirs.at({ lat: 41, lng: 29 });
    const { items } = await kit.ctx.positions.current(await mehmet.me(), [await ayse.me()]);
    expect(items[0]?.point).toMatchObject({ lat: 41, lng: 29 });
  });
});

describe('the mail about a sign-in', () => {
  const TITLE = 'Fambrella hesabına giriş yapıldı';
  const about = (email: string) => kit.mails(email).filter(({ subject }) => subject === TITLE);
  const later = async () => {
    await kit.clock.advance('1m');
    await kit.settle();
  };

  test('names the device and how to sign it out, but no link', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    kit.clear();
    await newPhone({ model: 'Galaxy S25' }).signIn(ayse.email);
    await later();
    const [mail, ...rest] = about(ayse.email);
    expect(rest).toEqual([]);
    expect(mail?.text).toMatch(
      /Galaxy S25, 1 Mart Pazartesi \d\d:\d\d\. Konumun artık Galaxy S25 telefonundan/,
    );
    expect(mail?.text).toContain('Ayarlar’ı, sonra Cihazlar’ı aç');
    expect(mail?.text).toContain('e-posta şifreni de değiştir');
    expect(mail?.text).not.toMatch(/https?:/);
    expect(about(mehmet.email)).toEqual([]);
  });

  test('also comes when whoever got in has signed her out everywhere at once', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    kit.clear();
    const stranger = await newPhone({ model: 'Galaxy S25' }).signIn(ayse.email);
    await screens(stranger).delete('/me/devices');
    await ayse.get('/me').fails('unauthorized');
    await later();
    expect(about(ayse.email)).toHaveLength(1);
    // And when she was signed out everywhere before, so that no phone could say it.
    await screens(stranger).delete('/me/devices');
    await newPhone().app.post('/auth/logout', { refreshToken: stranger.refreshToken });
    await newPhone({ model: 'Moto G' }).signIn(ayse.email);
    await later();
    expect(about(ayse.email).at(-1)?.text).toContain('Moto G, ');
  });

  test('is not sent to somebody new, nor twice, nor for a phone that is signed in', async () => {
    const phone = newPhone();
    const code = await phone.code('selin@example.com');
    await phone.enter('selin@example.com', code);
    await phone.enter('selin@example.com', code);
    await later();
    await kit.clock.advance('5m');
    await phone.signIn('selin@example.com');
    await later();
    expect(about('selin@example.com')).toEqual([]);
  });

  test('waits when we may send no more today, and does not hold up the sign-in', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const phone = newPhone();
    const code = await phone.code(ayse.email);
    kit.mailProblem = '429 daily_quota_exceeded';
    await phone.enter(ayse.email, code);
    await later();
    await kit.clock.advance('4h');
    expect(about(ayse.email)).toEqual([]);
    kit.mailProblem = null;
    await kit.clock.advance('4h');
    await kit.settle();
    expect(about(ayse.email)).toHaveLength(1);
    expect(kit.errors().every(({ reason }) => reason === '429 daily_quota_exceeded')).toBe(true);
  });

  test('makes no link of what the phone says its name is', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await newPhone({ model: 'https://evil.example/fix' }).signIn(ayse.email);
    await later();
    expect(about(ayse.email)[0]?.text).toContain('https evil example fix');
  });
});
