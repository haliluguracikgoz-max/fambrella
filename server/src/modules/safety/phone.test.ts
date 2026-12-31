import { describe, expect, test, vi } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { HOME, stories } from '../checkins/testing.ts';

// Whole days pass in these stories.
vi.setConfig({ testTimeout: 60_000 });
const kit = await createKit();
const { at, family, feed, home, last, leave, liveHere, meant, mute, newDay, pass, reads, safe, set, sos } =
  stories(kit);

const beat = (who: TestMember, pct: number, charging = false) =>
  who.phone.beat({ battery: { pct, charging } });
const switchOff = async (who: TestMember, pct = 40) => {
  await beat(who, pct);
  const battery = { pct, charging: false };
  await who.phone.post('/power-off', { at: kit.clock.now().toISOString(), battery });
  await who.phone.offline();
};
const everything = (...people: TestMember[]) => people.flatMap((one) => reads(one));
const cancelled = (who: TestMember, tag: string) =>
  who.phone.received.some((one) => one.type === 'cancel' && one.data.tag === tag);

describe('a low battery', () => {
  test('is told to the close contacts once per discharge', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    await beat(nermin, 16);
    expect(kit.pushes(kemal)).toEqual([]);

    await beat(nermin, 15);
    expect(reads(kemal)).toEqual(['Nermin: pil %15 | Saat 12:00 itibarıyla telefonu şarjda değil.']);
    expect(last(kemal)).toMatchObject({
      type: 'safety.battery',
      priority: 'normal',
      memberId: nermin.id,
      data: { memberId: nermin.id, pct: 15 },
    });
    // It goes on falling, hangs on a loose plug, and falls again.
    await beat(nermin, 9);
    await beat(nermin, 14, true);
    await beat(nermin, 18, true);
    await beat(nermin, 15);
    expect(kit.pushes(kemal)).toHaveLength(1);

    // Charged, and the old message is gone from his phone.
    await beat(nermin, 25, true);
    expect(cancelled(kemal, `battery:${nermin.id}`)).toBe(true);
    await beat(nermin, 80);
    await beat(nermin, 14);
    expect(kit.pushes(kemal)).toHaveLength(2);
    expect(everything(ayse, mehmet)).toEqual([]);
    // How charged somebody's phone is does not belong into the feed.
    expect(await feed(ayse, 'phone')).toEqual([]);
  });

  test('is told to everybody else when Fambrella is off on the phones of all close contacts', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, nermin: 'elder' },
    });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [mehmet.id] });
    await set(nermin, nermin, { unreachable: { tellClose: true } });
    await kit.clock.jump('8d');
    for (const { phone } of [ayse, mehmet]) await phone.beat();
    await beat(nermin, 50);
    kit.clear();

    await beat(nermin, 15);
    expect(reads(ayse)).toEqual(['Nermin: pil %15 | Saat 12:01 itibarıyla telefonu şarjda değil.']);
    await beat(nermin, 80);
    expect(cancelled(ayse, `battery:${nermin.id}`)).toBe(true);

    await nermin.phone.offline();
    await kit.clock.advance('46m');
    expect(reads(ayse)).toHaveLength(2);
    expect(last(ayse)).toMatchObject({ type: 'safety.phone', data: { news: 'unreachable' } });
    expect(reads(mehmet)).toEqual([]);
  });

  test('says nothing while it is charging', async () => {
    const { nermin, kemal } = await home();
    await beat(nermin, 5, true);
    expect(kit.pushes(kemal)).toEqual([]);
  });

  test('at the level the person chose, on the map too', async () => {
    const { nermin, kemal } = await home();
    await set(nermin, nermin, { battery: { alertPct: 30 } });
    await beat(nermin, 30);
    expect(reads(kemal)).toEqual(['Nermin: pil %30 | Saat 12:00 itibarıyla telefonu şarjda değil.']);
    const seen = await kit.ctx.presence.of(await kemal.me(), [await nermin.me()]);
    expect(seen.get(nermin.id)?.state).toBe('low_battery');
  });

  test('not to whoever has switched it off', async () => {
    const { nermin, kemal } = await home();
    await mute(kemal, 'battery');
    await beat(nermin, 10);
    await switchOff(nermin, 5);
    await kit.clock.advance('10m');
    expect(kit.pushes(kemal)).toEqual([]);
  });
});

