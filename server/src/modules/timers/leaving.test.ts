import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { families } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { northOfHome, stories } from '../checkins/testing.ts';

const kit = await createKit();
const { at, close, family, home, last, leave, newDay, reads, sos } = stories(kit);

const start = async (who: TestMember, chosen: TestMember[], more: object = {}): Promise<Json> =>
  who.post('/timers', { id: randomUUID(), minutes: 30, alertIds: chosen.map(({ id }) => id), ...more });
/** By person, also without a family. */
const mine = async (who: TestMember): Promise<Json[]> => (await who.user.get('/me/timers')).items;
const mineIs = (who: TestMember, id: string) => who.user.get(`/me/timers/${id}`);
const remove = async (by: TestMember, who: TestMember) => {
  await by.delete(`/members/${who.id}`);
  await kit.settle();
};
const deleteFamily = async (by: TestMember) => {
  await by.user.delete(`/families/${by.familyId}`);
  await kit.settle();
};
const deleteAccount = async (who: TestMember) => {
  await kit.ctx.accounts.delete(who.userId);
  await kit.settle();
};
const isThere = async ({ familyId }: TestMember) =>
  (await kit.ctx.db.select().from(families).where(eq(families.id, familyId))).length > 0;
const alertsTo = (...people: TestMember[]) =>
  people.flatMap((one) => kit.pushes(one, 'timer.alert').map((push) => `${one.name} < ${push.body}`));

