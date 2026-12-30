import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { northOfHome, stories } from '../checkins/testing.ts';

const kit = await createKit();
const { at, feed, home, last, leave, liveHere, meant, reads, safe, sos, tablet, token } = stories(kit);

/** "30 dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır." */
const start = async (who: TestMember, chosen: TestMember[], more: object = {}): Promise<Json> =>
  who.post('/timers', { id: randomUUID(), minutes: 30, alertIds: chosen.map(({ id }) => id), ...more });
const active = async (who: TestMember): Promise<Json[]> => (await who.get('/timers?status=active')).items;
/** Where this person sees the other one. */
const whereIs = async (viewer: TestMember, person: TestMember) => {
  const { items } = await kit.ctx.positions.current(await viewer.me(), [await person.me()]);
  return items[0]?.approximate === false ? items[0].point : null;
};

describe('a safety timer', () => {
  test('runs on the server, and until it is up nobody else hears of it', async () => {
    const { ayse, mehmet, nermin } = await home();

    const timer = await start(ayse, [mehmet, nermin], { note: ' Eve yürüyorum ' });

    expect(timer).toEqual({
      id: timer.id,
      memberId: ayse.id,
      note: 'Eve yürüyorum',
      alertIds: [mehmet.id, nermin.id],
      startedAt: at('09:00'),
      endsAt: at('09:30'),
      graceSec: 120,
      status: 'running',
      alertedAt: null,
      told: [],
      finishedAt: null,
    });
    expect(await active(ayse)).toEqual([timer]);
    expect(await ayse.get(`/timers/${timer.id}`)).toEqual(timer);
    expect(kit.events(ayse, 'timer.changed')).toMatchObject([{ data: { id: timer.id, memberId: ayse.id } }]);
    expect(await active(mehmet)).toEqual([]);
    await mehmet.get(`/timers/${timer.id}`).fails('not_found');
    expect([...kit.events(mehmet), ...kit.pushes(mehmet)]).toEqual([]);
    // Meanwhile her phone records the way, also when nobody can see her.
    expect((await ayse.phone.get('/config')).tracking).toMatchObject({
      enabled: true,
      live: { intervalSec: 60 },
    });
  });

  test('warns and rings on the phone itself, so it does so without internet too', async () => {
    const { ayse, mehmet } = await home();
    const { id } = await start(ayse, [mehmet]);

    const { reminders } = await ayse.phone.get('/config');

    const actions = [
      { id: 'ok', label: 'İyiyim', kind: 'server' },
      { id: 'more', label: '15 dakika daha', kind: 'server' },
    ];
    const common = {
      kind: 'timer',
      body: '“İyiyim” demezsen Mehmet haber alacak.',
      link: `/timers/${id}?family=${ayse.familyId}`,
      tag: `timer:${id}`,
      actions,
    };
    expect(reminders).toMatchObject([
      { ...common, at: at('09:28'), title: 'Süre dolmak üzere', sound: 'soft' },
      { ...common, at: at('09:30'), title: 'Süre doldu', sound: 'urgent' },
    ]);
    await ayse.post(`/timers/${id}/done`);
    expect((await ayse.phone.get('/config')).reminders).toEqual([]);
  });

  test('sent twice starts once, and one runs at a time', async () => {
    const { ayse, mehmet, nermin } = await home();
    const body = { id: randomUUID(), minutes: 30, alertIds: [mehmet.id] };

    const first = await ayse.post('/timers', body);
    await kit.clock.advance('1m');
    expect(await ayse.post('/timers', body)).toEqual(first);

    const problem = await ayse.post('/timers', { minutes: 10, alertIds: [nermin.id] }).fails('conflict');
    expect(problem).toMatchObject({
      message: 'Bir sayacın zaten çalışıyor.',
      details: { timerId: first.id },
    });
    await ayse.post(`/timers/${first.id}/cancel`);
    // Two devices at the same moment.
    const results = await Promise.allSettled([start(ayse, [mehmet]), start(ayse, [mehmet])]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await active(ayse)).toHaveLength(1);
  });

  test('does not rely on somebody whose app is off', async () => {
    const { ayse, mehmet, nermin } = await kit.family({
      members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, nermin: 'elder' },
    });
    await kit.clock.jump('8d');
    for (const { phone } of [ayse, mehmet, nermin]) await phone.beat();

    const { message } = await ayse.post('/timers', { minutes: 30, alertIds: [mehmet.id] }).fails('conflict');
    expect(message).toBe('Mehmet: Fambrella telefonunda kapalı. Başka birini seç.');
    // With somebody else who hears it at once he may be there, and is told in the last step.
    expect((await start(ayse, [mehmet, nermin])).alertIds).toEqual([mehmet.id, nermin.id]);
  });

  test('needs somebody else of the family', async () => {
    const { ayse, mehmet } = await home();
    await ayse.post('/timers', { minutes: 30, alertIds: [] }).fails('invalid_request');
    await ayse.post('/timers', { minutes: 0, alertIds: [mehmet.id] }).fails('invalid_request');
    await ayse.post('/timers', { minutes: 30, alertIds: [mehmet.id, randomUUID()] }).fails('not_found');
    const problem = await ayse.post('/timers', { minutes: 30, alertIds: [ayse.id] }).fails('invalid_request');
    expect(problem.message).toBe('Kendin dışında birini seç.');
    expect(await active(ayse)).toEqual([]);
  });
});

