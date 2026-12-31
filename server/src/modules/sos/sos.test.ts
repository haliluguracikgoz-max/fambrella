import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { fix, HOME, north, SCHOOL, stories } from './testing.ts';

const kit = await createKit();
const { addPlaces, alarms, end, from, help, joins, listed, reach, received, remove, reports } = stories(kit);
const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', nermin: 'elder' } as const;

/** How the phone in danger learns of somebody nobody could reach. */
const person = ({ id: memberId, name }: TestMember, phone: string) => ({ memberId, name, phone });
/** Nobody hears these phones. */
const mute = (...members: TestMember[]) => {
  for (const { phone } of members) phone.canRing = false;
};

describe('Zeynep holds the button', () => {
  test('everybody hears at once who it is and where, in their own language', async () => {
    const { ayse, john, zeynep } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, zeynep: 'child' },
    });
    await addPlaces(ayse);
    const at = from();

    const { id } = await help(zeynep, { point: fix(north(-1200)) });

    expect(alarms(ayse)).toMatchObject([
      {
        title: 'Zeynep yardım istiyor',
        body: 'Evden 1,2 km',
        priority: 'critical',
        memberId: zeynep.id,
        notify: {
          channel: 'sos',
          tag: `sos:${id}`,
          link: `/sos/${id}`,
          sound: 'urgent',
          face: { name: 'Zeynep' },
          actions: [
            { id: 'coming', label: 'Geliyorum', kind: 'server' },
            { id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 03' },
          ],
        },
        data: {
          sosId: id,
          name: 'Zeynep',
          phone: '+90 555 000 00 03',
          kind: 'sos',
          quiet: false,
          point: { ...north(-1200), accuracy: 8 },
          place: 'Evden 1,2 km',
          startedAt: at(),
        },
      },
    ]);
    expect(alarms(john)).toMatchObject([
      { title: 'Zeynep needs help', body: '1.2 km from home', data: { place: '1.2 km from home' } },
    ]);
    // Her own phone knows it best and stays free for her.
    expect(alarms(zeynep)).toEqual([]);
  });

  test('a place of the family is named, and without a position nobody waits for one', async () => {
    const { ayse, zeynep, can } = await kit.family({
      members: { ayse: 'owner', zeynep: 'child', can: 'child' },
    });
    await addPlaces(ayse);
    await help(can, { note: '  Bileğimi burktum ' });
    await help(zeynep, { point: fix(SCHOOL) });

    expect(alarms(ayse).map(({ title, body }) => [title, body])).toEqual([
      ['Can yardım istiyor', 'Konumu henüz bilinmiyor · “Bileğimi burktum”'],
      ['Zeynep yardım istiyor', 'Okul'],
    ]);
    expect(alarms(ayse)[0]?.data).toMatchObject({ point: null, place: null });
  });

  test('a family without its home among the places reads that the position is known', async () => {
    const { ayse, john, zeynep, can } = await kit.family({
      members: { ayse: 'owner', john: { role: 'adult', lang: 'en' }, zeynep: 'child', can: 'child' },
    });
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    // The card on a locked phone says how far away it is, and has nothing to say instead.
    const data = { point: { ...SCHOOL, accuracy: 8 }, place: null };
    expect(alarms(ayse)).toMatchObject([{ body: 'Konumu haritada', data }]);
    expect(alarms(john)).toMatchObject([{ body: 'Location on the map', data }]);
    await end(zeynep, id);

    // A place that is not the home names nothing when somebody is elsewhere.
    await ayse.post('/places', { name: 'Okul', kind: 'school', ...SCHOOL, radiusM: 150 });
    kit.clear();
    await help(can, { point: fix(HOME) });
    expect(alarms(ayse)).toMatchObject([{ body: 'Konumu haritada', data: { place: null } }]);
  });

  test('a crash says why nobody may have pressed anything', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    await help(zeynep, { kind: 'crash', point: fix(SCHOOL) });
    expect(alarms(ayse)).toMatchObject([
      {
        title: 'Zeynep kaza geçirmiş olabilir',
        body: 'Konumu haritada · Telefonu sert bir darbe algıladı, sonra yanıt gelmedi',
      },
    ]);
  });

  test('the app shows it to everybody, with who else knows', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    mute(ayse, mehmet, nermin);
    const at = from();
    const { id, items } = await help(zeynep, { point: fix(SCHOOL) });

    const response = { reached: false, sms: false, seenAt: null, comingAt: null };
    const sos = {
      id,
      familyId: ayse.familyId,
      memberId: zeynep.id,
      person: { name: 'Zeynep', phone: '+90 555 000 00 03' },
      kind: 'sos',
      startedAt: at(),
      endedAt: null,
      endedBy: null,
      reason: null,
      point: SCHOOL,
      responses: [ayse, mehmet, nermin].map(({ id: memberId, name }) => ({ memberId, name, ...response })),
    };
    expect(items).toMatchObject([sos]);
    for (const member of [ayse, mehmet, nermin, zeynep]) {
      expect((await member.user.get('/me/sos')).items).toMatchObject([sos]);
      expect(await member.user.get(`/me/sos/${id}`)).toMatchObject(sos);
      expect(kit.events(member, 'sos.changed')).toMatchObject([{ data: { id, memberId: zeynep.id } }]);
      expect((await member.get('/feed')).items).toMatchObject([
        { type: 'sos.started', actorId: zeynep.id, subjectId: zeynep.id, data: { sosId: id, kind: 'sos' } },
      ]);
    }
  });

  test('nobody outside the family learns that there is one', async () => {
    const { zeynep } = await kit.family({ members: FAMILY });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    const { id } = await help(zeynep);

    await kemal.user.get(`/me/sos/${id}`).fails('not_found');
    await kemal.post(`/sos/${id}/respond`, { state: 'coming' }).fails('not_found');
    const there = `/families/${zeynep.familyId}/sos/${id}`;
    await kemal.user.post(`${there}/respond`, { state: 'coming' }).fails('not_found');
    await kemal.post(`/sos/${id}/end`, { reason: 'helped' }).fails('not_found');
    await kemal.phone.post(`/sos/${id}/end`, { reason: 'safe' }).fails('not_found');
    expect((await kemal.user.get('/me/sos')).items).toEqual([]);
    expect(kit.pushes(kemal)).toEqual([]);
  });

  test('a call is never refused because something in it is broken', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { items } = await zeynep.phone.post('/sos', {
      id: randomUUID(),
      kind: 'sos',
      at: 'yesterday',
      point: { lat: 40.99, lng: 29.03, accuracy: -5, motion: 'flying', source: 'dream' },
      note: 42,
      smsSentTo: 'nobody',
    });
    expect(items).toMatchObject([{ kind: 'sos', point: { lat: 40.99, lng: 29.03 }, note: null }]);
    expect(alarms(ayse)).toHaveLength(1);
    // Half a position is none, and no reason to say no either.
    const again = { id: items[0].id, kind: 'sos', point: { lat: 91 } };
    expect((await zeynep.phone.post('/sos', again)).items).toMatchObject([{ point: { lat: 40.99 } }]);
  });

  test('the id of a call that grew out of "Yardım lazım" is as good as any other', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const id = '708c72d2-29aa-8f73-bd5a-0bb46451b1d9';
    await help(zeynep, { id });
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ id, endedAt: null });
  });

  test('somebody without a family is told so at once, because then only an SMS helps', async () => {
    const elif = await kit.user('Elif');
    expect((await help(elif)).items).toEqual([]);
    // Alone in the family it is the same: there is nobody in the list.
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });
    expect((await help(kemal)).items).toMatchObject([{ memberId: kemal.id, responses: [] }]);
  });

  test('two people in one car call at the same moment', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const [first, second] = await Promise.all([
      help(mehmet, { kind: 'crash', point: fix(SCHOOL) }),
      help(zeynep, { kind: 'crash', point: fix(SCHOOL) }),
    ]);

    for (const member of [ayse, nermin]) {
      expect(alarms(member).map((push) => push.data['sosId'])).toEqual(
        expect.arrayContaining([first.id, second.id]),
      );
      expect((await member.user.get('/me/sos')).items).toHaveLength(2);
    }
    // They hear of each other as well.
    expect(alarms(mehmet)).toMatchObject([{ title: 'Zeynep kaza geçirmiş olabilir' }]);
    expect(alarms(zeynep)).toMatchObject([{ title: 'Mehmet kaza geçirmiş olabilir' }]);
  });

  test('two in danger at once: each knows of the other, and neither SOS ends the other', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const his = await help(mehmet, { point: fix(HOME) });
    await kit.clock.advance('5s');
    const hers = await help(zeynep, { point: fix(SCHOOL) });
    const running = async (one: TestMember) =>
      (await one.user.get('/me/sos')).items.map((sos: Json) => sos.id).toSorted();
    const both = [his.id, hers.id].toSorted();
    for (const one of [ayse, mehmet, zeynep, nermin]) expect(await running(one)).toEqual(both);
    // The phone of whoever calls rings for the other one too, and counts as a phone that was reached.
    await kit.clock.advance('10s');
    expect(reach(mehmet)).toMatchObject({ sosId: his.id, complete: true, unreached: [] });
    expect(reach(mehmet).reached).toContain(zeynep.id);
    expect(reach(zeynep)).toMatchObject({ sosId: hers.id, complete: true, unreached: [] });
    expect(reach(zeynep).reached).toContain(mehmet.id);

    // Whoever is in danger can look at the other one, and answers only there.
    await zeynep.post(`/sos/${his.id}/respond`, { state: 'seen' });
    await ayse.post(`/sos/${his.id}/respond`, { state: 'coming' });
    expect(reach(mehmet)).toMatchObject({ seen: [zeynep.id], coming: [ayse.id] });
    expect(reach(zeynep)).toMatchObject({ sosId: hers.id, seen: [], coming: [] });

    kit.clear();
    await end(zeynep, hers.id);
    expect(kit.pushes(mehmet, 'sos.end')).toMatchObject([{ data: { sosId: hers.id } }]);
    for (const one of [ayse, mehmet, zeynep, nermin]) expect(await running(one)).toEqual([his.id]);
    expect((await mehmet.phone.get('/config')).sos.activeId).toBe(his.id);
    expect((await zeynep.phone.get('/config')).sos.activeId).toBeNull();

    // His goes on: where he is still reaches everybody, also her.
    await kit.clock.advance('1m');
    await mehmet.phone.at(north(600));
    expect((await zeynep.user.get(`/me/sos/${his.id}`)).point).toMatchObject(north(600));
    await end(mehmet, his.id);
    expect(await running(ayse)).toEqual([]);
  });
});

