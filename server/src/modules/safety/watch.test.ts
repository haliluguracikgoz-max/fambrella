import { describe, expect, test, vi } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { HOME, northOfHome, stories } from '../checkins/testing.ts';

// Whole days pass in these stories.
vi.setConfig({ testTimeout: 60_000 });
const kit = await createKit();
const { ask, at, family, home, last, meant, newDay, open, pass, reads, safe, set, sos, tablet } =
  stories(kit);

/** Ayşe has switched it on for Nermin, with the times everybody has at first. It is noon in Istanbul. */
async function watched() {
  const people = await home();
  await set(people.ayse, people.nermin, { inactivity: { enabled: true } });
  kit.clear();
  return people;
}
/** Nermin uses her phone, and it says so. */
const uses = (who: TestMember) =>
  who.phone.post('/activity', { at: kit.clock.now().toISOString(), kind: 'unlock' });
const questions = (who: TestMember) => reads(who, 'checkin.ask');
const everything = (...people: TestMember[]) => people.flatMap((one) => reads(one));

describe('nobody has seen anything of the person', () => {
  test('after four hours the person is asked, and only later the others hear of it', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await watched();
    await uses(nermin);
    await pass(at('12:59'));
    expect(kit.pushes(nermin)).toEqual([]);

    await kit.clock.advance('1m');

    expect(kit.pushes(nermin)).toMatchObject([
      {
        type: 'checkin.ask',
        title: 'İyi misin?',
        body: 'Saat 12:00 sonrasında hiç hareket görmedik',
        notify: { face: null },
      },
    ]);
    expect(await open(nermin)).toMatchObject([
      { kind: 'inactivity', fromIds: [], quietSince: at('09:00'), loud: true, firstIds: [kemal.id] },
    ]);
    // It is a matter between her and her phone as long as she can still answer.
    expect(everything(ayse, mehmet, kemal, can)).toEqual([]);
    expect(await open(ayse)).toEqual([]);

    await kit.clock.advance('10m');
    expect(questions(nermin)).toHaveLength(2);
    expect(last(nermin)).toMatchObject({ priority: 'critical', data: { level: 2 } });
    expect(reads(kemal)).toEqual([
      'Nermin yanıt vermiyor | Saat 12:00 sonrasında hiç hareket görmedik, “İyi misin?” sorusuna da yanıt yok.',
    ]);
    expect(everything(ayse, mehmet, can)).toEqual([]);
    await kit.clock.advance('10m');
    for (const other of [ayse, mehmet, can]) {
      expect(reads(other)).toEqual([
        'Nermin hâlâ yanıt vermiyor | “İyi misin?” sorusuna yanıt yok. Soruldu: 16:00.',
      ]);
    }
  });

  test('every sign of life starts the time anew: a nap after lunch alarms nobody', async () => {
    const { nermin, kemal } = await watched();
    for (const time of ['09:10', '12:50', '16:00', '18:30']) {
      await kit.clock.to(at(time));
      await uses(nermin);
    }
    await pass(at('19:30'));
    expect(everything(nermin, kemal)).toEqual([]);
  });

  test('using the phone is an answer, and whoever was alarmed hears it', async () => {
    const { ayse, nermin, kemal } = await watched();
    await pass(at('13:02'));
    expect(questions(nermin)).toHaveLength(1);
    await uses(nermin);
    expect(await open(nermin)).toEqual([]);
    await pass(at('17:01'));
    expect(everything(ayse, kemal)).toEqual([]);

    // Four hours later the same again, and this time she is slower.
    await kit.clock.to(at('17:14'));
    expect(questions(nermin)).toHaveLength(3);
    expect(kit.pushes(kemal)).toHaveLength(1);
    kit.clear();
    await nermin.phone.beat({ lastActivityAt: at('17:13') });
    expect(reads(kemal)).toEqual(['Nermin telefonunu kullandı | Soru kendiliğinden kapandı.']);
  });

  test('the tablet at home may be in other hands, so only the main device counts', async () => {
    const { nermin } = await watched();
    const other = await tablet(nermin);
    await kit.clock.to(at('12:00'));
    await other.phone.post('/activity', { at: at('12:00'), kind: 'app' });
    await kit.clock.to(at('13:00'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('nothing that the phone does by itself is an answer', async () => {
    const { nermin, kemal, ayse } = await watched();
    await kit.clock.to(at('13:00'));
    const phone = nermin.phone;
    // It shows the question, falls silent after ringing, is driven to the hospital, gets another network and says all
    // the while that it is there.
    await phone.confirm(last(nermin), 'ringing');
    await phone.beat();
    await phone.at(HOME);
    await phone.at(northOfHome(900), { speed: 14 });
    await phone.offline();
    await phone.online();
    await phone.get('/config');
    await phone.say({ type: 'network', network: 'cellular', keepaliveSec: 480 });
    await phone.beat({ battery: { pct: 78, charging: true } });
    expect(await open(nermin)).toMatchObject([{ state: 'open', step: 1 }]);
    await kit.clock.to(at('13:20'));
    expect(reads(kemal)).toHaveLength(2);
    expect(reads(ayse)).toHaveLength(1);
  });

  test('nor is a time that is still to come, from a phone whose clock was wrong', async () => {
    const { nermin, kemal } = await watched();
    const tomorrow = at('10:00', 1);
    await nermin.phone.beat({ lastActivityAt: tomorrow });
    await pass(at('13:00'));
    expect(questions(nermin)).toHaveLength(1);
    await nermin.phone.beat({ lastActivityAt: tomorrow });
    expect(await open(nermin)).toHaveLength(1);
    await kit.clock.to(at('13:10'));
    expect(kit.pushes(kemal, 'checkin.unanswered')).toHaveLength(1);
  });

  test('somebody asks already: there is no second question', async () => {
    const { ayse, nermin } = await watched();
    await pass(at('12:55'));
    await ask(ayse, nermin);
    await kit.clock.to(at('13:04'));
    expect(questions(nermin)).toEqual([
      'Nasılsın? | Ayşe soruyor',
      'İyi misin? | Ayşe yanıtını bekliyor. Soruldu: 15:55.',
    ]);
    expect(await open(nermin)).toMatchObject([{ kind: 'ask' }]);
  });
});

describe('the hours of the day', () => {
  test('nobody is asked at night, and a quiet evening does not count in the morning', async () => {
    const { nermin, kemal } = await watched();
    await pass(at('18:30'));
    await uses(nermin);
    kit.clear();

    // Ten in the evening, the night, nine in the morning, and one in the afternoon.
    await pass(at('09:59', 1));
    expect(everything(nermin, kemal)).toEqual([]);
    await kit.clock.to(at('10:00', 1));
    expect(questions(nermin)).toEqual(['İyi misin? | Bugün hiç hareket görmedik']);
  });

  test('unless somebody really asks', async () => {
    const { ayse, nermin, kemal } = await watched();
    await pass(at('18:30'));
    await uses(nermin);
    await pass(at('21:00'));
    kit.clear();
    await ask(ayse, nermin);
    await kit.clock.advance('10m');
    expect(questions(nermin)).toHaveLength(2);
    expect(kit.pushes(kemal)).toHaveLength(1);
  });

  test('are those of the place where the person is', async () => {
    const { nermin } = await watched();
    // She lands in New York, where it is six in the morning.
    await kit.clock.to(at('11:00'));
    await nermin.phone.beat({ timezone: 'America/New_York' });
    await uses(nermin);
    await pass(at('17:59'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('18:00'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('begin where she lands, although at home it is night already', async () => {
    const { nermin } = await watched();
    for (const time of ['12:30', '16:00', '18:30']) {
      await kit.clock.to(at(time));
      await uses(nermin);
    }
    await pass(at('20:00'));
    // Three in the afternoon in New York.
    await nermin.phone.beat({ timezone: 'America/New_York' });
    await uses(nermin);
    await pass(at('23:59'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('00:00', 1));
    expect(questions(nermin)).toHaveLength(1);
  });
});

describe('it has to be right far more often than wrong', () => {
  test('a phone without connection is told as such, once, and nobody is called quiet', async () => {
    const { ayse, mehmet, nermin, kemal } = await watched();
    await kit.clock.to(at('10:00'));
    await nermin.phone.beat();
    await nermin.phone.offline();

    await kit.clock.to(at('10:44'));
    expect(everything(kemal)).toEqual([]);
    await kit.clock.to(at('10:45'));
    const text = 'Nermin: telefonuna ulaşılamıyor | Son sinyal: 13:00. Kapalı ya da internetsiz olabilir.';
    expect(reads(kemal)).toEqual([text]);
    expect(last(kemal)).toMatchObject({
      type: 'safety.phone',
      priority: 'high',
      memberId: nermin.id,
      data: { memberId: nermin.id, news: 'unreachable' },
      notify: { channel: 'safety', link: `/member/${nermin.id}` },
    });

    // All day and the whole night nothing more, and nobody else.
    await pass(at('09:00', 1));
    expect(reads(kemal)).toEqual([text]);
    expect(everything(ayse, mehmet)).toEqual([]);
    expect(await open(nermin)).toEqual([]);

    await nermin.phone.online();
    expect(reads(kemal).slice(1)).toEqual([
      'Nermin: telefonuna yeniden ulaşılıyor | Saat 12:00 itibarıyla pil %80.',
    ]);
    // Good news makes no sound.
    expect(last(kemal).priority).toBe('low');
  });

  test('a phone that was away since the morning is told three quarters of an hour after nine', async () => {
    const { nermin, kemal } = await watched();
    for (const time of ['12:00', '15:00', '18:00']) {
      await pass(at(time));
      await uses(nermin);
    }
    await pass(at('20:00'));
    await nermin.phone.offline();
    await pass(at('06:44', 1));
    expect(everything(kemal)).toEqual([]);
    await kit.clock.to(at('06:45', 1));
    expect(reads(kemal)).toEqual([
      'Nermin: telefonuna ulaşılamıyor | Son sinyal: 1 Mart Pazartesi 23:00. Kapalı ya da internetsiz olabilir.'.replace(
        '1 Mart Pazartesi',
        longDay(at('20:00')),
      ),
    ]);
  });

  test('a phone that comes back first says what happened meanwhile', async () => {
    const { nermin } = await watched();
    await kit.clock.to(at('10:00'));
    await nermin.phone.offline();
    // The router was off for five hours, but she has used her phone.
    await pass(at('15:00'));
    await nermin.phone.online();
    expect(questions(nermin)).toEqual([]);
    await nermin.phone.beat({ lastActivityAt: at('14:50') });
    await pass(at('18:49'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('18:50'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('and if there was nothing, she is asked then', async () => {
    const { nermin } = await watched();
    await kit.clock.to(at('10:00'));
    await nermin.phone.offline();
    await pass(at('15:00'));
    await nermin.phone.online();
    await kit.clock.advance('19s');
    expect(questions(nermin)).toEqual([]);
    await kit.clock.advance('1s');
    expect(questions(nermin)).toHaveLength(1);
  });

  test('a new phone starts the time anew', async () => {
    const { nermin } = await watched();
    await kit.clock.to(at('12:00'));
    const next = await kit.user('Nermin', { email: nermin.email });
    await pass(at('15:59'));
    expect(kit.pushes(next)).toEqual([]);
    await pass(at('16:00'));
    expect(kit.pushes(next)).toMatchObject([{ type: 'checkin.ask' }]);
  });

  test('during a stay in hospital nobody looks, and afterwards it starts again by itself', async () => {
    const { ayse, nermin, kemal } = await watched();
    const back = at('00:00', 7).slice(0, 10);
    await set(ayse, nermin, { inactivity: { enabled: true, pausedUntil: back } });
    kit.clear();

    await pass(at('12:00'));
    await nermin.phone.offline();
    await pass(at('12:00', 5), '3h');
    await nermin.phone.online();
    expect(everything(kemal, nermin)).toEqual([]);
    // From that day on, and at one in the afternoon at the earliest.
    await pass(at('09:59', 7), '3h');
    expect(everything(kemal, nermin)).toEqual([]);
    await kit.clock.to(at('10:00', 7));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('switched on in the afternoon, the morning does not count', async () => {
    const { ayse, nermin } = await home();
    await pass(at('14:00'));
    await set(ayse, nermin, { inactivity: { enabled: true } });
    kit.clear();
    await pass(at('17:59'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('18:00'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('switched off, nothing is asked any more', async () => {
    const { ayse, nermin } = await watched();
    await kit.clock.to(at('12:30'));
    await set(ayse, nermin, { inactivity: { enabled: false } });
    kit.clear();
    await pass(at('19:00'));
    expect(everything(nermin)).toEqual([]);
  });
});

describe('two families', () => {
  test('with different rules: each asks by its own, and one answer is enough', async () => {
    await newDay();
    const ours = await family({ members: { ayse: 'owner', nermin: 'elder' } });
    const theirs = await family({
      name: 'Demir',
      members: { elif: 'owner', nermin: { role: 'elder', user: ours.nermin.user } },
    });
    await set(ours.ayse, ours.nermin, { inactivity: { enabled: true, hours: 2 } });
    await set(theirs.elif, theirs.nermin, {
      inactivity: { enabled: true, hours: 2 },
      escalation: { louderMin: 5, closeMin: 30, familyMin: 60 },
    });
    kit.clear();
    await uses(ours.nermin);
    const quiet = kit.clock.now();

    await kit.clock.to(new Date(quiet.getTime() + 2 * 3_600_000 + 12 * 60_000));
    expect(kit.pushes(ours.ayse)).toHaveLength(1);
    expect(kit.pushes(theirs.elif)).toEqual([]);

    const [question] = await open(ours.nermin);
    await ours.nermin.post(`/checkins/${question.id}/answer`, { answer: 'ok' });

    expect(await open(theirs.nermin)).toEqual([]);
    await kit.clock.advance('1h');
    expect(kit.pushes(theirs.elif)).toEqual([]);
  });
});

describe('the protection is stopped', () => {
  const pause = (who: TestMember, paused: boolean) =>
    who.phone.post('/pause', { at: kit.clock.now().toISOString(), paused });

  test('the close contacts hear at once that nobody looks any more, and when it goes on', async () => {
    const { ayse, mehmet, nermin, kemal } = await watched();
    await kit.clock.to(at('11:00'));

    await pause(nermin, true);

    expect(reads(kemal)).toEqual([
      'Nermin: koruma kapalı | Telefonundan durduruldu. Yeniden açılana kadar hareketsizliği fark edemeyiz.',
    ]);
    expect(everything(ayse, mehmet)).toEqual([]);
    // Neither a question nor "cannot be reached": it was what she wanted.
    await pass(at('17:00'));
    expect(kit.pushes(kemal)).toHaveLength(1);
    expect(questions(nermin)).toEqual([]);
    kit.clear();

    await pause(nermin, false);
    expect(reads(kemal)).toEqual(['Nermin: koruma yeniden açık | Hareketsizlik yeniden izleniyor.']);
    // What was quiet meanwhile does not count.
    await pass(at('18:59'));
    expect(questions(nermin)).toEqual([]);
  });

  test('nobody is alarmed when nobody looked after the person', async () => {
    const { ayse, nermin, kemal } = await home();
    await pause(nermin, true);
    await kit.clock.advance('2h');
    expect(everything(ayse, kemal)).toEqual([]);
  });

  test('when a child does it, the admins hear of it', async () => {
    const { ayse, mehmet, can } = await home();
    await pause(can, true);
    expect(reads(ayse)).toEqual([
      'Can: koruma kapalı | Telefonundan durduruldu. Yeniden açılana kadar yeri görünmez, siren de çalmaz. SOS yine çalışır.',
    ]);
    expect(everything(mehmet)).toEqual([]);
    await kit.clock.advance('1m');
    await pause(can, false);
    expect(reads(ayse).slice(1)).toEqual(['Can: koruma yeniden açık | Telefonu yeniden bağlı.']);
  });
});

describe('an SOS', () => {
  test('is the louder one: nobody is asked while it runs, and the time starts anew afterwards', async () => {
    const { nermin } = await watched();
    await kit.clock.to(at('12:30'));
    const sosId = await sos(nermin);
    await pass(at('14:00'));
    expect(questions(nermin)).toEqual([]);
    await safe(nermin, sosId);
    await pass(at('17:40'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('18:00'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('a silent one: whoever is left out hears what they would hear about any phone without connection', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await watched();
    await meant(nermin, [ayse, mehmet, can]);
    await kit.clock.to(at('11:00'));
    const sosId = await sos(nermin, 'silent');
    kit.clear();
    // Her phone goes on speaking to the server, and to those who know.
    await nermin.phone.beat({ lastActivityAt: at('11:00') });

    await kit.clock.to(at('11:46'));
    expect(reads(kemal)).toEqual([
      'Nermin: telefonuna ulaşılamıyor | Son sinyal: 14:00. Kapalı ya da internetsiz olabilir.',
    ]);
    await pass(at('16:00'));
    expect(kit.pushes(kemal)).toHaveLength(1);
    expect(everything(ayse, mehmet, can)).toEqual([]);
    expect(questions(nermin)).toEqual([]);

    await safe(nermin, sosId);
    expect(reads(kemal).slice(1)).toEqual([
      'Nermin: telefonuna yeniden ulaşılıyor | Saat 19:00 itibarıyla pil %80.',
    ]);
    expect(everything(ayse, mehmet, can)).toEqual([]);
  });
});

describe('a sign of life right before the question', () => {
  test('does not put it off, only what the phone has seen does', async () => {
    const { nermin } = await watched();
    await uses(nermin);
    await kit.clock.to(at('12:59'));
    await kit.clock.advance('50s');
    await nermin.phone.beat({ lastActivityAt: at('09:00') });
    await kit.clock.advance('19s');
    expect(questions(nermin)).toEqual([]);
    await kit.clock.advance('1s');
    expect(questions(nermin)).toHaveLength(1);
  });

  test('a phone that has just come back may first say what it has seen', async () => {
    const { nermin } = await watched();
    await uses(nermin);
    await kit.clock.to(at('12:40'));
    await nermin.phone.offline();
    await kit.clock.to(at('13:05'));
    await nermin.phone.online();
    await kit.clock.advance('10s');
    await nermin.phone.beat({ lastActivityAt: at('12:50') });
    await kit.clock.to(at('16:49'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('16:50'));
    expect(questions(nermin)).toHaveLength(1);
  });
});

describe('the server restarts', () => {
  test('and goes on looking after everybody', async () => {
    const { nermin } = await watched();
    await uses(nermin);
    await kit.clock.to(at('11:30'));
    await kit.restart();
    await pass(at('12:59'));
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('13:00'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('after a long time away the phones speak first', async () => {
    const { nermin } = await watched();
    await uses(nermin);
    await kit.clock.to(at('11:30'));
    // The server is away until half past two UTC, and she has used her phone meanwhile.
    kit.clock.set(new Date(at('14:30')));
    await kit.restart();
    expect(questions(nermin)).toEqual([]);
    await nermin.phone.beat({ lastActivityAt: at('13:30') });
    await pass(at('17:29'));
    expect(questions(nermin)).toEqual([]);
  });

  test('and get twenty minutes for it, because not all of them come back at once', async () => {
    const { nermin } = await watched();
    await uses(nermin);
    await kit.clock.to(at('11:30'));
    kit.clock.set(new Date(at('14:30')));
    await kit.restart();
    await pass(at('14:49'), '5m');
    expect(questions(nermin)).toEqual([]);
    await kit.clock.to(at('14:50'));
    expect(questions(nermin)).toHaveLength(1);
  });

  test('a phone that was switched off and on again meanwhile alarms nobody', async () => {
    const { nermin, kemal } = await watched();
    const battery = { pct: 40, charging: false };
    await nermin.phone.post('/power-off', { at: kit.clock.now().toISOString(), battery });
    await nermin.phone.offline();
    await kit.clock.advance('2m');
    await kit.restart();
    // Its last word is ten minutes old, but the server was not there to hear that it is back.
    await kit.clock.advance('8m');
    await nermin.phone.online();
    await kit.clock.advance('30m');
    expect(kit.pushes(kemal)).toEqual([]);
  });
});

/** "1 Mart Pazartesi" of this moment in Istanbul, as the server writes it. */
function longDay(moment: string): string {
  return new Intl.DateTimeFormat('tr', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(moment));
}