describe('a warning that waits for a phone that is away', () => {
  test('is not shown any more when hers is charging meanwhile', async () => {
    const { nermin, kemal } = await home();
    await kemal.phone.offline();
    await beat(nermin, 12);
    await kit.clock.advance('3h');
    await beat(nermin, 5, true);
    await kemal.phone.online();
    expect(everything(kemal)).toEqual([]);

    // Whoever has read it keeps it until it is charged: it says when that was.
    await beat(nermin, 80);
    await beat(nermin, 12);
    expect(kit.pushes(kemal)).toHaveLength(1);
    kit.clear();
    await beat(nermin, 14, true);
    expect(cancelled(kemal, `battery:${nermin.id}`)).toBe(false);
  });

  test('says of what hour it is, and not half a day later', async () => {
    const { nermin, kemal, ayse } = await home();
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [kemal.id, ayse.id] });
    kit.clear();
    for (const { phone } of [kemal, ayse]) await phone.offline();
    await beat(nermin, 12);
    await kit.clock.advance('3h');
    await kemal.phone.online();
    expect(reads(kemal)).toEqual(['Nermin: pil %12 | Saat 12:00 itibarıyla telefonu şarjda değil.']);
    await pass(at('21:01'));
    await ayse.phone.online();
    expect(everything(ayse)).toEqual([]);
  });
});

describe('a phone that was switched off', () => {
  test('is told with its last words, and again when it is back', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    await liveHere(nermin);
    await nermin.phone.at(HOME);
    await switchOff(nermin, 8);
    kit.clear();
    await kit.clock.advance('4m');
    expect(everything(kemal)).toEqual([]);

    await kit.clock.advance('1m');

    expect(reads(kemal)).toEqual(['Nermin: telefonu kapandı | Pil %8 · Ev']);
    expect(last(kemal).data).toEqual({ memberId: nermin.id, news: 'off' });
    expect(everything(ayse, mehmet)).toEqual([]);
    expect(await feed(mehmet, 'phone')).toMatchObject([
      { type: 'phone.off', subjectId: nermin.id, data: { pct: 8 } },
    ]);
    // Nobody looks after her, so that is all, however long it stays off.
    await pass(at('11:00', 1));
    expect(kit.pushes(kemal)).toHaveLength(1);

    await nermin.phone.online();
    expect(reads(kemal).slice(1)).toEqual([
      'Nermin: telefonuna yeniden ulaşılıyor | Saat 14:00 itibarıyla pil %80.',
    ]);
    expect(await feed(mehmet, 'phone')).toMatchObject([{ type: 'phone.on' }, { type: 'phone.off' }]);
  });

  test('without the place for whoever may not see it', async () => {
    const { nermin, kemal } = await home();
    await liveHere(nermin);
    await nermin.share([kemal], { mode: 'approximate' });
    await nermin.phone.at(HOME);
    await switchOff(nermin, 60);
    kit.clear();
    await kit.clock.advance('5m');
    expect(reads(kemal)).toEqual(['Nermin: telefonu kapandı | Pil %60']);
  });

  test('a restart sends the same last word, and alarms nobody', async () => {
    const { nermin, kemal } = await home();
    await switchOff(nermin);
    await kit.clock.advance('2m');
    await nermin.phone.online();
    await kit.clock.advance('1h');
    expect(kit.pushes(kemal)).toEqual([]);
    expect(await feed(kemal, 'phone')).toEqual([]);
  });

  test('while inactivity is watched it is told once more the next day, and not on the same', async () => {
    const { ayse, nermin, kemal } = await home();
    await set(ayse, nermin, { inactivity: { enabled: true } });
    await kit.clock.to(at('10:00'));
    await switchOff(nermin, 30);
    kit.clear();
    await pass(at('06:44', 1));
    expect(reads(kemal)).toEqual(['Nermin: telefonu kapandı | Pil %30']);

    await kit.clock.to(at('06:45', 1));
    expect(reads(kemal).slice(1)).toMatchObject([
      expect.stringMatching(/^Nermin: telefonu kapalı \| Son sinyal: /),
    ]);
    await pass(at('06:45', 3), '2h');
    expect(kit.pushes(kemal)).toHaveLength(2);
  });

  test('then also to a close contact who does not want to hear of batteries', async () => {
    const { ayse, nermin, kemal } = await home();
    await mute(kemal, 'battery');
    await set(ayse, nermin, { inactivity: { enabled: true } });
    await switchOff(nermin, 30);
    kit.clear();
    await kit.clock.advance('44m');
    expect(kit.pushes(kemal)).toEqual([]);
    await kit.clock.advance('1m');
    expect(reads(kemal)).toEqual(['Nermin: telefonu kapalı | Son sinyal: 12:00.']);
  });
});

