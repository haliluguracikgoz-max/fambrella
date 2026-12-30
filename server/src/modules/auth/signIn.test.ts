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
