import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import type { Contact } from '../../core/silentChoices.ts';
import { members } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { openWith, say } from '../chat/testing.ts';
import { FAR, fix, HOME, north, SCHOOL, stories } from './testing.ts';

/**
 * The danger may be a member of the family, and may run it. These stories are told from the side of Kemal: whatever he
 * can look at, he must find nothing. See "Silent SOS" in `docs/api/features.md`.
 */
const kit = await createKit();
const { addPlaces, alarms, end, from, help, joins, listed, reach, received, remove } = stories(kit);

const choose = (who: TestMember, to: TestMember[] | 'family', contacts: 'all' | string[] = 'all') =>
  who.put(`/members/${who.id}/silent-sos`, {
    to: to === 'family' ? to : to.map((one) => one.id),
    contacts,
  });

/** Somebody from outside the family, who gets an SMS. */
const outside = (name: string, phone: string): Contact => ({
  id: crypto.randomUUID(),
  name,
  phone,
  relation: null,
});
const writeContacts = async (by: TestMember, whose: TestMember, contacts: Contact[]) =>
  kit.ctx.emergencies.setContacts(await whose.me(), contacts, await by.me());
/** Whom the phone of this person will write to during a silent SOS. */
const texted = async (who: TestMember) => (await who.phone.get('/config')).sos.silentSmsRecipients;

/** Kemal owns the family. Zeynep has chosen that only Ayşe hears of it when she asks for help in silence. */
async function family() {
  const all = await kit.family({
    members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult', can: 'child' },
  });
  await addPlaces(all.kemal);
  // Everybody is at home, except Ayşe.
  for (const member of [all.kemal, all.zeynep, all.can]) await member.phone.at(HOME);
  await all.ayse.phone.at(FAR);
  await choose(all.zeynep, [all.ayse]);
  kit.clear();
  return all;
}

const silently = (who: TestMember, more: Json = {}) =>
  help(who, { kind: 'silent', point: fix(HOME), ...more });

describe('Ayşe is meant to hear of it', () => {
  test('she reads first what not to do, and that nobody else may know', async () => {
    const { ayse, zeynep } = await family();
    const { id, items } = await silently(zeynep);

    expect(alarms(ayse)).toMatchObject([
      {
        title: 'Arama, mesaj atma',
        body: 'Zeynep sessiz SOS gönderdi. Bunu yalnızca bu bildirimi alanlar biliyor, acil yardım ekipleri dışında kimseye söyleme.',
        priority: 'critical',
        notify: { actions: [{ id: 'show', label: 'Konumu göster', kind: 'link', link: `/sos/${id}` }] },
        data: { kind: 'silent', name: 'Zeynep', phone: null, quiet: false, point: HOME, place: 'Ev' },
      },
    ]);
    // Nothing offers a number to call, and the list holds only those who know.
    const seen = await ayse.user.get(`/me/sos/${id}`);
    expect(seen).toMatchObject({ kind: 'silent', person: { phone: null }, point: HOME });
    expect(seen.responses.map((one: Json) => one.name)).toEqual(['Ayşe']);
    expect(items[0].responses.map((one: Json) => one.name)).toEqual(['Ayşe']);
    expect(JSON.stringify(ayse.phone.received)).not.toContain('+90 555 000 00 03');
  });

  test('she hears it hours later with the time it began', async () => {
    const { ayse, zeynep } = await family();
    const at = from();
    await kit.clock.advance('2h');
    await silently(zeynep, { at: at() });
    expect(alarms(ayse)).toMatchObject([
      {
        title: 'Arama, mesaj atma',
        body: `Zeynep sessiz SOS gönderdi, saat ${at.local()}. Bunu yalnızca bu bildirimi alanlar biliyor, acil yardım ekipleri dışında kimseye söyleme.`,
      },
    ]);
  });

  test('she sees where Zeynep is to the metre, even if Zeynep shares nothing with her', async () => {
    const { ayse, zeynep } = await family();
    await zeynep.share([ayse], { mode: 'off' });
    const { id } = await silently(zeynep);
    await kit.clock.advance('8s');
    await zeynep.phone.at(north(700));

    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ point: north(700), track: [{}, {}] });
    expect(received(ayse).at(-1)).toMatchObject({
      type: 'sos.update',
      data: { sosId: id, place: 'Evden 700 m' },
    });
  });

  test('the phone of Zeynep hears who knows, and nothing that shows or sounds', async () => {
    const { ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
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
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toEqual({ ...early, complete: true });
    await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    expect(reach(zeynep)).toMatchObject({ coming: [ayse.id] });

    expect(zeynep.phone.received.every((message) => message.notify === null)).toBe(true);
    const types = new Set(zeynep.phone.received.map((message) => message.type));
    expect(
      [...types].filter((type) => !['config.changed', 'live.start', 'sos.reach'].includes(type)),
    ).toEqual([]);
  });

  test('removing her from the family does not cut Zeynep off', async () => {
    const { ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
    await remove(ayse);
    kit.clear();

    await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ coming: [ayse.id] });
    await zeynep.phone.at(north(900));
    expect(received(ayse).at(-1)).toMatchObject({ type: 'sos.update', data: { sosId: id } });
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ point: north(900) });
    await end(zeynep, id);
    expect(kit.pushes(ayse, 'sos.end')).toHaveLength(1);
  });
});