describe('who has heard it', () => {
  test('a phone that has the alarm and does not ring reaches nobody', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    mute(mehmet);
    await nermin.phone.offline();
    const { id } = await help(zeynep);

    // Good news at once. For bad news it is too early: a phone may still begin to ring.
    const early = {
      sosId: id,
      reached: [ayse.id],
      seen: [],
      coming: [],
      comingAt: {},
      complete: false,
      quiet: [],
      unreached: [],
    };
    expect(reach(zeynep)).toEqual(early);
    await kit.clock.advance('9s');
    expect(reports(zeynep)).toEqual([early]);
    // It comes although nothing has changed, because the text messages hang on it.
    await kit.clock.advance('1s');
    expect(reach(zeynep)).toEqual({
      ...early,
      complete: true,
      unreached: [person(mehmet, '+90 555 000 00 02'), person(nermin, '+90 555 000 00 04')],
    });
    const { responses } = await ayse.user.get(`/me/sos/${id}`);
    expect(responses.map((one: Json) => one.reached)).toEqual([true, false, false]);

    // From now on every change is told at once.
    await nermin.phone.online();
    expect(reach(zeynep)).toMatchObject({ reached: [ayse.id, nermin.id] });
    await mehmet.post(`/sos/${id}/respond`, { state: 'seen' });
    expect(reach(zeynep)).toMatchObject({ reached: [ayse.id, nermin.id], seen: [mehmet.id], unreached: [] });
  });

  test('while the phones begin to ring one after the other, no report is behind the one before', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const others = [ayse, mehmet, nermin];
    mute(...others);
    await help(zeynep);
    // Nobody has been reached, and nobody is accused of it yet.
    expect(reports(zeynep)).toEqual([]);

    await kit.clock.advance('1s');
    await Promise.all(
      others.map(async (one) => {
        const [alarm] = alarms(one);
        if (alarm) await one.phone.confirm(alarm, 'ringing');
      }),
    );
    const told = reports(zeynep).map(({ reached, complete }) => [reached.length, complete]);
    expect(told).toEqual([
      [1, false],
      [2, false],
      [3, false],
    ]);
    await kit.clock.advance('9s');
    expect(reach(zeynep)).toMatchObject({ complete: true, unreached: [] });
    expect(reach(zeynep).reached).toHaveLength(3);
  });

  test('nobody reached: she hears nothing for ten seconds, and then of everybody', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    mute(ayse, mehmet, nermin);
    await help(zeynep);
    await kit.clock.advance('9s');
    expect(reports(zeynep)).toEqual([]);
    await kit.clock.advance('1s');
    expect(reports(zeynep)).toMatchObject([{ reached: [], complete: true }]);
    expect(reach(zeynep).unreached).toHaveLength(3);
  });

  test('the old phone in the kitchen rings, the one in the pocket does not', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    // Mehmet signed in on a new phone, which is the main one from then on.
    const pocket = await kit.user('Mehmet', { email: mehmet.email });
    pocket.phone.canRing = false;
    const { id } = await help(zeynep);
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ reached: [ayse.id, nermin.id] });
    kit.clear();

    // But an answer on any of them is an answer, and the other one is quiet from then on.
    await kit.clock.advance('50s');
    const [alarm] = alarms(mehmet);
    if (!alarm) throw new Error('No alarm');
    expect(await mehmet.phone.press(alarm, 'coming')).toBe('Zeynep geldiğini bizden duyacak');
    expect(reach(zeynep)).toMatchObject({ coming: [mehmet.id], unreached: [] });
    expect(received(pocket).at(-1)).toMatchObject({ type: 'cancel', data: { tag: `sos:${id}` } });
    expect(received(mehmet).filter(({ type }) => type === 'cancel')).toEqual([]);
  });

  test('she reads who has seen it and who is coming, and the first answer counts', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep);

    await kit.clock.advance('20s');
    await ayse.post(`/sos/${id}/respond`, { state: 'seen' });
    await kit.clock.advance('10s');
    const sos = await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    await kit.clock.advance('10s');
    await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    // Only looking at it once more takes nothing back.
    await ayse.post(`/sos/${id}/respond`, { state: 'seen' });

    const mine = { memberId: ayse.id, reached: true, seenAt: at('20s'), comingAt: at('30s') };
    expect(sos.responses[0]).toMatchObject(mine);
    expect((await zeynep.user.get(`/me/sos/${id}`)).responses[0]).toMatchObject(mine);
    expect(reach(zeynep)).toMatchObject({ coming: [ayse.id], seen: [] });
    expect(kit.events(mehmet, 'sos.changed').length).toBeGreaterThan(1);
  });

  test('an answer that waited for the internet says when it was given', async () => {
    const { ayse, mehmet, nermin, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep);
    await kit.clock.advance('15m');

    await mehmet.post(`/sos/${id}/respond`, { state: 'coming', at: at('3m') });
    expect(reach(zeynep)).toMatchObject({ coming: [mehmet.id], comingAt: { [mehmet.id]: at('3m') } });
    // A phone whose clock is fast says nothing about the future, and a slow one nothing about the time before.
    await ayse.post(`/sos/${id}/respond`, { state: 'coming', at: at('2h') });
    await nermin.post(`/sos/${id}/respond`, { state: 'coming', at: at('-5h') });
    const comingAt = { [mehmet.id]: at('3m'), [ayse.id]: at('15m'), [nermin.id]: at() };
    expect(reach(zeynep)).toMatchObject({ unreached: [], comingAt });
    const { responses } = await zeynep.user.get(`/me/sos/${id}`);
    expect(Object.fromEntries(responses.map((one: Json) => [one.memberId, one.comingAt]))).toEqual(comingAt);
  });

  test('nobody waits for somebody who wanted to come more than an hour ago', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep);
    await kit.clock.advance('70m');

    await mehmet.post(`/sos/${id}/respond`, { state: 'coming', at: at('9m') }).fails('gone');
    expect(reach(zeynep)).toMatchObject({ coming: [], comingAt: {} });
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming', at: at('11m') });
    // An older app does not say when.
    await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    const comingAt = { [mehmet.id]: at('11m'), [ayse.id]: at('70m') };
    expect(reach(zeynep)).toMatchObject({ comingAt });

    // When it is over nobody is told off for being late.
    await end(zeynep, id);
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming', at: at('9m') });
  });

  test('whoever has not reacted is told again after one and after three minutes', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming' });

    await kit.clock.advance('59s');
    expect(alarms(ayse)).toHaveLength(1);
    await kit.clock.advance('2m');
    expect(alarms(ayse)).toHaveLength(2);
    await ayse.post(`/sos/${id}/respond`, { state: 'seen' });
    await kit.clock.advance('1h');

    expect(alarms(mehmet)).toHaveLength(1);
    expect(alarms(ayse)).toHaveLength(2);
    expect(alarms(nermin)).toHaveLength(3);
    // The list in the app says it once.
    expect(await listed(nermin)).toEqual([{ type: 'sos.start', title: 'Zeynep yardım istiyor' }]);
  });

  test('an SMS that went out stands next to the name, however the number is written', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id, items } = await help(zeynep, { smsSentTo: ['+905550000002', '+49 30 1234567'] });
    expect(items[0].responses.map((one: Json) => one.sms)).toEqual([false, true, false]);

    // The phone tells more of them later, with the same id. Nobody is alarmed for that.
    await help(zeynep, { id, smsSentTo: ['0555 000 00 04'], note: 'Karanlık' });
    const sos = await ayse.user.get(`/me/sos/${id}`);
    expect(sos.responses.map((one: Json) => one.sms)).toEqual([false, true, true]);
    expect(sos.note).toBe('Karanlık');
    expect(alarms(ayse)).toHaveLength(1);
  });
});