describe('the time is up', () => {
  test('first the phone rings loudly, and nobody else hears of it', async () => {
    const { ayse, mehmet, nermin } = await home();
    const { id } = await start(ayse, [mehmet, nermin]);
    await kit.clock.advance('29m');
    expect(kit.pushes(ayse)).toEqual([]);

    await kit.clock.advance('1m');

    expect(kit.pushes(ayse)).toMatchObject([
      {
        type: 'timer.due',
        priority: 'critical',
        title: 'Süre doldu',
        body: '“İyiyim” demezsen Mehmet ve Nermin haber alacak.',
        notify: {
          tag: `timer:${id}`,
          sound: 'urgent',
          ongoing: true,
          actions: [
            { id: 'ok', label: 'İyiyim' },
            { id: 'more', label: '15 dakika daha' },
          ],
        },
        data: { timerId: id, graceSec: 120, people: [mehmet.id, nermin.id] },
      },
    ]);
    await kit.clock.advance('119s');
    expect(await active(ayse)).toMatchObject([{ status: 'due' }]);
    expect([...kit.pushes(mehmet), ...kit.pushes(nermin)]).toEqual([]);

    // At the last second, and that is all.
    expect(await ayse.phone.press(last(ayse), 'ok')).toBe('Sayaç kapandı.');
    await kit.clock.advance('1h');
    expect([...kit.pushes(mehmet), ...kit.pushes(nermin)]).toEqual([]);
    expect(await active(ayse)).toEqual([]);
    expect(await ayse.get(`/timers/${id}`)).toMatchObject({ status: 'done', told: [] });
    expect(await feed(mehmet, 'timer')).toEqual([]);
  });

  test('without an answer the chosen people hear of it, and see where the person is and was', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await liveHere(ayse);
    await ayse.share([mehmet, nermin, kemal, can], { mode: 'off' });
    await ayse.phone.at(northOfHome(3000));
    await kit.clock.advance('1m');
    const { id } = await start(ayse, [mehmet, nermin], { note: 'Eve yürüyorum' });
    await kit.clock.advance('10m');
    await ayse.phone.at(northOfHome(1200));
    await kit.clock.advance('10m');
    await ayse.phone.at(northOfHome(380));
    expect(await whereIs(mehmet, ayse)).toBe(null);

    await kit.clock.to(at('09:33'));

    for (const chosen of [mehmet, nermin]) {
      expect(kit.pushes(chosen)).toMatchObject([
        {
          type: 'timer.alert',
          priority: 'critical',
          memberId: ayse.id,
          title: 'Ayşe yanıt vermiyor',
          body: '“Eve yürüyorum” için güvenlik sayacı doldu, saat 12:31 · Evden 380 m',
          notify: { link: `/timers/${id}`, actions: [{ id: 'call', phone: '+90 555 000 00 01' }] },
          data: {
            timerId: id,
            memberId: ayse.id,
            name: 'Ayşe',
            phone: '+90 555 000 00 01',
            point: { ...northOfHome(380), at: at('09:21') },
            place: 'Evden 380 m',
            startedAt: at('09:01'),
          },
        },
      ]);
      expect(await whereIs(chosen, ayse)).toMatchObject(northOfHome(380));
      // The way since the timer began, and nothing from before it.
      const view = async (time: string) =>
        kit.ctx.access.locationView(await chosen.me(), await ayse.me(), new Date(at(time)));
      expect(await view('09:11')).toBe('precise');
      expect(await view('09:00')).toBe('none');
    }
    const alerted = { status: 'alerted', alertedAt: at('09:33') };
    const told = [mehmet, nermin].map((one) => ({
      memberId: one.id,
      at: at('09:33'),
      reachedAt: at('09:33'),
    }));
    expect(await active(mehmet)).toMatchObject([{ id, note: 'Eve yürüyorum', ...alerted, told }]);
    expect(await active(ayse)).toMatchObject([{ id, ...alerted }]);
    expect(await feed(mehmet, 'timer')).toMatchObject([
      { type: 'timer.alerted', subjectId: ayse.id, data: { timerId: id, note: 'Eve yürüyorum' } },
    ]);
    // Everybody else notices nothing.
    for (const other of [kemal, can]) {
      expect(kit.pushes(other)).toEqual([]);
      expect(await whereIs(other, ayse)).toBe(null);
      expect(await feed(other, 'timer')).toEqual([]);
      await other.get(`/timers/${id}`).fails('not_found');
    }
    expect((await ayse.phone.get('/config')).tracking.live).toMatchObject({ intervalSec: 10 });
    expect((await ayse.phone.get('/config')).reminders).toEqual([]);
  });

  test('a phone that comes back after the alert does not say that somebody will hear of it', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await ayse.phone.offline();
    await kit.clock.advance('31m');
    await kit.clock.advance('9m');
    expect(kit.pushes(mehmet)).toHaveLength(1);

    await ayse.phone.online();

    expect(reads(ayse)).toEqual(['Süre doldu | “İyiyim” demediğin için Mehmet haber aldı. İyiysen şimdi söyle.']);
    await ayse.phone.press(last(ayse), 'ok');
    expect(reads(mehmet).slice(1)).toEqual(['Ayşe iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
  });

  test('says only what is known when there is no note and no position', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await kit.clock.advance('32m');
    expect(reads(mehmet)).toEqual(['Ayşe yanıt vermiyor | Güvenlik sayacı doldu, saat 12:30']);
    expect(last(mehmet).data).toMatchObject({ point: null, place: null });
  });

  test('no alarm ends with nobody: the next circles read only whose timer it is', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await liveHere(nermin);
    await nermin.share([ayse, mehmet, kemal, can], { mode: 'off' });
    const { id } = await start(nermin, [can], { note: 'Doktora gidiyorum' });
    await nermin.phone.at(northOfHome(500));
    // Can's phone lies in total silence, and Kemal's has lost its network without a word.
    can.phone.canRing = false;
    kemal.phone.vanish();
    await kit.clock.advance('32m');
    expect([...kit.pushes(ayse), ...kit.pushes(mehmet)]).toEqual([]);

    await kit.clock.advance('20s');
    expect([...kit.pushes(ayse), ...kit.pushes(mehmet)]).toEqual([]);
    await kit.clock.advance('20s');

    for (const other of [ayse, mehmet]) {
      expect(reads(other)).toEqual([
        'Nermin yanıt vermiyor | Güvenlik sayacı doldu, saat 12:30. Haber vermek istediği kişilere de ulaşamadık.',
      ]);
      expect(last(other)).toMatchObject({
        priority: 'critical',
        notify: { link: `/member/${nermin.id}` },
        data: { point: null, place: null },
      });
      expect(await feed(other, 'timer')).toMatchObject([{ data: { note: null } }]);
      expect(await whereIs(other, nermin)).toBe(null);
      expect(await active(other)).toEqual([]);
      await other.get(`/timers/${id}`).fails('not_found');
    }
    const { told } = await nermin.get(`/timers/${id}`);
    expect(told.map((one: Json) => [one.memberId, one.at]).slice(0, 2)).toEqual([
      [can.id, at('09:32')],
      [kemal.id, at('09:32:20')],
    ]);
    kit.clear();
    await kit.clock.advance('10m');
    expect([ayse, mehmet, can].flatMap((one) => kit.pushes(one))).toEqual([]);
  });

  test('when the chosen people have left the family, the close contacts hear at once', async () => {
    const { nermin, kemal, can, mehmet } = await home();
    await start(nermin, [can]);
    await leave(can);
    await kit.clock.advance('32m');
    expect(kit.pushes(kemal)).toMatchObject([{ type: 'timer.alert', data: { place: null } }]);
    expect(kit.pushes(mehmet)).toEqual([]);
  });
});