describe('Kemal finds nothing, see also `silentSosTraces.test.ts`', () => {
  test('not even with the id in his hand, while it runs and afterwards', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    const { id } = await silently(zeynep);
    const tryAll = async () => {
      for (const member of [kemal, can]) {
        await member.user.get(`/me/sos/${id}`).fails('not_found');
        await member.post(`/sos/${id}/respond`, { state: 'seen' }).fails('not_found');
        await member.post(`/sos/${id}/end`, { reason: 'helped' }).fails('not_found');
        await member.phone.post(`/sos/${id}/end`, { reason: 'safe' }).fails('not_found');
        expect((await member.user.get('/me/sos')).items).toEqual([]);
      }
    };
    await tryAll();
    await end(zeynep, id);
    await tryAll();
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ id, reason: 'safe' });
    expect((await kemal.get('/feed')).items).toEqual([]);
    expect(kemal.phone.received).toEqual([]);
    expect(kit.events(kemal, 'sos.changed')).toEqual([]);
    expect(kit.mails(kemal.email)).toEqual([]);
  });

  test('an unknown id and the hidden one are refused in the same words', async () => {
    const { kemal, zeynep } = await family();
    const { id } = await silently(zeynep);
    const hidden = await kemal.user.get(`/me/sos/${id}`).fails('not_found');
    const unknown = await kemal.user.get(`/me/sos/${crypto.randomUUID()}`).fails('not_found');
    expect(hidden).toEqual(unknown);
  });

  test('nor in the other family they share, because the choice counts for the person', async () => {
    const { kemal, ayse, zeynep } = await family();
    const there = await kit.family({
      name: 'Demir',
      members: {
        nermin: 'owner',
        kemal: { role: 'adult', user: kemal.user },
        zeynep: { role: 'adult', user: zeynep.user },
      },
    });
    const { id, items } = await silently(zeynep);
    // There she has left out nobody. Nermin gets it, and Kemal does not.
    expect(items.flatMap((sos) => sos.responses.map((one: Json) => one.name))).toEqual(['Ayşe', 'Nermin']);
    expect(alarms(ayse)).toHaveLength(1);
    expect(alarms(there.nermin)).toHaveLength(1);
    expect((await there.nermin.user.get(`/me/sos/${id}`)).responses).toMatchObject([{ name: 'Nermin' }]);
    for (const member of [kemal, there.kemal]) {
      expect(member.phone.received).toEqual([]);
      await member.user.get(`/me/sos/${id}`).fails('not_found');
    }
  });

  test('nor afterwards where she had gone, however little her phone says at first', async () => {
    const { kemal, zeynep } = await family();
    const seen = async () => {
      const { items } = await kemal.get('/locations');
      return items.find((one: Json) => one.memberId === zeynep.id);
    };
    const before = await seen();
    expect(before.point).toMatchObject(HOME);

    // Indoors it has no new position, and its signs of life only mean that it still lies where it lay.
    const first = await silently(zeynep);
    await kit.clock.advance('5m');
    await zeynep.phone.at(north(100));
    await end(zeynep, first.id);
    await kit.clock.advance('11m');
    await zeynep.phone.beat();
    expect(await seen()).toEqual(before);

    // The other time it tells only later where it was, after a sign of life.
    await zeynep.phone.at(HOME);
    const second = await silently(zeynep);
    const later = await seen();
    const at = from();
    await zeynep.phone.offline();
    await kit.clock.advance('12m');
    await zeynep.phone.online();
    await end(zeynep, second.id);
    await zeynep.phone.beat();
    await zeynep.phone.at(north(100), { at: new Date(at('3m')) });
    expect(await seen()).toEqual(later);
  });

  test('those who know read of nobody else, only that not everybody knows', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    await choose(zeynep, [ayse, can]);
    const { id } = await silently(zeynep);
    for (const member of [ayse, can]) {
      const { responses } = await member.user.get(`/me/sos/${id}`);
      expect(responses.map((one: Json) => one.memberId)).toEqual([ayse.id, can.id]);
      expect(alarms(member)[0]?.body).toContain('yalnızca bu bildirimi alanlar');
    }
    expect(JSON.stringify(await kemal.get('/'))).not.toContain('"sos"');
  });
});