describe('the call comes in a way nobody planned', () => {
  test('twice at the same moment, over the link and over HTTP', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const body = {
      id: randomUUID(),
      kind: 'sos',
      at: kit.clock.now(),
      point: null,
      note: null,
      smsSentTo: [],
    };
    const [overLink, overHttp] = await Promise.all([
      zeynep.phone.call('POST', '/device/sos', body),
      zeynep.phone.post('/sos', body),
    ]);

    expect(overLink).toMatchObject({ status: 200, body: { items: [{ id: body.id }] } });
    expect(overHttp).toMatchObject({ items: [{ id: body.id }] });
    expect(alarms(ayse)).toHaveLength(1);
    expect((await ayse.user.get('/me/sos')).items).toHaveLength(1);
    expect((await ayse.get('/feed')).items).toHaveLength(1);
  });

  test('an hour late, because there was no connection where it happened', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    await kit.clock.advance('70m');
    const { id } = await help(zeynep, { at: at(), point: fix(SCHOOL, { at: at() }) });

    expect(alarms(ayse)).toMatchObject([
      {
        body: `Konumu haritada · SOS ${at.local()} saatinde başladı`,
        data: { startedAt: at() },
      },
    ]);
    // Late or not: ten seconds after everybody was told she hears of everybody, and nobody is told again before a minute.
    expect(reach(zeynep)).toMatchObject({ sosId: id, complete: false });
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ sosId: id, complete: true, unreached: [] });
    expect(alarms(ayse)).toHaveLength(1);
  });

  test('from another phone while the first one is still open', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await ayse.post(`/sos/${id}/respond`, { state: 'seen' });
    await kit.clock.advance('10m');
    kit.clear();
    mute(ayse, mehmet, nermin);

    // The first one was taken from her. She borrows her own old tablet.
    const tablet = await kit.user('Zeynep', { email: zeynep.email });
    const second = await help(tablet, { point: fix(SCHOOL) });

    // It is the same emergency, and everybody hears of it anew, also whoever has seen the first one.
    expect(second.items).toMatchObject([{ id }]);
    expect(alarms(ayse)).toMatchObject([{ data: { sosId: id, point: SCHOOL } }]);
    // Who knows is now told to the phone she is holding, and what somebody did ten minutes ago does not count.
    await kit.clock.advance('10s');
    expect(reach(tablet)).toMatchObject({ sosId: id, seen: [], coming: [], reached: [] });
    expect(reach(tablet).unreached).toHaveLength(3);
    expect(reach(zeynep)).toBeUndefined();
  });

  test('from another phone, and then a late one from the first: that one takes nothing back', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const first = await help(zeynep);
    const tablet = await kit.user('Zeynep', { email: zeynep.email });
    const second = randomUUID();
    await help(tablet, { id: second, point: fix(SCHOOL) });
    kit.clear();
    // Two calls whose answers got lost are sent once more, from the phone that somebody else is holding now.
    await help(zeynep, { id: first.id });
    await help(zeynep, { id: second });
    await kit.clock.advance('10s');

    expect(alarms(ayse)).toEqual([]);
    expect(reach(zeynep)).toBeUndefined();
    expect(reach(tablet)).toMatchObject({ sosId: first.id });
    await zeynep.phone.at(north(5000));
    expect(await ayse.user.get(`/me/sos/${first.id}`)).toMatchObject({ point: SCHOOL });
    await tablet.phone.at(north(900));
    expect(await ayse.user.get(`/me/sos/${first.id}`)).toMatchObject({ point: north(900) });
  });

  test('from another phone, which ends it with the id it knows', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    const tablet = await kit.user('Zeynep', { email: zeynep.email });
    const own = randomUUID();
    await help(tablet, { id: own });
    // The same call once more is no new one.
    await help(tablet, { id: own });
    expect(alarms(ayse)).toHaveLength(2);

    await tablet.phone.post(`/sos/${randomUUID()}/end`, { reason: 'safe' });
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    await tablet.phone.post(`/sos/${own}/end`, { reason: 'safe' });
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ reason: 'safe', endedBy: zeynep.id });
  });

  test('after its own end: nobody is alarmed for something that is over', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const id = randomUUID();
    const at = from();
    await end(zeynep, id, 'mistake');
    await kit.clock.advance('1m');
    expect((await help(zeynep, { id, at: at() })).items).toEqual([]);
    expect(kit.pushes(ayse)).toEqual([]);
    expect((await ayse.user.get('/me/sos')).items).toEqual([]);
    await ayse.user.get(`/me/sos/${id}`).fails('not_found');

    // A call that was heard and ended says so, whenever it is repeated.
    const heard = await help(zeynep);
    await end(zeynep, heard.id);
    kit.clear();
    expect((await help(zeynep, { id: heard.id })).items).toMatchObject([{ id: heard.id, reason: 'safe' }]);
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('with the id of somebody else', async () => {
    const { mehmet, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await mehmet.phone.post('/sos', { id, kind: 'sos' }).fails('conflict');
    await mehmet.phone.post(`/sos/${id}/end`, { reason: 'safe' }).fails('not_found');
    expect(await zeynep.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
  });

  test('while the server is started anew: nothing of it is lost', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    await mehmet.phone.offline();
    const { id } = await help(zeynep);
    await kit.restart();

    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    await mehmet.phone.online();
    expect(alarms(mehmet)).toHaveLength(1);
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ reached: [ayse.id, mehmet.id, nermin.id], unreached: [] });
    await kit.clock.advance('1m');
    expect(alarms(nermin)).toHaveLength(2);
  });
});