describe('more time', () => {
  test('is added while it runs, and once however often it is pressed', async () => {
    const { ayse, mehmet } = await home();
    const { id, endsAt } = await start(ayse, [mehmet]);

    const more = { minutes: 15, endsAt };
    expect(await ayse.post(`/timers/${id}/extend`, more)).toMatchObject({ endsAt: at('09:45') });
    expect(await ayse.post(`/timers/${id}/extend`, more)).toMatchObject({ endsAt: at('09:45') });

    await kit.clock.advance('44m');
    expect(kit.pushes(ayse)).toEqual([]);
    await kit.clock.advance('1m');
    // From the notification it counts from now, also when it is pressed on two devices.
    await kit.clock.advance('1m');
    const push = last(ayse);
    const other = await tablet(ayse);
    expect(await ayse.phone.press(push, 'more')).toBe('Yeni bitiş saati 13:01.');
    expect(await other.phone.press(push, 'more')).toBe('Yeni bitiş saati 13:01.');
    expect(await active(ayse)).toMatchObject([{ status: 'running', endsAt: at('10:01') }]);
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('after the alert: whoever heard of it reads the new end, and sees nothing more', async () => {
    const { ayse, mehmet, nermin } = await home();
    await ayse.share([mehmet, nermin], { mode: 'off' });
    const { id } = await start(ayse, [mehmet]);
    await ayse.phone.at(northOfHome(500));
    await kit.clock.advance('35m');
    expect(await whereIs(mehmet, ayse)).not.toBe(null);
    kit.clear();

    await ayse.post(`/timers/${id}/extend`, { minutes: 20 });

    expect(reads(mehmet)).toEqual(['Ayşe iyi | Güvenlik sayacını uzattı, yeni bitiş saati 12:55.']);
    expect(kit.pushes(nermin)).toEqual([]);
    expect(await whereIs(mehmet, ayse)).toBe(null);
    await mehmet.get(`/timers/${id}`).fails('not_found');
    // And if she does not answer then either, it is a new alert.
    await kit.clock.advance('22m');
    expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
  });
});

describe('it is over', () => {
  test('everybody who was alarmed hears it, and nobody sees the person any longer', async () => {
    const { ayse, mehmet, nermin } = await home();
    await ayse.share([mehmet, nermin], { mode: 'off' });
    const { id } = await start(ayse, [mehmet]);
    await ayse.phone.at(northOfHome(500));
    await kit.clock.advance('33m');
    kit.clear();

    expect(await ayse.post(`/timers/${id}/done`)).toMatchObject({
      status: 'done',
      finishedAt: at('09:33'),
    });
    expect(await ayse.post(`/timers/${id}/done`)).toMatchObject({ finishedAt: at('09:33') });

    expect(reads(mehmet)).toEqual(['Ayşe iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
    // It takes the place of the alert on the phone.
    expect(last(mehmet).notify).toMatchObject({ tag: `timer:${id}:1`, link: `/timers/${id}` });
    expect(kit.pushes(nermin)).toEqual([]);
    expect(await whereIs(mehmet, ayse)).toBe(null);
    expect(await active(mehmet)).toEqual([]);
    expect(await mehmet.get(`/timers/${id}`)).toMatchObject({ status: 'done' });
    expect(await feed(mehmet, 'timer')).toMatchObject([{ type: 'timer.done' }, { type: 'timer.alerted' }]);
    await ayse.post(`/timers/${id}/extend`, { minutes: 5 }).fails('gone');
  });

  test('taken back while it runs, nobody ever hears of it', async () => {
    const { ayse, mehmet } = await home();
    const { id } = await start(ayse, [mehmet]);
    expect(await ayse.post(`/timers/${id}/cancel`)).toMatchObject({ status: 'cancelled' });
    await kit.clock.advance('1h');
    expect([...kit.pushes(ayse), ...kit.pushes(mehmet)]).toEqual([]);
    expect((await ayse.phone.get('/config')).tracking.live).toBe(null);
  });

  test('"İyiyim" from the widget or the lock screen ends one that has run out, and no other', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await kit.clock.advance('10m');
    await ayse.phone.post('/ok', { at: kit.clock.now() });
    expect(await active(ayse)).toMatchObject([{ status: 'running' }]);

    await kit.clock.to(at('09:35'));
    kit.clear();
    await ayse.phone.post('/ok', { at: kit.clock.now() });

    // Mehmet hears it once, and in the words of the timer.
    expect(reads(mehmet)).toEqual(['Ayşe iyi | “İyiyim” dedi, güvenlik sayacı kapandı.']);
    expect(await active(ayse)).toEqual([]);
  });

  test('a press that had to wait for the internet says when it was made', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await kit.clock.advance('30m');
    const ok = token(last(ayse), 'ok');
    await ayse.phone.offline();
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
    kit.clear();

    await ayse.phone.post('/actions', { token: ok, at: at('09:31') });

    expect(reads(mehmet)).toEqual(['Ayşe iyi | “İyiyim” dedi, saat 12:31. Güvenlik sayacı kapandı.']);
  });

  test('by itself twelve hours after the alert, and that is no all-clear', async () => {
    const { ayse, mehmet } = await home();
    await ayse.share([mehmet], { mode: 'off' });
    const { id } = await start(ayse, [mehmet]);
    await ayse.phone.at(northOfHome(500));
    await kit.clock.advance('32m');
    kit.clear();
    await kit.clock.jump('11h');
    await kit.clock.jump('1h');

    expect(reads(mehmet)).toEqual([
      'Ayşe yanıt vermiyor | Uyarı kendiliğinden kapandı. Haber almadıysan hemen ara.',
    ]);
    expect(await mehmet.get(`/timers/${id}`)).toMatchObject({ status: 'alerted', finishedAt: at('21:32') });
    expect(await active(ayse)).toEqual([]);
    expect(await whereIs(mehmet, ayse)).toBe(null);
  });

  test('only the person can change it', async () => {
    const { ayse, mehmet, nermin } = await home();
    const { id } = await start(ayse, [mehmet]);
    for (const path of ['done', 'cancel']) await mehmet.post(`/timers/${id}/${path}`).fails('not_found');
    await kit.clock.advance('32m');
    for (const path of ['done', 'cancel']) {
      await mehmet.post(`/timers/${id}/${path}`).fails('forbidden');
      await nermin.post(`/timers/${id}/${path}`).fails('not_found');
    }
    await mehmet.post(`/timers/${id}/extend`, { minutes: 15 }).fails('forbidden');
    expect(await active(ayse)).toMatchObject([{ status: 'alerted' }]);
  });

  test('when the person leaves the family', async () => {
    const { ayse, mehmet, can } = await home();
    await start(can, [mehmet]);
    await leave(can);
    await kit.clock.advance('1h');
    expect([...kit.pushes(mehmet), ...kit.pushes(ayse)]).toEqual([]);
  });

  test('when they leave after the alert, whoever was told hears that it is over', async () => {
    const { mehmet, can } = await home();
    await start(can, [mehmet]);
    await kit.clock.advance('32m');
    kit.clear();
    await leave(can);
    expect(reads(mehmet)).toEqual([
      'Can yanıt vermiyor | Uyarı kendiliğinden kapandı. Haber almadıysan hemen ara.',
    ]);
  });

  test('when they delete their account, nothing more is written about them', async () => {
    const { mehmet, can } = await home();
    await start(can, [mehmet]);
    await kit.clock.advance('32m');
    kit.clear();
    await kit.ctx.accounts.delete(can.userId);
    await kit.clock.advance('13h');
    expect(kit.pushes(mehmet).map((push) => push.title)).toEqual(['Can aileden ayrıldı']);
  });
});

describe('an SOS', () => {
  test('is the louder one: the alert ends without a word', async () => {
    const { ayse, mehmet, kemal, can } = await home();
    mehmet.phone.canRing = false;
    const { id } = await start(ayse, [mehmet]);
    await kit.clock.advance('32m');
    const alert = last(mehmet, 'timer.alert');
    kit.clear();

    await sos(ayse);
    await kit.clock.advance('1m');

    expect(mehmet.phone.received).toContainEqual(
      expect.objectContaining({ type: 'cancel', data: { tag: alert.notify?.tag } }),
    );
    // No further circle, and no "all is well" either.
    expect([mehmet, kemal, can].flatMap((one) => kit.pushes(one))).toEqual([]);
    expect(await ayse.get(`/timers/${id}`)).toMatchObject({ status: 'alerted', finishedAt: at('09:32') });
  });

  test('a timer that runs out while everybody knows already is silent', async () => {
    const { ayse, mehmet } = await home();
    const { id } = await start(ayse, [mehmet]);
    await kit.clock.advance('20m');
    await sos(ayse);
    kit.clear();
    await kit.clock.advance('15m');
    expect([...kit.pushes(ayse, 'timer.due'), ...kit.pushes(mehmet)]).toEqual([]);
    expect(await ayse.get(`/timers/${id}`)).toMatchObject({ status: 'cancelled' });
  });

  test('a silent one: whoever is left out sees the alert go on, whoever knows of it does not', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await meant(nermin, [mehmet]);
    const { id } = await start(nermin, [mehmet, kemal]);
    await kit.clock.advance('32m');
    kit.clear();

    await sos(nermin, 'silent');
    await kit.clock.advance('1m');

    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `timer:${id}:1` } });
    expect(mehmet.phone.received).toContainEqual(gone);
    expect(kemal.phone.received).toEqual([]);
    expect(kit.events(kemal)).toEqual([]);
    expect(await active(kemal)).toMatchObject([{ id, status: 'alerted' }]);
    expect([ayse, kemal, can].flatMap((one) => kit.pushes(one))).toEqual([]);
  });

  test('nor does it show that the phone of whoever knows has lost the alert', async () => {
    const { mehmet, nermin, kemal } = await home();
    await meant(nermin, [mehmet]);
    const { id } = await start(nermin, [mehmet, kemal]);
    await mehmet.phone.offline();
    await kit.clock.advance('32m');
    const mehmetIn = async () =>
      (await kemal.get(`/timers/${id}`)).told.find((one: Json) => one.memberId === mehmet.id);
    expect(await mehmetIn()).toMatchObject({ reachedAt: null });

    await sos(nermin, 'silent');
    await mehmet.phone.online();
    kit.clear();
    await kit.clock.advance('1m');

    expect((await mehmetIn()).reachedAt).not.toBeNull();
    expect(kit.events(kemal)).toMatchObject([{ type: 'timer.changed', data: { id } }]);
  });

  test('whoever knows stands in the list, and does not end the search while they cannot be reached', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await meant(nermin, [kemal]);
    const { id } = await start(nermin, [mehmet]);
    for (const { phone } of [mehmet, kemal]) await phone.offline();
    await kit.clock.advance('32m');
    await sos(nermin, 'silent');
    kit.clear();
    const told = async () => (await mehmet.get(`/timers/${id}`)).told.map((one: Json) => one.memberId);

    await kit.clock.advance('20s');
    expect(await told()).toEqual([mehmet.id, kemal.id]);
    expect([ayse, can].flatMap((one) => kit.pushes(one))).toEqual([]);

    await kit.clock.advance('20s');
    expect((await told()).toSorted()).toEqual([mehmet.id, kemal.id, ayse.id, can.id].toSorted());
    for (const one of [ayse, can]) expect(kit.pushes(one, 'timer.alert')).toHaveLength(1);
    await kemal.phone.online();
    expect(kit.pushes(kemal, 'timer.alert')).toEqual([]);
  });

  test('a timer that runs out during a silent one is only for those who know of it', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await home();
    await meant(nermin, [mehmet]);
    await start(nermin, [kemal, mehmet]);
    const sosId = await sos(nermin, 'silent');
    kit.clear();

    await kit.clock.advance('40m');

    expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
    expect([ayse, kemal, can].flatMap((one) => kit.pushes(one, 'timer.alert'))).toEqual([]);
    expect(await active(kemal)).toEqual([]);
    expect(await feed(kemal, 'timer')).toEqual([]);
    await safe(nermin, sosId);
    expect(kit.pushes(kemal, 'timer.alert')).toEqual([]);
  });
});

describe('the server restarts', { timeout: 60_000 }, () => {
  test('while it runs and while it rings: nothing is lost, and nothing comes twice', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await kit.clock.advance('29m');
    await kit.restart();
    await kit.clock.advance('1m');
    await kit.restart();
    await kit.clock.advance('1m');
    await kit.restart();
    await kit.clock.advance('10m');
    expect(kit.pushes(ayse, 'timer.due')).toHaveLength(1);
    expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
  });

  test('after a long time away the phone rings first, and an answer that waited there still counts', async () => {
    const { ayse, mehmet } = await home();
    await start(ayse, [mehmet]);
    await kit.clock.advance('30m');
    const ok = token(last(ayse), 'ok');

    // She pressed while the server was away.
    await kit.clock.jump('20m');
    await kit.restart();
    expect(kit.pushes(mehmet)).toEqual([]);
    await kit.clock.advance('1m');
    await ayse.phone.post('/actions', { token: ok, at: at('09:31') });
    await kit.clock.advance('10m');

    expect(kit.pushes(mehmet)).toEqual([]);
  });
});