describe('what she does with her own hand meanwhile', () => {
  /** When Kemal believes that her phone was there last, at the two places that say it. */
  const lastSeen = async (kemal: TestMember, zeynep: TestMember): Promise<string> => {
    const { presence } = (await kemal.get('/')).members.find((one: Json) => one.id === zeynep.id);
    const { link } = await kemal.get(`/members/${zeynep.id}/protection`);
    expect(link.lastSeenAt).toBe(presence.lastSeenAt);
    return presence.lastSeenAt;
  };

  test('her phone was there for that moment, and not for what he cannot see', async () => {
    const { kemal, ayse, zeynep } = await family();
    const at = from();
    const alone = await openWith(kemal, zeynep);
    const apart = await openWith(ayse, zeynep);
    await silently(zeynep);
    const before = await lastSeen(kemal, zeynep);

    await kit.clock.advance('10m');
    await say(zeynep, apart, 'Kemal burada, polisi ara');
    await zeynep.phone.beat();
    expect(await lastSeen(kemal, zeynep)).toBe(before);

    await kit.clock.advance('1m');
    await say(zeynep, alone, 'Geç kalacağım');
    expect(await lastSeen(kemal, zeynep)).toBe(at('11m'));
    // And not a moment longer: only the message was there.
    await kit.clock.advance('10m');
    await zeynep.phone.at(north(500));
    await zeynep.phone.beat();
    expect(await lastSeen(kemal, zeynep)).toBe(at('11m'));
  });

  test('what waited for the internet counts from when she did it, never from later than now', async () => {
    const { kemal, zeynep } = await family();
    const at = from();
    await silently(zeynep);
    await kit.clock.advance('20m');
    await zeynep.phone.post('/ok', { at: at('12m') });
    expect(await lastSeen(kemal, zeynep)).toBe(at('12m'));
    // An older one takes nothing back, and a clock that is fast promises nothing.
    await zeynep.phone.post('/ok', { at: at('5m') });
    expect(await lastSeen(kemal, zeynep)).toBe(at('12m'));
    await zeynep.phone.post('/ok', { at: at('50m') });
    expect(await lastSeen(kemal, zeynep)).toBe(at('20m'));
  });

  test('a phone he believes to be lost is back for that moment, and is lost again as late as any other', async () => {
    const { kemal, zeynep } = await family();
    await zeynep.phone.beat();
    const alone = await openWith(kemal, zeynep);
    await silently(zeynep);
    const state = async () =>
      (await kemal.get('/')).members.find((one: Json) => one.id === zeynep.id).presence.state;
    await kit.clock.advance('46m');
    expect(await state()).toBe('unreachable');
    await say(zeynep, alone, 'Geç kalacağım');
    expect(await state()).toBe('ok');
    await kit.clock.advance('44m');
    expect(await state()).toBe('ok');
    await kit.clock.advance('2m');
    expect(await state()).toBe('unreachable');
  });
});