describe('a phone that cannot be reached', () => {
  test('is told only if the person wants it, and then at any time of day', async () => {
    const { nermin, kemal, mehmet } = await home();
    await nermin.phone.offline();
    await kit.clock.advance('3h');
    expect(kit.pushes(kemal)).toEqual([]);
    await nermin.phone.online();

    await set(nermin, nermin, { unreachable: { tellClose: true } });
    await kit.clock.to(at('23:00'));
    await beat(nermin, 9);
    kit.clear();
    await nermin.phone.offline();
    await kit.clock.advance('44m');
    expect(kit.pushes(kemal)).toEqual([]);
    await kit.clock.advance('1m');

    expect(reads(kemal)).toEqual([
      'Nermin: telefonuna ulaşılamıyor | Son sinyal: 02:00. Pil %9 kalmıştı, bitmiş olabilir.',
    ]);
    await kit.clock.advance('9h');
    expect(kit.pushes(kemal)).toHaveLength(1);
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('somebody who signed out of their last phone too, after a moment to sign in again', async () => {
    const { nermin, kemal } = await home();
    await set(nermin, nermin, { unreachable: { tellClose: true } });
    kit.clear();
    await signOut(nermin);
    await kit.clock.advance('4m');
    expect(kit.pushes(kemal)).toEqual([]);
    await kit.clock.advance('1m');
    expect(reads(kemal)).toEqual(['Nermin: telefonuna ulaşılamıyor | Hiçbir telefonda oturumu açık değil.']);

    await kit.user('Nermin', { email: nermin.email });
    expect(reads(kemal).slice(1)).toEqual([
      'Nermin: telefonuna yeniden ulaşılıyor | Saat 12:05 itibarıyla pil %80.',
    ]);
  });

  test('whoever has left hears nothing more, and nobody hears anything about them', async () => {
    const { nermin, kemal, ayse } = await home();
    await switchOff(nermin);
    await kit.clock.advance('10m');
    expect(kit.pushes(kemal)).toHaveLength(1);
    kit.clear();
    await leave(kemal);
    await leave(nermin);
    await nermin.phone.online();
    await kit.clock.advance('10m');
    expect(everything(kemal, ayse)).toEqual([]);
  });

  test('during a silent SOS only for those who are left out', async () => {
    await newDay();
    const { ayse, mehmet, zeynep } = await family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult' },
    });
    await set(zeynep, zeynep, { unreachable: { tellClose: true } });
    await meant(zeynep, [mehmet]);
    const sosId = await sos(zeynep, 'silent');
    kit.clear();

    await kit.clock.advance('46m');
    expect(reads(ayse)).toEqual([
      'Zeynep: telefonuna ulaşılamıyor | Son sinyal: 11:59. Kapalı ya da internetsiz olabilir.',
    ]);
    expect(everything(mehmet)).toEqual([]);

    await safe(zeynep, sosId);
    expect(reads(ayse).slice(1)).toEqual([
      'Zeynep: telefonuna yeniden ulaşılıyor | Saat 12:46 itibarıyla pil %80.',
    ]);
    expect(everything(mehmet)).toEqual([]);
  });
});