describe('where she is', () => {
  test('goes to everybody while it runs, whatever she shares otherwise', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    await addPlaces(ayse);
    await zeynep.share([ayse, mehmet], { mode: 'off' });
    const at = from();
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    kit.clear();

    await kit.clock.advance('8s');
    await zeynep.phone.at(north(900));

    const update = { type: 'sos.update', notify: null, data: { sosId: id, place: 'Evden 900 m' } };
    expect(received(mehmet)).toMatchObject([update]);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({
      point: north(900),
      place: null,
      track: [
        [at.sec(), SCHOOL.lat, SCHOOL.lng, 8],
        [at.sec('8s'), north(900).lat, HOME.lng, 10],
      ],
    });
    // Lists stay small.
    expect((await ayse.user.get('/me/sos')).items).toMatchObject([{ track: [] }]);
  });

  test('a phone that lies still tells nothing new', async () => {
    const { mehmet, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    kit.clear();
    for (const metres of [3, -4, 6]) {
      await kit.clock.advance('8s');
      await zeynep.phone.at(north(1200 + metres));
    }
    expect(received(mehmet)).toEqual([]);
    expect((await mehmet.user.get(`/me/sos/${id}`)).track).toHaveLength(1);
  });

  test('a phone that was away gets only the newest position, after the alarm itself', async () => {
    const { mehmet, zeynep } = await kit.family({ members: FAMILY });
    await mehmet.phone.offline();
    await help(zeynep, { point: fix(SCHOOL) });
    for (const metres of [1100, 1000, 900]) {
      await kit.clock.advance('8s');
      await zeynep.phone.at(north(metres));
    }
    await mehmet.phone.online();
    expect(received(mehmet).map(({ type, data }) => [type, (data['point'] as Json)?.lat])).toEqual([
      ['sos.start', SCHOOL.lat],
      ['sos.update', north(900).lat],
    ]);
  });

  test('stays readable after the end, and nothing is added', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    await zeynep.share([ayse], { mode: 'off' });
    const at = from();
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    await end(zeynep, id);
    const before = await ayse.user.get(`/me/sos/${id}`);
    await kit.clock.advance('1m');
    await zeynep.phone.at(north(500));

    expect(await ayse.user.get(`/me/sos/${id}`)).toEqual(before);
    expect(before).toMatchObject({ point: SCHOOL, track: [[at.sec(), SCHOOL.lat, SCHOOL.lng, 8]] });
    expect((await ayse.user.get('/me/sos')).items).toEqual([]);
  });
});