describe('the choice is hers alone', () => {
  test('everybody else gets the same refusal, whether there is a choice or not', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    const answers = [];
    for (const member of [kemal, ayse]) {
      for (const person of [zeynep, can]) {
        const path = `/members/${person.id}/silent-sos`;
        answers.push(await member.get(path).fails('forbidden'));
        answers.push(await member.put(path, { to: 'family', contacts: 'all' }).fails('forbidden'));
      }
    }
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    expect(await zeynep.get(`/members/${zeynep.id}/silent-sos`)).toMatchObject({ to: [ayse.id], gone: [] });
    // Nobody hears that she has changed something either.
    kit.clear();
    await choose(zeynep, 'family');
    for (const member of [kemal, ayse, can]) {
      expect(member.phone.received).toEqual([]);
      expect(kit.events(member)).toEqual([]);
    }
  });

  test('without a choice the whole family gets it', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    expect(await can.get(`/members/${can.id}/silent-sos`)).toEqual({
      to: 'family',
      contacts: 'all',
      sameNumber: [],
      gone: [],
    });
    await choose(zeynep, 'family');
    const { id } = await silently(zeynep);
    for (const member of [kemal, ayse, can])
      expect(await member.user.get(`/me/sos/${id}`)).toMatchObject({ id });
  });

  test('nobody in the family has to be left when a contact outside gets the SMS', async () => {
    const { kemal, zeynep } = await family();
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [], contacts: [] }).fails('invalid_request');
    const selin = outside('Selin', '+90 555 000 00 07');
    await writeContacts(zeynep, zeynep, [selin]);
    await choose(zeynep, [], [selin.id]);
    const { items } = await silently(zeynep);
    // An empty list tells her phone to send the SMS at once.
    expect(items).toMatchObject([{ responses: [] }]);
    expect(kemal.phone.received).toEqual([]);
  });

  test('the file with all data tells everybody the same sentence', async () => {
    const { zeynep, can } = await family();
    const { id } = await silently(zeynep);
    await end(zeynep, id);
    const [hers, his] = [
      await kit.ctx.privacy.export(zeynep.userId),
      await kit.ctx.privacy.export(can.userId),
    ];
    expect(hers.sos).toEqual(his.sos);
    expect(hers.sos).toMatchObject({ items: [], silentSos: expect.stringContaining('Sessiz SOS') });
    expect(JSON.stringify(hers)).not.toContain(id);
  });
});