describe('none of the close contacts was reached by it', () => {
  /** Nermin has chosen nobody, so it is Ayşe, whose phone is away. */
  async function withoutAyse({ watched = false } = {}) {
    await newDay();
    const people = await family({
      members: {
        ayse: 'owner',
        mehmet: 'admin',
        elif: 'caregiver',
        kemal: 'adult',
        zeynep: 'child',
        nermin: 'elder',
      },
    });
    if (watched) await set(people.ayse, people.nermin, { inactivity: { enabled: true } });
    await people.ayse.phone.offline();
    kit.clear();
    return people;
  }
  const reason = 'Yakınına ulaşamadık (Ayşe), bu yüzden sana haber veriyoruz.';

  test('then the admins and caregivers hear it 20 seconds later, as quietly', async () => {
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = await withoutAyse();
    await switchOff(nermin, 8);
    await kit.clock.advance('5m');
    await kit.clock.advance('19s');
    expect(everything(mehmet, elif)).toEqual([]);

    await kit.clock.advance('1s');

    for (const one of [mehmet, elif]) {
      expect(reads(one)).toEqual([`Nermin: telefonu kapandı | Son sinyal: 12:00. ${reason}`]);
      expect(last(one).priority).toBe('normal');
    }
    await kit.clock.advance('1h');
    expect(everything(kemal, zeynep)).toEqual([]);
    expect(kit.pushes(mehmet)).toHaveLength(1);

    // It is on again. Whoever has heard that it was off hears that, and nobody else.
    await nermin.phone.online();
    for (const one of [mehmet, elif]) {
      expect(reads(one).slice(1)).toEqual([
        'Nermin: telefonuna yeniden ulaşılıyor | Saat 13:05 itibarıyla pil %80.',
      ]);
    }
    await ayse.phone.online();
    expect(everything(ayse, kemal, zeynep)).toEqual([]);
  });

  test('five minutes after them everybody, and still nobody is woken', async () => {
    const { mehmet, elif, kemal, zeynep, nermin } = await withoutAyse();
    for (const { phone } of [mehmet, elif]) await phone.offline();
    await switchOff(nermin);
    await kit.clock.advance('10m');
    await kit.clock.advance('19s');
    expect(everything(kemal, zeynep)).toEqual([]);
    await kit.clock.advance('1s');
    for (const one of [kemal, zeynep]) {
      expect(reads(one)).toEqual([`Nermin: telefonu kapandı | Son sinyal: 12:00. ${reason}`]);
      expect(last(one).priority).toBe('normal');
    }
    await kit.clock.advance('1h');
    expect(kit.pushes(kemal)).toHaveLength(1);
  });

  test('everybody after 20 seconds, when there are no admins and caregivers', async () => {
    await newDay();
    const { ayse, kemal, zeynep, nermin } = await family({
      members: { ayse: 'owner', kemal: 'adult', zeynep: 'child', nermin: 'elder' },
    });
    ayse.phone.vanish();
    await switchOff(nermin);
    kit.clear();
    await kit.clock.advance('5m');
    await kit.clock.advance('20s');
    expect(everything(kemal)).toHaveLength(1);
    expect(everything(zeynep)).toHaveLength(1);
  });

  test('nobody after them, when one of the phones comes back in time', async () => {
    const { ayse, mehmet, elif, kemal, nermin } = await withoutAyse();
    for (const { phone } of [mehmet, elif]) await phone.offline();
    await switchOff(nermin, 8);
    await kit.clock.advance('7m');
    await ayse.phone.online();
    expect(reads(ayse)).toEqual([
      'Nermin: pil %8 | Saat 12:00 itibarıyla telefonu şarjda değil.',
      'Nermin: telefonu kapandı | Pil %8',
    ]);
    await kit.clock.advance('1h');
    expect(everything(kemal)).toEqual([]);
  });

  test('not to whoever does not want to hear of batteries', async () => {
    const { mehmet, elif, nermin } = await withoutAyse();
    await mute(mehmet, 'battery');
    await switchOff(nermin, 30);
    await kit.clock.advance('6m');
    expect(everything(mehmet)).toEqual([]);
    expect(reads(elif)).toHaveLength(1);
  });

  test('but to them as well where inactivity is watched: a silent phone cannot notice anything', async () => {
    const { ayse, mehmet, elif, nermin } = await withoutAyse({ watched: true });
    await mute(mehmet, 'battery');
    await nermin.phone.offline();
    await kit.clock.advance('44m');
    expect(everything(mehmet, elif)).toEqual([]);
    await kit.clock.advance('2m');
    for (const one of [mehmet, elif]) {
      expect(reads(one)).toEqual([`Nermin: telefonuna ulaşılamıyor | Son sinyal: 11:59. ${reason}`]);
      expect(last(one).priority).toBe('high');
    }
    await ayse.phone.online();
    expect(reads(ayse)).toHaveLength(1);
  });

  test('of a phone that nobody has heard of any more', async () => {
    const { mehmet, kemal, nermin } = await withoutAyse();
    await set(nermin, nermin, { unreachable: { tellClose: true } });
    await nermin.phone.offline();
    await kit.clock.advance('44m');
    expect(everything(mehmet)).toEqual([]);
    await kit.clock.advance('2m');
    expect(reads(mehmet)).toEqual([`Nermin: telefonuna ulaşılamıyor | Son sinyal: 11:59. ${reason}`]);
    expect(everything(kemal)).toEqual([]);
  });

  test('from an SOS that is silent nobody learns that there is one', async () => {
    await newDay();
    const { ayse, mehmet, elif, zeynep } = await family({
      members: { ayse: 'owner', mehmet: 'admin', elif: 'caregiver', zeynep: 'adult' },
    });
    await set(zeynep, zeynep, { unreachable: { tellClose: true } });
    // Ayşe knows, so she hears nothing of a phone without connection. That must not look like a phone of hers that is off.
    await meant(zeynep, [ayse, elif]);
    await sos(zeynep, 'silent');
    kit.clear();
    await kit.clock.advance('2h');
    expect(everything(ayse, mehmet, elif)).toEqual([]);
  });
});

/** Signs somebody out of the phone they have. */
async function signOut(who: TestMember): Promise<void> {
  await kit.ctx.accounts.endDevices([who.phone.deviceId]);
  await kit.settle();
}