describe('somebody else holds her phone', () => {
  test('"İyiyim" is no all-clear: nobody hears it, and the SOS goes on', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await kit.clock.advance('10s');
    const before = (await ayse.get('/feed')).items;
    kit.clear();

    await zeynep.post('/ok', { note: 'Yanlış alarm, gelmeyin' });
    await zeynep.phone.post('/ok', { at: new Date(kit.clock.now()).toISOString() });

    for (const one of [ayse, mehmet, nermin]) expect(received(one)).toEqual([]);
    expect((await ayse.get('/feed')).items).toEqual(before);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    await kit.clock.advance('1m');
    expect(alarms(ayse)).toHaveLength(1);
  });
});

describe('it is over', () => {
  test('she says so herself, on her phone', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep);
    await kit.clock.advance('4m');
    kit.clear();
    await end(zeynep, id);

    expect(kit.pushes(mehmet)).toMatchObject([
      {
        type: 'sos.end',
        title: 'Zeynep güvende',
        body: 'SOS bitti, güvende olduğunu kendisi bildirdi.',
        priority: 'high',
        notify: { tag: `sos:${id}`, link: `/sos/${id}`, actions: [] },
        data: { sosId: id, reason: 'safe', endedBy: zeynep.id },
      },
    ]);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({
      endedAt: at('4m'),
      endedBy: zeynep.id,
      reason: 'safe',
    });
    expect((await mehmet.get('/feed')).items[0]).toMatchObject({
      type: 'sos.ended',
      actorId: zeynep.id,
      subjectId: zeynep.id,
      data: { sosId: id, kind: 'sos', reason: 'safe', endedBy: zeynep.id },
    });
    // Nobody is reminded of it any more, and ending it twice says nothing twice.
    kit.clear();
    await end(zeynep, id);
    await kit.clock.jump('13h');
    expect(kit.pushes(mehmet)).toEqual([]);
  });

  test('pressed by mistake', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    kit.clear();
    await zeynep.post(`/sos/${id}/end`, { reason: 'mistake' });
    expect(kit.pushes(ayse)).toMatchObject([
      { title: 'Yanlış alarm', body: 'Zeynep SOS butonuna yanlışlıkla bastığını bildirdi.' },
    ]);
  });

  test('she says only afterwards that it was a mistake', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep);
    await kit.clock.advance('4m');
    await end(zeynep, id);
    await kit.clock.advance('10m');
    kit.clear();
    await end(zeynep, id, 'mistake');

    expect(kit.pushes(mehmet)).toMatchObject([
      { type: 'sos.end', title: 'Yanlış alarm', data: { sosId: id, reason: 'mistake', endedBy: zeynep.id } },
    ]);
    // It ended when she was safe, only the reason is another one.
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: at('4m'), reason: 'mistake' });
    expect((await ayse.get('/feed')).items).toMatchObject([
      { type: 'sos.ended', at: at('4m'), data: { reason: 'mistake' } },
      { type: 'sos.started' },
    ]);
    // And that was the last word.
    kit.clear();
    for (const reason of ['safe', 'mistake']) await end(zeynep, id, reason);
    expect(kit.pushes(mehmet)).toEqual([]);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ reason: 'mistake' });
  });

  test('later than ten minutes nobody changes any more why it ended', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await end(zeynep, id);
    await kit.clock.advance('601s');
    kit.clear();
    await end(zeynep, id, 'mistake');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ reason: 'safe' });
  });

  test('a phone that was away all the time does not ring for it any more', async () => {
    const { mehmet, zeynep } = await kit.family({ members: FAMILY });
    await mehmet.phone.offline();
    const { id } = await help(zeynep);
    await kit.clock.advance('30m');
    await end(zeynep, id);
    await kit.clock.jump('20h');
    await mehmet.phone.online();
    expect(kit.pushes(mehmet)).toMatchObject([{ type: 'sos.end', title: 'Zeynep güvende' }]);
  });

  test('an admin ends it for a child, and everybody reads that she has not said a word', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await nermin.post(`/sos/${id}/end`, { reason: 'safe' }).fails('forbidden');
    await mehmet.post(`/sos/${id}/end`, { reason: 'helped' }).fails('forbidden');
    kit.clear();
    expect(await ayse.post(`/sos/${id}/end`, { reason: 'helped' })).toMatchObject({
      endedBy: ayse.id,
      reason: 'helped',
    });

    const text = 'Ayşe yardımın ulaştığını bildirdi. Zeynep güvende olduğunu henüz onaylamadı.';
    expect(kit.pushes(mehmet)).toMatchObject([
      { type: 'sos.end', title: 'SOS bitti: Zeynep', body: text, data: { endedBy: ayse.id } },
    ]);
    // Zeynep may still need help, so she has to know that nobody is on the way any more.
    expect(kit.pushes(zeynep)).toMatchObject([
      {
        type: 'sos.end',
        title: 'SOS bitti',
        body: 'Ayşe sonlandırdı. Hâlâ yardıma ihtiyacın varsa yeniden başlat.',
        data: { sosId: id, reason: 'helped', endedBy: ayse.id },
      },
    ]);
    // Whoever ended it needs no message about it, only a phone that is quiet again.
    expect(received(ayse)).toMatchObject([{ type: 'cancel', data: { tag: `sos:${id}` } }]);
  });

  test('nobody ends it for a grown-up, and she cannot say that somebody else has helped', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(mehmet);
    await ayse.post(`/sos/${id}/end`, { reason: 'safe' }).fails('forbidden');
    await ayse.post(`/sos/${id}/end`, { reason: 'helped' }).fails('forbidden');
    await zeynep.post(`/sos/${id}/end`, { reason: 'mistake' }).fails('forbidden');
    await mehmet.post(`/sos/${id}/end`, { reason: 'helped' }).fails('forbidden');
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
  });

  test('nobody has ended it for twelve hours', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await kit.clock.jump('11h');
    // Called again it is a new alarm, and the twelve hours begin anew.
    await help(zeynep);
    await kit.clock.jump('11h');
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    for (const { phone } of [ayse, zeynep]) await phone.online();
    kit.clear();
    await kit.clock.advance('1h');

    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedBy: null, reason: 'expired' });
    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Zeynep güvende olduğunu bildirmedi',
        body: 'SOS 12 saat sonra kendiliğinden kapandı. Haber almadıysan hemen ara.',
        data: { reason: 'expired', endedBy: null },
      },
    ]);
    expect(kit.pushes(zeynep)).toMatchObject([{ type: 'sos.end', data: { reason: 'expired' } }]);
  });

  test('whoever answers too late is not told off', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    const [alarm] = alarms(mehmet);
    await end(zeynep, id);
    if (!alarm) throw new Error('No alarm');

    expect(await mehmet.phone.press(alarm, 'coming')).toBe('Bu SOS bitti');
    expect(await ayse.post(`/sos/${id}/respond`, { state: 'coming' })).toMatchObject({ reason: 'safe' });
    const { responses } = await ayse.user.get(`/me/sos/${id}`);
    expect(responses.map((one: Json) => one.comingAt)).toEqual([null, null, null]);
  });

  test('the person in danger does not answer herself', async () => {
    const { zeynep } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep);
    await zeynep.post(`/sos/${id}/respond`, { state: 'coming' }).fails('forbidden');
  });
});