describe('her own phone may be in somebody else’s hands', () => {
  test('nothing in her app mentions it, also not to somebody who knows its id', async () => {
    const { ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
    await kit.clock.advance('1m');

    expect((await zeynep.user.get('/me/sos')).items).toEqual([]);
    await zeynep.user.get(`/me/sos/${id}`).fails('not_found');
    expect((await zeynep.get('/feed')).items).toEqual([]);
    expect(await listed(zeynep)).toEqual([]);
    expect(kit.events(zeynep, 'sos.changed')).toEqual([]);
    const { members } = await zeynep.get('/');
    expect(members.find((one: Json) => one.id === zeynep.id).presence.state).toBe('ok');
    expect((await zeynep.phone.get('/config')).summary.sos).toEqual([]);
    // The page from which she ends it lives from what the phone itself knows.
    expect(reach(zeynep)).toMatchObject({ sosId: id, reached: [ayse.id] });
    await end(zeynep, id);
    await zeynep.user.get(`/me/sos/${id}`).fails('not_found');
  });

  test('ending it is quiet on her phone, and says to the others how to go on', async () => {
    const { ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
    kit.clear();
    await end(zeynep, id);
    const [last] = zeynep.phone.received.filter(({ type }) => type === 'sos.end');
    expect(last).toMatchObject({ notify: null, data: { sosId: id, reason: 'safe' } });
    expect(kit.pushes(zeynep)).toEqual([]);
    expect(kit.pushes(ayse)).toMatchObject([
      {
        title: 'Zeynep güvende',
        body: 'Sessiz SOS bitti, güvende olduğunu kendisi bildirdi. Başka kimseye söyleme.',
      },
    ]);
  });

  test('nobody else ends it, not even an admin for a child', async () => {
    const { ayse, can } = await family();
    const { id } = await silently(can);
    await ayse.post(`/sos/${id}/end`, { reason: 'helped' }).fails('forbidden');
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
  });

  test('after twelve hours without a word those who know are told what may be true', async () => {
    const { kemal, ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
    await kit.clock.jump('11h');
    for (const { phone } of [kemal, ayse, zeynep]) await phone.online();
    kit.clear();
    await kit.clock.advance('1h');
    expect(kit.pushes(ayse, 'sos.end')).toMatchObject([
      {
        title: 'Zeynep güvende olduğunu bildirmedi',
        body: 'Sessiz SOS 12 saat sonra kendiliğinden kapandı. Tehlike sürüyor olabilir: arama, mesaj atma. Haber alamıyorsan acil yardım numarasını ara.',
        data: { sosId: id, reason: 'expired', endedBy: null },
      },
    ]);
    // Not a word on her own screen: Kemal may be the one who holds the phone.
    expect(kit.pushes(zeynep)).toEqual([]);
    expect(kit.pushes(kemal).filter(({ type }) => type.startsWith('sos'))).toEqual([]);
  });
});

describe('Kemal takes her phone and writes "İyiyim"', () => {
  test('he hears it like on any other day, Ayşe is not told that all is well', async () => {
    const { ayse, kemal, zeynep } = await family();
    const { id } = await silently(zeynep);
    await kit.clock.advance('10s');
    kit.clear();

    await zeynep.post('/ok', { note: 'Evdeyim' });

    expect(kit.pushes(kemal)).toMatchObject([{ title: 'Zeynep iyi', body: '“Evdeyim”' }]);
    expect(received(ayse)).toEqual([]);
    const feed = JSON.stringify((await ayse.get('/feed')).items);
    expect(feed).not.toContain('Evdeyim');
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ endedAt: null });
    // She is told again, because she has not reacted yet.
    await kit.clock.advance('1m');
    expect(alarms(ayse)).toHaveLength(1);
  });
});

describe('somebody who is meant to know stands next to the danger', () => {
  test('their phone shows it without a sound and does not count until they answer', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    await choose(zeynep, [ayse, can]);
    const { id } = await silently(zeynep);

    expect(alarms(ayse)).toMatchObject([{ notify: { sound: 'urgent' }, data: { quiet: false } }]);
    expect(alarms(can)).toMatchObject([{ notify: { sound: 'none' }, data: { quiet: true } }]);
    // Even if it rang all the same, that would be no sign that he can do anything.
    await can.phone.confirm(alarms(can)[0]!, 'ringing');
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ reached: [ayse.id] });
    expect(reach(zeynep).unreached.map((one: Json) => one.memberId)).toEqual([can.id]);
    await can.post(`/sos/${id}/respond`, { state: 'seen' });
    expect(reach(zeynep)).toMatchObject({ seen: [can.id] });
    expect(kemal.phone.received).toEqual([]);

    // The end makes no sound there either.
    await end(zeynep, id);
    expect(kit.pushes(can, 'sos.end')).toMatchObject([{ notify: { sound: 'none' } }]);
    expect(kit.pushes(ayse, 'sos.end')).toMatchObject([{ notify: { sound: 'default' } }]);
  });

  test('before he unlocks it, it says neither who nor what, at the beginning and at the end', async () => {
    const all = {
      zeynep: 'owner',
      ayse: 'adult',
      can: 'child',
      john: { role: 'adult', lang: 'en' },
    } as const;
    const { zeynep, ayse, can, john } = await kit.family({ members: all });
    for (const member of [zeynep, can, john]) await member.phone.at(HOME);
    await ayse.phone.at(FAR);
    await end(zeynep, (await silently(zeynep)).id);
    for (const type of ['sos.start', 'sos.end']) {
      const words = [can, john].flatMap((one) => kit.pushes(one, type).map(({ data }) => data));
      expect(words).toMatchObject([
        { quiet: true, neutral: { title: 'Fambrella', body: 'Sana bir mesaj var' } },
        { quiet: true, neutral: { title: 'Fambrella', body: 'You have a message' } },
      ]);
      expect(kit.pushes(ayse, type)[0]?.data).not.toHaveProperty('neutral');
    }
  });

  test('her phone hears whose are quiet, so that it sends them no SMS that rings and says her name', async () => {
    const { zeynep, ayse, can } = await family();
    await choose(zeynep, [ayse, can]);
    await silently(zeynep);
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ complete: true, quiet: [can.id] });
    // He has gone away. From now on a sound helps.
    await can.phone.at(SCHOOL);
    await kit.clock.advance('1m');
    expect(reach(zeynep)).toMatchObject({ quiet: [] });
  });

  describe('and nobody else has heard of it', () => {
    /** With what sound the words came, minutes after the start. */
    const sounds = (who: TestMember) =>
      alarms(who).map(({ data }) => (data['neutral'] as Json | undefined)?.sound);

    test('his phone sounds after 3 and 10 minutes as with any message, and never again', async () => {
      const { zeynep, can } = await family();
      await choose(zeynep, [can]);
      await silently(zeynep);
      await kit.clock.advance('2m');
      expect(sounds(can)).toEqual(['none', 'none']);
      await kit.clock.advance('1m');
      expect(sounds(can)).toEqual(['none', 'none', 'default']);
      await kit.clock.advance('20m');
      expect(sounds(can)).toEqual(['none', 'none', 'default', 'default']);
      // It is still the quiet one: no card, no siren, no name.
      for (const { data, notify } of alarms(can)) {
        expect(data).toMatchObject({ quiet: true, neutral: { body: 'Sana bir mesaj var' } });
        expect(notify).toMatchObject({ sound: 'none' });
      }
      // And it does not fill the list in the app.
      expect(await listed(can)).toHaveLength(1);
    });

    test('it stays silent as soon as he has looked', async () => {
      const { zeynep, can } = await family();
      await choose(zeynep, [can]);
      const { id } = await silently(zeynep);
      await kit.clock.advance('2m');
      await can.post(`/sos/${id}/respond`, { state: 'seen' });
      await kit.clock.advance('20m');
      expect(sounds(can)).toEqual(['none', 'none']);
    });

    test('it stays silent when the phone of somebody else rang, also later', async () => {
      const { zeynep, ayse, can } = await family();
      await choose(zeynep, [ayse, can]);
      ayse.phone.canRing = false;
      await silently(zeynep);
      await kit.clock.advance('4m');
      expect(sounds(can)).toEqual(['none', 'none', 'default']);
      await ayse.phone.confirm(alarms(ayse)[0]!, 'ringing');
      await kit.clock.advance('20m');
      expect(sounds(can)).toHaveLength(3);
      expect(alarms(ayse)).toHaveLength(3);
    });

    test('whoever has gone away by then is alarmed as everybody else', async () => {
      const { zeynep, can } = await family();
      await choose(zeynep, [can]);
      await silently(zeynep);
      await kit.clock.advance('5m');
      await can.phone.at(SCHOOL);
      await kit.clock.advance('5m');
      expect(alarms(can).at(-1)).toMatchObject({ notify: { sound: 'urgent' }, data: { quiet: false } });
    });

    test('a loud one knows only the two rounds it always had', async () => {
      const { zeynep, can } = await family();
      await help(zeynep, { point: fix(HOME) });
      await kit.clock.advance('20m');
      expect(alarms(can)).toHaveLength(3);
    });
  });

  test('who is close by is judged anew at every alarm', async () => {
    const { ayse, zeynep, can } = await family();
    await choose(zeynep, [ayse, can]);
    await silently(zeynep);
    await kit.clock.advance('10s');
    await can.phone.at(SCHOOL);
    await kit.clock.advance('1m');
    expect(alarms(can).map((push) => push.data['quiet'])).toEqual([true, false]);
  });

  test('whose position nobody knows counts as far away: better a sound than no help', async () => {
    const { zeynep, ayse } = await family();
    const elif = await joins('Elif', zeynep, 'off');
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id, elif.id], contacts: 'all' });
    await silently(zeynep);
    expect(alarms(elif.user)).toMatchObject([{ data: { quiet: false } }]);
  });
});