describe('somebody else takes the person out of the family', () => {
  test('the timer goes on. The person reads for whom at once, and nobody else learns that there is one', async () => {
    const { ayse, mehmet, nermin, can } = await home();
    const { id } = await start(can, [mehmet, nermin], { note: 'Eve yürüyorum' });
    kit.clear();

    await remove(ayse, can);

    expect(reads(can, 'timer.who')).toEqual([
      'Güvenlik sayacın çalışmaya devam ediyor | ' +
        'Artık ailede değilsin ama sayaç durmadı. “İyiyim” demezsen Mehmet ve Nermin haber alacak.',
    ]);
    expect(last(can, 'timer.who')).toMatchObject({
      priority: 'high',
      notify: { link: `/timers/${id}`, tag: `timer:${id}:who` },
    });
    expect(await mine(can)).toMatchObject([
      {
        id,
        status: 'running',
        note: 'Eve yürüyorum',
        alertIds: [mehmet.id, nermin.id],
        person: { name: 'Can' },
        people: [
          { memberId: mehmet.id, name: 'Mehmet', first: true },
          { memberId: nermin.id, name: 'Nermin', first: true },
        ],
        point: null,
        place: null,
      },
    ]);
    for (const other of [ayse, mehmet, nermin]) {
      const seen = [
        other.phone.received,
        kit.events(other),
        await other.get(''),
        await other.get('/feed'),
        await other.get('/timers?status=active'),
        await mine(other),
      ];
      expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${id}|saya[cç]`, 'i'));
      for (const path of ['', '/done', '/cancel']) {
        const asked = path ? other.user.post(`/me/timers/${id}${path}`) : other.user.get(`/me/timers/${id}`);
        await asked.fails('not_found');
      }
    }
  });

  test('without an answer those they have chosen are alerted, and see where the person is', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    const { id } = await start(can, [mehmet]);
    await remove(ayse, can);
    // The phone still keeps the time by itself, and records the way.
    const config = await can.phone.get('/config');
    expect(config.reminders).toMatchObject([
      { title: 'Süre dolmak üzere', link: `/timers/${id}` },
      { title: 'Süre doldu', body: '“İyiyim” demezsen Mehmet haber alacak.' },
    ]);
    expect(config.tracking).toMatchObject({ enabled: true, live: { intervalSec: 60 } });
    await can.phone.at(northOfHome(500));
    kit.clear();

    await kit.clock.advance('30m');
    expect(reads(can)).toEqual(['Süre doldu | “İyiyim” demezsen Mehmet haber alacak.']);
    expect(alertsTo(ayse, mehmet, nermin, kemal)).toEqual([]);
    await kit.clock.advance('2m');

    expect(last(mehmet, 'timer.alert')).toMatchObject({
      title: 'Can yanıt vermiyor',
      body: 'Güvenlik sayacı doldu, saat 12:30',
      priority: 'critical',
      data: { timerId: id, name: 'Can', point: northOfHome(500) },
    });
    expect(await mineIs(mehmet, id)).toMatchObject({
      status: 'alerted',
      person: { name: 'Can' },
      point: northOfHome(500),
    });
    // The way goes on.
    await can.phone.at(northOfHome(900));
    expect((await mineIs(mehmet, id)).point).toMatchObject(northOfHome(900));
    expect(alertsTo(ayse, nermin, kemal)).toEqual([]);
    kit.clear();

    await can.phone.post('/ok', { at: kit.clock.now() });

    expect(reads(mehmet)).toEqual(['Can iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
    expect(await mineIs(mehmet, id)).toMatchObject({ status: 'done', point: null });
    expect(await mine(can)).toEqual([]);
    expect((await can.phone.get('/config')).tracking).toMatchObject({ enabled: false, live: null });
  });

  test('when nobody they have chosen is reached, the others of that time hear of it as always', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await close(can, [kemal]);
    await start(can, [mehmet], { note: 'Eve yürüyorum' });
    await remove(ayse, can);
    await mehmet.phone.offline();
    kemal.phone.canRing = false;
    await kit.clock.advance('32m');
    kit.clear();

    const nobody = 'Güvenlik sayacı doldu, saat 12:30. Haber vermek istediği kişilere de ulaşamadık.';
    await kit.clock.advance('20s');
    expect(alertsTo(ayse, nermin, kemal)).toEqual([`Kemal < ${nobody}`]);
    await kit.clock.advance('20s');
    expect(alertsTo(ayse, nermin)).toEqual([`Ayşe < ${nobody}`, `Nermin < ${nobody}`]);
    expect(last(ayse, 'timer.alert').data).toMatchObject({ point: null, place: null });
    expect(last(ayse, 'timer.alert').notify?.link).toBe('/home');
  });

  test('they can end it or take more time, without any family', async () => {
    const { ayse, mehmet, can } = await home();
    const { id } = await start(can, [mehmet]);
    await remove(ayse, can);
    await kit.clock.advance('30m');
    const push = last(can, 'timer.due');
    expect(await can.phone.press(push, 'more')).toBe('Yeni bitiş saati 12:45.');
    expect(await mine(can)).toMatchObject([{ status: 'running', endsAt: at('09:45') }]);

    await kit.clock.advance('15m');
    await can.phone.press(last(can, 'timer.due'), 'ok');
    expect(await mine(can)).toEqual([]);
    expect(await mineIs(can, id)).toMatchObject({ status: 'done' });
    // A press that arrives twice, or late, does no harm.
    expect(await can.user.post(`/me/timers/${id}/done`)).toMatchObject({ status: 'done' });
    await kit.clock.advance('1h');
    expect(alertsTo(mehmet, ayse)).toEqual([]);
  });

  test('after the alert nothing changes for whoever is on the way', async () => {
    const { ayse, mehmet, can } = await home();
    const { id } = await start(can, [mehmet]);
    await can.phone.at(northOfHome(500));
    await kit.clock.advance('33m');
    kit.clear();

    await remove(ayse, can);

    expect(reads(can, 'timer.who')).toEqual([
      'Güvenlik sayacının uyarısı sürüyor | ' +
        'Artık ailede değilsin ama Mehmet haber aldı. İyiysen şimdi söyle.',
    ]);
    expect(mehmet.phone.received.filter((one) => one.type === 'cancel')).toEqual([]);
    expect(await mineIs(mehmet, id)).toMatchObject({ status: 'alerted', point: northOfHome(500) });
    await kit.clock.advance('30m');
    expect(alertsTo(ayse, mehmet)).toEqual([]);

    await can.user.post(`/me/timers/${id}/done`);
    expect(reads(mehmet, 'timer.over')).toEqual(['Can iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
  });

  test('a phone that was away when the time was up still rings, and says what is true by then', async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    await can.phone.offline();
    await kit.clock.advance('31m');
    await remove(ayse, can);
    await kit.clock.advance('2m');
    kit.clear();
    await can.phone.online();
    expect(reads(can, 'timer.due')).toEqual([
      'Süre doldu | “İyiyim” demediğin için Mehmet haber aldı. İyiysen şimdi söyle.',
    ]);
  });

  test('also when they delete the whole family, and then it goes once the timer is over', async () => {
    const { ayse, mehmet, nermin, can } = await home();
    const { id } = await start(can, [mehmet]);
    await can.phone.at(northOfHome(500));
    kit.clear();

    await deleteFamily(ayse);

    expect(reads(can, 'timer.who')).toHaveLength(1);
    expect(kit.pushes(mehmet).map((push) => push.type)).toEqual(['family.over']);
    await kit.clock.advance('32m');
    expect(last(mehmet, 'timer.alert').data).toMatchObject({ point: northOfHome(500) });
    expect(await mineIs(mehmet, id)).toMatchObject({ point: northOfHome(500) });
    expect(await mine(mehmet)).toMatchObject([{ id }]);
    expect(alertsTo(ayse, nermin)).toEqual([]);
    expect(await isThere(ayse)).toBe(true);
    kit.clear();

    await can.phone.post('/ok', { at: kit.clock.now() });
    expect(reads(mehmet)).toEqual(['Can iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
    await kit.clock.advance('10m');
    expect(await isThere(ayse)).toBe(false);
  });

  test('and whoever is taken out after them, or leaves, stays one of those who hear of it', async () => {
    const { ayse, mehmet, can } = await home();
    const { id } = await start(can, [mehmet]);
    await can.phone.at(northOfHome(500));
    await remove(ayse, can);
    await remove(ayse, mehmet);
    expect(reads(can, 'timer.who')).toHaveLength(1);
    await kit.clock.advance('32m');
    expect(last(mehmet, 'timer.alert').data).toMatchObject({ point: northOfHome(500) });
    await deleteFamily(ayse);
    expect(await mineIs(mehmet, id)).toMatchObject({ status: 'alerted', point: northOfHome(500) });
    expect(alertsTo(ayse)).toEqual([]);
  });

  test('ends by itself twelve hours after the alert, also without a family', async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    await deleteFamily(ayse);
    await kit.clock.advance('32m');
    kit.clear();
    await kit.clock.jump('12h');
    expect(reads(mehmet)).toEqual([
      'Can yanıt vermiyor | Uyarı kendiliğinden kapandı. Haber almadıysan hemen ara.',
    ]);
    await kit.clock.advance('10m');
    expect(await isThere(ayse)).toBe(false);
  });

  test('an SOS that began in another family does not silence it: here nobody has heard of that', async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    await remove(ayse, can);
    await kit.family({ members: { elif: 'owner', can: { role: 'adult', user: can.user } } });
    await sos(can);
    kit.clear();
    await kit.clock.advance('32m');
    expect(alertsTo(mehmet)).toEqual(['Mehmet < Güvenlik sayacı doldu, saat 12:30']);
  });

  test('and during a silent one there whoever was alerted here still hears that all is well', async () => {
    const { ayse, mehmet, can } = await home();
    const { id } = await start(can, [mehmet]);
    await remove(ayse, can);
    await kit.family({ members: { elif: 'owner', can: { role: 'adult', user: can.user } } });
    await kit.clock.advance('32m');
    await sos(can, 'silent');
    kit.clear();
    await can.user.post(`/me/timers/${id}/done`);
    await kit.settle();
    expect(reads(mehmet)).toEqual(['Can iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
  });

  test('a restart in between loses nothing', { timeout: 60_000 }, async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    await deleteFamily(ayse);
    await kit.restart();
    await kit.clock.advance('33m');
    expect(alertsTo(mehmet)).toHaveLength(1);
  });
});

describe('the person leaves by themselves', () => {
  const stopped = 'Güvenlik sayacın kapandı | Artık ailede değilsin, bu yüzden kimseye haber verilmeyecek.';

  test('the timer ends, they read so at once, and nobody hears anything of it', async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    kit.clear();
    await can.post('/leave');
    await kit.settle();
    expect(reads(can, 'timer.over')).toEqual([stopped]);
    expect(await mine(can)).toEqual([]);
    expect((await can.phone.get('/config')).reminders).toEqual([]);
    await kit.clock.advance('1h');
    expect(alertsTo(ayse, mehmet)).toEqual([]);
    expect(kit.pushes(can, 'timer.due')).toEqual([]);
    expect(JSON.stringify([mehmet, ayse].map((one) => one.phone.received))).not.toMatch(/saya[cç]/i);
  });

  test('after the alert whoever was told hears that it is over, and that there was no answer', async () => {
    const { mehmet, can } = await home();
    const { id } = await start(can, [mehmet]);
    await kit.clock.advance('32m');
    kit.clear();
    await leave(can);
    expect(reads(mehmet, 'timer.over')).toEqual([
      'Can artık Fambrella ailende değil | “İyiyim” demedi, güvenlik sayacı da kapandı. Haber almadıysan hemen ara.',
    ]);
    expect(last(mehmet, 'timer.over').notify?.tag).toBe(`timer:${id}:1`);
    expect(reads(can, 'timer.over')).toEqual([stopped]);
  });

  test('the same when they delete their account, only that nobody is there to be told of it', async () => {
    const { mehmet, can } = await home();
    await start(can, [mehmet]);
    await kit.clock.advance('32m');
    await mehmet.phone.offline();
    kit.clear();
    await deleteAccount(can);
    await mehmet.phone.online();
    expect(reads(mehmet, 'timer.over')).toEqual([
      'Can artık Fambrella ailende değil | “İyiyim” demedi, güvenlik sayacı da kapandı. Haber almadıysan hemen ara.',
    ]);
    expect(last(mehmet, 'timer.over').notify?.link).toBe('/home');
    expect(kit.pushes(can)).toEqual([]);
    await kit.clock.advance('13h');
    expect(alertsTo(mehmet)).toEqual([]);
  });

  test('or the family: theirs ends, that of somebody else in it goes on', async () => {
    const { ayse, mehmet, kemal, can } = await home();
    await start(ayse, [mehmet]);
    await start(can, [kemal]);
    kit.clear();
    await deleteFamily(ayse);
    expect(reads(ayse, 'timer.over')).toEqual([stopped]);
    expect(reads(can, 'timer.who')).toHaveLength(1);
    await kit.clock.advance('33m');
    expect(alertsTo(mehmet, kemal)).toEqual(['Kemal < Güvenlik sayacı doldu, saat 12:30']);
  });
});

describe('somebody who was chosen is no longer in the family', () => {
  test('the others stay, and nothing needs to be said', async () => {
    const { mehmet, nermin, kemal } = await home();
    const { id } = await start(nermin, [mehmet, kemal]);
    kit.clear();
    await leave(mehmet);
    expect(kit.pushes(nermin, 'timer.who')).toEqual([]);
    expect(await nermin.get(`/timers/${id}`)).toMatchObject({ alertIds: [mehmet.id, kemal.id] });
    await kit.clock.advance('30m');
    expect(last(nermin, 'timer.due').body).toBe('“İyiyim” demezsen Kemal haber alacak.');
    await kit.clock.advance('2m');
    expect(alertsTo(mehmet, kemal)).toEqual(['Kemal < Güvenlik sayacı doldu, saat 12:30']);
  });

  for (const [how, goes] of [
    ['leaves', (_: TestMember, who: TestMember) => leave(who)],
    ['is removed', remove],
    ['deletes the account', (_: TestMember, who: TestMember) => deleteAccount(who)],
  ] as const) {
    test(`the last one ${how}: the close contacts hear first, and the person reads so at once`, async () => {
      const { ayse, mehmet, nermin, kemal } = await home();
      await start(nermin, [mehmet], { note: 'Eve yürüyorum' });
      await nermin.phone.at(northOfHome(500));
      kit.clear();

      await goes(ayse, mehmet);

      expect(reads(nermin, 'timer.who')).toEqual([
        'Güvenlik sayacında değişiklik | ' +
          'Mehmet artık Fambrella ailende değil. “İyiyim” demezsen Kemal haber alacak.',
      ]);
      const { reminders } = await nermin.phone.get('/config');
      expect(reminders.at(-1).body).toBe('“İyiyim” demezsen Kemal haber alacak.');
      await kit.clock.advance('32m');
      // At once, but without what she wrote for Mehmet and without the position.
      expect(alertsTo(ayse, mehmet, kemal)).toEqual(['Kemal < Güvenlik sayacı doldu, saat 12:30']);
      expect(last(kemal, 'timer.alert').data).toMatchObject({ point: null, place: null });
    });
  }

  test('when somebody who stood in for them goes as well, the person reads who it is now', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    await start(nermin, [mehmet]);
    await leave(mehmet);
    kit.clear();
    await leave(kemal);
    expect(reads(nermin, 'timer.who')).toEqual([
      'Güvenlik sayacında değişiklik | Kemal artık Fambrella ailende değil. “İyiyim” demezsen Ayşe haber alacak.',
    ]);
    await kit.clock.advance('32m');
    expect(alertsTo(ayse)).toHaveLength(1);
  });

  test('when nobody else is left it ends, and says so', async () => {
    await newDay();
    const { ayse, can } = await family({ members: { ayse: 'owner', can: 'adult' } });
    await start(ayse, [can]);
    kit.clear();
    await leave(can);
    expect(reads(ayse, 'timer.over')).toEqual([
      'Güvenlik sayacın kapandı | Ailede senden başka kimse kalmadı, haber verebileceğimiz biri yok.',
    ]);
    expect(await mine(ayse)).toEqual([]);
  });

  test('after the alert: when it was the only one who had heard it, others are looked for', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    const { id } = await start(nermin, [mehmet]);
    await kit.clock.advance('40m');
    expect(alertsTo(ayse, kemal)).toEqual([]);
    kit.clear();

    await leave(mehmet);

    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `timer:${id}:1` } });
    expect(mehmet.phone.received).toContainEqual(gone);
    await mineIs(mehmet, id).fails('not_found');
    expect(alertsTo(ayse, kemal)).toEqual(['Kemal < Güvenlik sayacı doldu, saat 12:30']);
    expect(reads(nermin, 'timer.who')).toEqual([
      'Güvenlik sayacında değişiklik | ' +
        'Mehmet artık Fambrella ailende değil. “İyiyim” demediğin için Kemal haber aldı. İyiysen şimdi söyle.',
    ]);
    await kit.clock.advance('1m');
    expect(alertsTo(ayse)).toEqual([]);
  });

  test('and when somebody else had heard it too, nobody is woken again', async () => {
    const { mehmet, nermin, kemal } = await home();
    await start(nermin, [mehmet, kemal]);
    await kit.clock.advance('40m');
    kit.clear();
    await leave(mehmet);
    await kit.clock.advance('1m');
    expect(alertsTo(kemal)).toEqual([]);
    expect(kit.pushes(nermin)).toEqual([]);
  });
});