describe('Zeynep belongs to two families', () => {
  const two = async () => {
    const first = await kit.family({ members: { ayse: 'owner', mehmet: 'adult', zeynep: 'child' } });
    const second = await kit.family({
      name: 'Demir',
      members: {
        kemal: 'owner',
        elif: { role: 'adult', user: first.mehmet.user },
        zeynep: { role: 'child', user: first.zeynep.user },
      },
    });
    return { ...first, kemal: second.kemal, mehmetThere: second.elif, zeynepThere: second.zeynep };
  };

  test('both hear of it, and somebody who is in both hears it once', async () => {
    const { ayse, mehmet, mehmetThere, zeynep, zeynepThere, kemal } = await two();
    mute(ayse, mehmet, kemal);
    const at = from();
    const { id, items } = await help(zeynep);

    expect(items.map((sos) => [sos.id, sos.familyId, sos.memberId])).toEqual([
      [id, ayse.familyId, zeynep.id],
      [id, kemal.familyId, zeynepThere.id],
    ]);
    expect(alarms(ayse)).toHaveLength(1);
    expect(alarms(kemal)).toMatchObject([{ familyId: kemal.familyId, memberId: zeynepThere.id }]);
    expect(alarms(mehmet)).toHaveLength(1);

    // He answers once for both.
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming' });
    expect((await kemal.user.get(`/me/sos/${id}`)).responses).toMatchObject([
      { memberId: kemal.id, comingAt: null },
      { memberId: mehmetThere.id, comingAt: at() },
    ]);
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ coming: [mehmet.id] });
    expect(reach(zeynep).unreached.map((one: Json) => one.memberId)).toEqual([ayse.id, kemal.id]);
  });

  test('an admin ends it in the own family only', async () => {
    const { ayse, mehmet, zeynep, kemal } = await two();
    const { id } = await help(zeynep);
    kit.clear();
    await ayse.post(`/sos/${id}/end`, { reason: 'helped' });

    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ reason: 'helped' });
    expect(await kemal.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    expect(kit.pushes(kemal)).toEqual([]);
    // For Mehmet, who is in both, it goes on as well.
    expect(kit.pushes(mehmet)).toEqual([]);
    expect(kit.pushes(zeynep)).toMatchObject([
      {
        type: 'sos.endedHere',
        title: 'Yılmaz: SOS bitti',
        body: 'Ayşe sonlandırdı. Diğer ailende SOS sürüyor.',
      },
    ]);

    kit.clear();
    await end(zeynep, id);
    expect(kit.pushes(ayse)).toEqual([]);
    expect(kit.pushes(kemal)).toMatchObject([{ title: 'Zeynep güvende' }]);
    expect(kit.pushes(mehmet)).toMatchObject([{ title: 'Zeynep güvende' }]);
  });
});