describe('a silent SOS is made loud', () => {
  test('everybody is alarmed, and for Kemal it begins at that moment', async () => {
    const { kemal, ayse, zeynep, can } = await family();
    const said = 'Kemal kapıyı kilitledi';
    const at = from();
    const { id } = await silently(zeynep, { note: said, smsSentTo: ['+90 555 000 00 04'] });
    await kit.clock.advance('10s');
    await zeynep.phone.at(north(400));
    await ayse.post(`/sos/${id}/respond`, { state: 'coming' });
    await kit.clock.advance('4m');
    kit.clear();

    const loudAt = kit.clock.now().toISOString();
    for (const { phone } of [kemal, ayse, can]) phone.canRing = false;
    // The phone repeats what it has said before.
    await help(zeynep, { id, kind: 'sos', point: fix(north(600)), note: said });

    for (const member of [kemal, ayse, can]) {
      expect(alarms(member)).toMatchObject([
        { title: 'Zeynep yardım istiyor', body: 'Evden 600 m', data: { kind: 'sos', startedAt: loudAt } },
      ]);
    }
    const his = await kemal.user.get(`/me/sos/${id}`);
    expect(his).toMatchObject({
      kind: 'sos',
      startedAt: loudAt,
      note: null,
      // Ayşe did say it before, but he reads it as if she had done so just now.
      responses: [
        { memberId: kemal.id },
        { memberId: ayse.id, comingAt: loudAt, seenAt: loudAt },
        { memberId: can.id, sms: false },
      ],
    });
    expect(his.track).toEqual([[Date.parse(loudAt) / 1000, north(600).lat, HOME.lng, 8]]);
    expect(JSON.stringify(his)).not.toContain('kilitledi');
    const { items: feed } = await kemal.get('/feed');
    expect(feed.toSorted((a: Json, b: Json) => a.type.localeCompare(b.type))).toMatchObject([
      // The first position he learns lies 600 m from home, and until then she was there for him.
      { type: 'place.left', at: loudAt, data: { name: 'Ev' } },
      { type: 'sos.started', at: loudAt, data: { sosId: id, kind: 'sos' } },
    ]);

    // Ayşe knows it from the start.
    const hers = await ayse.user.get(`/me/sos/${id}`);
    expect(hers).toMatchObject({ startedAt: at(), note: said });
    expect(hers.track.length).toBeGreaterThan(1);
    expect(hers.responses[2]).toMatchObject({ memberId: can.id, sms: true });
    // Now it is no secret on her own phone any more either.
    expect((await zeynep.user.get('/me/sos')).items).toMatchObject([{ id, kind: 'sos', startedAt: loudAt }]);

    // Who has heard the loud one is counted anew: only this alarm keeps the phone from sending an SMS.
    await kit.clock.advance('10s');
    expect(reach(zeynep)).toMatchObject({ coming: [], seen: [], reached: [] });
    expect(reach(zeynep).unreached).toHaveLength(3);
  });

  test('from another phone it is the same emergency', async () => {
    const { kemal, zeynep } = await family();
    const { id } = await silently(zeynep);
    const tablet = await kit.user('Zeynep', { email: zeynep.email });
    const second = await help(tablet, { kind: 'sos' });
    expect(second.items).toMatchObject([{ id, kind: 'sos' }]);
    expect(alarms(kemal)).toHaveLength(1);
  });

  test('a loud one never becomes silent again', async () => {
    const { kemal, zeynep } = await family();
    const { id } = await help(zeynep);
    kit.clear();
    await silently(zeynep, { id });
    const other = await silently(zeynep);
    expect(other.items).toMatchObject([{ id, kind: 'sos' }]);
    expect(await kemal.user.get(`/me/sos/${id}`)).toMatchObject({ kind: 'sos', endedAt: null });
  });

  test('a crash meanwhile changes nothing: only she decides who hears of it', async () => {
    const { kemal, ayse, zeynep } = await family();
    const { id } = await silently(zeynep);
    kit.clear();
    const crash = await help(zeynep, { kind: 'crash', point: fix(SCHOOL) });
    expect(crash.items).toMatchObject([{ id, kind: 'silent', point: HOME }]);
    expect((await help(zeynep, { id: crash.id, kind: 'crash' })).items).toMatchObject([{ kind: 'silent' }]);
    await kit.clock.advance('30s');
    expect(alarms(ayse)).toEqual([]);
    expect(kemal.phone.received).toEqual([]);
  });
});

