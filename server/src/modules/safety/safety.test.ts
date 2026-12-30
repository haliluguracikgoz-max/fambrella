import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { stories } from '../checkins/testing.ts';
import { DEFAULTS, sirenAllow } from './settings.ts';

const kit = await createKit();
const { at, family, home, last, newDay, reads, set } = stories(kit);

const settings = (who: TestMember, whose: TestMember) => who.get(`/members/${whose.id}/safety`);
const put = (who: TestMember, whose: TestMember, body: Json) => who.put(`/members/${whose.id}/safety`, body);

describe('who may see and change the safety settings', () => {
  test('the person and the admins see them', async () => {
    const { ayse, mehmet, nermin, can } = await home();
    expect(await settings(nermin, nermin)).toEqual(DEFAULTS);
    expect(await settings(ayse, nermin)).toEqual(DEFAULTS);
    expect(await settings(ayse, mehmet)).toEqual(DEFAULTS);
    await settings(mehmet, nermin).fails('forbidden');
    await settings(can, nermin).fails('forbidden');
    const { elif } = await family({ name: 'Demir', members: { elif: 'owner' } });
    await settings(elif, nermin).fails('not_found');
    await elif.user.get(`/families/${nermin.familyId}/members/${nermin.id}/safety`).fails('not_found');
  });

  test('the person changes them, and an admin only those of a child or an elder', async () => {
    const { ayse, mehmet, nermin, can } = await home();
    const wanted = { ...DEFAULTS, siren: { allow: 'close' } };
    expect(await put(mehmet, mehmet, wanted)).toEqual(wanted);
    expect(await put(ayse, nermin, wanted)).toEqual(wanted);
    expect(await put(ayse, can, wanted)).toEqual(wanted);

    await put(ayse, mehmet, DEFAULTS).fails('forbidden');
    await put(mehmet, nermin, DEFAULTS).fails('forbidden');
    await put(can, nermin, DEFAULTS).fails('forbidden');
    expect(await settings(mehmet, mehmet)).toEqual(wanted);
    expect(await settings(nermin, nermin)).toEqual(wanted);
  });

  test('what makes no sense is refused with a sentence', async () => {
    const { nermin } = await home();
    const inactivity = { ...DEFAULTS.inactivity, enabled: true, hours: 6, from: '09:00', to: '14:00' };
    const hours = await put(nermin, nermin, { ...DEFAULTS, inactivity }).fails('invalid_request');
    expect(hours.message).toBe('Seçtiğin saatler 6 saatten kısa. Aralığı uzat ya da süreyi kısalt.');
    const escalation = { louderMin: 10, closeMin: 5, familyMin: 20 };
    const steps = await put(nermin, nermin, { ...DEFAULTS, escalation }).fails('invalid_request');
    expect(steps.message).toMatch(/^Önce daha yüksek sesle sorulur/);
    await put(nermin, nermin, { ...DEFAULTS, battery: { alertPct: 90 } }).fails('invalid_request');
    await put(nermin, nermin, { ...DEFAULTS, inactivity: { ...inactivity, from: '9' } }).fails(
      'invalid_request',
    );
    expect(await settings(nermin, nermin)).toEqual(DEFAULTS);
  });
});