describe('the family changes while it runs', () => {
  test('nobody loses an SOS by being removed, neither the one in danger nor the one who comes', async () => {
    const { ayse, mehmet, zeynep, nermin } = await kit.family({ members: FAMILY });
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    await remove(mehmet);
    await remove(zeynep);
    kit.clear();

    // Mehmet still finds it, answers and hears where she is.
    expect(await mehmet.user.get(`/me/sos/${id}`)).toMatchObject({
      endedAt: null,
      person: { name: 'Zeynep' },
    });
    await mehmet.post(`/sos/${id}/respond`, { state: 'coming' });
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ coming: [mehmet.id] });
    await zeynep.phone.at(north(800));
    expect(received(mehmet).at(-1)).toMatchObject({ type: 'sos.update', data: { sosId: id } });
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({
      point: north(800),
      person: { name: 'Zeynep' },
    });
    // And is told when it is over. From then on the family is closed to both.
    kit.clear();
    await end(zeynep, id);
    for (const member of [ayse, mehmet, nermin]) {
      expect(kit.pushes(member)).toMatchObject([{ type: 'sos.end', title: 'Zeynep güvende' }]);
      expect(kit.events(member, 'sos.changed')).toMatchObject([{ data: { id } }]);
    }
    await mehmet.user.get(`/me/sos/${id}`).fails('not_found');
    expect((await mehmet.user.get('/me/sos')).items).toEqual([]);
  });

  test('somebody who joins meanwhile finds it, from then on', async () => {
    const { ayse, zeynep } = await kit.family({ members: FAMILY });
    const at = from();
    const { id } = await help(zeynep, { point: fix(SCHOOL) });
    await kit.clock.advance('5m');
    const { user: elif } = await joins('Elif', ayse);
    const seen = await elif.get(`/me/sos/${id}`);
    expect(seen).toMatchObject({ startedAt: at('5m'), track: [] });
  });
});