describe('the choice survives what others do', () => {
  test('a chosen person who was thrown out is named to her, and still gets the SMS', async () => {
    const { ayse, zeynep } = await family();
    await remove(ayse);
    expect(await zeynep.get(`/members/${zeynep.id}/silent-sos`)).toEqual({
      to: [],
      contacts: [],
      sameNumber: [],
      gone: [{ name: 'Ayşe' }],
    });
    expect(await texted(zeynep)).toEqual([{ name: 'Ayşe', phone: '+90 555 000 00 02' }]);
  });

  test('Kemal enters the number of the aunt as his own and deletes her, and she gets the SMS', async () => {
    const { kemal, ayse, can } = await family();
    const nermin = outside('Nermin', '+90 555 000 00 07');
    await writeContacts(can, can, [nermin]);
    await choose(can, [ayse]);
    const before = await texted(can);
    expect(before.map((one: Json) => one.name)).toEqual(['Ayşe', 'Nermin']);

    await kit.ctx.db.update(members).set({ phone: nermin.phone }).where(eq(members.id, kemal.id));
    await kit.ctx.emergencies.ownNumberChanged(kemal.userId, { phone: nermin.phone });
    // For a child an admin may do that.
    await writeContacts(kemal, can, []);
    expect(await texted(can)).toEqual(before);
    // Can reads it on the one page that only he can open.
    expect(await can.get(`/members/${can.id}/silent-sos`)).toEqual({
      to: [ayse.id],
      contacts: [],
      sameNumber: [],
      gone: [{ name: 'Nermin' }],
    });
  });

  test('a contact with the number of Kemal is off until she wants just that one', async () => {
    const { ayse, zeynep } = await family();
    const work = outside('İş', '0555 000 0001');
    const selin = outside('Selin', '+90 555 000 00 07');
    await writeContacts(zeynep, zeynep, [work, selin]);
    const off = { to: [ayse.id], contacts: [selin.id], sameNumber: [work.id], gone: [] };
    expect(await choose(zeynep, [ayse])).toEqual(off);
    // Not by accident either, for example when a lost answer makes the app say it again.
    const both = [work.id, selin.id];
    expect(await choose(zeynep, [ayse], both)).toEqual(off);
    expect((await texted(zeynep)).map((one: Json) => one.name)).toEqual(['Ayşe', 'Selin']);

    const wanted = { to: [ayse.id], contacts: both, sameNumber: [work.id] };
    expect(await zeynep.put(`/members/${zeynep.id}/silent-sos`, wanted)).toEqual({ ...wanted, gone: [] });
    expect((await texted(zeynep)).map((one: Json) => one.name)).toEqual(['Ayşe', 'İş', 'Selin']);
  });

  test('somebody who joins later is not among them', async () => {
    const { kemal, zeynep } = await family();
    // Kemal comes back with a second address.
    const { user: neighbour } = await joins('Komşu', kemal);
    kit.clear();
    await silently(zeynep);
    expect(neighbour.phone.received).toEqual([]);
  });

  test('old ones are forgotten with everything about them, but never one that is still open', async () => {
    const { ayse, zeynep, can } = await family();
    const { id } = await silently(zeynep);
    await end(zeynep, id);
    await kit.clock.jump('91d');
    await help(can);
    expect(await ayse.user.get(`/me/sos/${id}`)).toMatchObject({ reason: 'safe' });
    await kit.ctx.cleanup.start();
    await kit.settle();
    await ayse.user.get(`/me/sos/${id}`).fails('not_found');
    expect((await ayse.user.get('/me/sos')).items).toMatchObject([{ memberId: can.id }]);
  });
});