describe('a change', () => {
  test('by an admin is told to the person, with the name', async () => {
    const { ayse, nermin, kemal } = await home();
    await set(ayse, nermin, { inactivity: { enabled: true } });
    expect(kit.pushes(nermin)).toMatchObject([
      {
        type: 'safety.settings',
        title: 'Ayşe güvenlik ayarlarını değiştirdi',
        body: 'Gündüz 4 saat hareketsiz kalırsan önce sana sorulur, yanıt yoksa yakınların haber alır.',
        memberId: ayse.id,
        data: { memberId: nermin.id },
      },
    ]);
    kit.clear();
    const until = at('00:00', 7).slice(0, 10);
    await set(ayse, nermin, { inactivity: { enabled: true, pausedUntil: until } });
    expect(last(nermin).body).toMatch(/^Hareketsizlik .+ gününe kadar izlenmeyecek\.$/);
    // Several at once are not listed on the lock screen.
    await set(ayse, nermin, { siren: { allow: 'nobody' }, crash: { enabled: true } });
    expect(last(nermin).body).toBe('Ayrıntılar güvenlik ayarlarında.');
    kit.clear();

    // The same once more is no change, and one's own is no news.
    await set(ayse, nermin, { siren: { allow: 'nobody' }, crash: { enabled: true } });
    await set(nermin, nermin, { battery: { alertPct: 20 } });
    expect([...kit.pushes(nermin), ...kit.pushes(kemal)]).toEqual([]);
  });

  test('reaches the phone and the open screens of those who may see it', async () => {
    const { ayse, mehmet, nermin } = await home();
    await set(nermin, nermin, {
      inactivity: { enabled: true },
      battery: { alertPct: 25 },
      crash: { enabled: true, sensitivity: 'high' },
    });
    expect(await nermin.phone.get('/config')).toMatchObject({
      inactivity: { enabled: true },
      battery: { alertPct: 25 },
      crash: { enabled: true, sensitivity: 'high', countdownSec: 30 },
    });
    const event = { data: { id: nermin.id, memberId: nermin.id } };
    expect(kit.events(nermin, 'safety.changed')).toMatchObject([event]);
    expect(kit.events(ayse, 'safety.changed')).toMatchObject([event]);
    expect(kit.events(mehmet, 'safety.changed')).toEqual([]);
  });

  test('a day that has passed is no pause', async () => {
    const { nermin } = await home();
    const today = at('09:00').slice(0, 10);
    const inactivity = { ...DEFAULTS.inactivity, enabled: true, pausedUntil: today };
    const stored = await put(nermin, nermin, { ...DEFAULTS, inactivity });
    expect(stored.inactivity.pausedUntil).toBe(null);
  });
});

test('one phone in two families does what the more careful of them wants', async () => {
  await newDay();
  const ours = await family({ members: { ayse: 'owner', nermin: 'elder' } });
  const theirs = await family({
    name: 'Demir',
    members: { elif: 'owner', nermin: { role: 'elder', user: ours.nermin.user } },
  });
  await set(ours.ayse, ours.nermin, { battery: { alertPct: 10 }, crash: { enabled: true } });
  await set(theirs.elif, theirs.nermin, {
    inactivity: { enabled: true },
    battery: { alertPct: 20 },
    crash: { enabled: true, sensitivity: 'high' },
  });
  expect(await ours.nermin.phone.get('/config')).toMatchObject({
    inactivity: { enabled: true },
    battery: { alertPct: 20 },
    crash: { enabled: true, sensitivity: 'high' },
  });
});

test('whoever never changed it lets the whole family sound a siren', async () => {
  const { ayse, mehmet } = await home();
  await set(mehmet, mehmet, { siren: { allow: 'close' } });
  expect(await sirenAllow(kit.ctx, [ayse.id, mehmet.id])).toEqual(
    new Map([
      [ayse.id, 'family'],
      [mehmet.id, 'close'],
    ]),
  );
  expect(await sirenAllow(kit.ctx, [])).toEqual(new Map());
});

describe('"Koruma durumu"', () => {
  test('is for the person and the admins', async () => {
    const { ayse, mehmet, nermin, can } = await home();
    const guards = { battery: 'missing', notifications: 'ok', sms: 'unavailable' };
    await nermin.phone.beat({ protection: guards });

    const state = {
      off: false,
      reportedAt: at('09:00'),
      guards,
      link: { connected: true, lastSeenAt: at('09:00') },
    };
    expect(await nermin.get(`/members/${nermin.id}/protection`)).toEqual(state);
    expect(await ayse.get(`/members/${nermin.id}/protection`)).toEqual(state);
    await mehmet.get(`/members/${nermin.id}/protection`).fails('forbidden');
    await can.get(`/members/${nermin.id}/protection`).fails('forbidden');
  });

  test('a real message to one’s own phone shows that the whole way works', async () => {
    const { nermin, ayse } = await home();
    await nermin.post('/protection/test');
    expect(reads(nermin)).toEqual(['Bildirimler çalışıyor | Bu deneme mesajı sunucudan geldi.']);
    expect(last(nermin).notify).toMatchObject({ link: '/protection' });
    expect(kit.pushes(ayse)).toEqual([]);
  });
});

test('the export has the settings of the person', async () => {
  const { nermin } = await home();
  await set(nermin, nermin, { inactivity: { enabled: true } });
  const file = await kit.ctx.privacy.export(nermin.userId);
  expect(file.safety).toMatchObject([{ memberId: nermin.id, inactivityEnabled: true }]);
});
