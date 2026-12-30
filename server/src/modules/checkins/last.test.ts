import { randomUUID } from 'node:crypto';
import { describe, expect, test, vi } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { stories } from './testing.ts';

// The times of a phone that is away for hours.
vi.setConfig({ testTimeout: 60_000 });
const kit = await createKit();
const { ask, at, family, last, meant, newDay, open, pass, reads, set, sos } = stories(kit);

/** What rang on this phone: the title and the text of every loud message about a question. */
const rang = (who: TestMember) =>
  kit.pushes(who, 'checkin.unanswered').flatMap(({ priority, title, body }) =>
    priority === 'critical' ? [`${title} | ${body}`] : [],
  );
const woken = (people: Record<string, TestMember>) =>
  Object.keys(people).filter((name) => rang(people[name] as TestMember).length > 0);

/** Nermin has chosen nobody, so Ayşe, the owner, is her close contact. It is noon in Istanbul. */
async function wholeFamily() {
  await newDay();
  return family({
    members: {
      ayse: 'owner',
      mehmet: 'admin',
      elif: 'caregiver',
      kemal: 'adult',
      zeynep: 'child',
      nermin: 'elder',
    },
  });
}
const REASON = 'Yakınına ulaşamadık (Ayşe), bu yüzden sana haber veriyoruz.';
const WHY = `Nermin hâlâ yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok. ${REASON} Soruldu: 12:00.`;

describe('the last step of a question', () => {
  test('rings at the close contact, and when that phone was heard at nobody else', async () => {
    const people = await wholeFamily();
    await ask(people.kemal, people.nermin);
    await kit.clock.advance('30m');
    expect(woken(people)).toEqual(['ayse']);
    expect(rang(people.ayse)).toEqual([
      'Nermin hâlâ yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok. Soruldu: 12:00.',
    ]);
  });

  test('20 seconds later at the admins and caregivers, when it had the message and could not ring', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = people;
    await ask(kemal, nermin);
    // An ordinary message still shows, so ten minutes ago she counted as reached.
    ayse.phone.canRing = false;
    await kit.clock.advance('20m');
    for (const other of [mehmet, elif, kemal, zeynep]) {
      expect(last(other)).toMatchObject({ type: 'checkin.unanswered', priority: 'high' });
      expect(last(other).body).toBe('“Nasılsın?” sorusuna yanıt yok. Soruldu: 12:00.');
    }

    await kit.clock.advance('19s');
    expect(woken(people)).toEqual(['ayse']);
    await kit.clock.advance('1s');

    expect(rang(mehmet)).toEqual([WHY]);
    expect(rang(elif)).toEqual([WHY]);
    expect(last(elif).notify).toMatchObject({ tag: last(kemal).notify?.tag, sound: 'urgent' });
    await kit.clock.advance('10m');
    expect(woken(people)).toEqual(['ayse', 'mehmet', 'elif']);
  });

  test('five minutes after them at everybody, children too, and at nobody twice', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = people;
    await ask(ayse, nermin);
    ayse.phone.vanish();
    // Both have shown the ordinary message a moment before. That is not enough for the loud one.
    for (const { phone } of [mehmet, elif]) phone.canRing = false;
    await kit.clock.advance('25m');
    await kit.clock.advance('19s');
    expect(woken(people)).toEqual(['mehmet', 'elif']);

    await kit.clock.advance('1s');

    expect(rang(kemal)).toEqual([WHY]);
    expect(rang(zeynep)).toEqual([WHY]);
    await kit.clock.advance('1h');
    for (const one of [mehmet, elif, kemal, zeynep]) expect(rang(one)).toHaveLength(1);
    expect(kit.pushes(kemal, 'checkin.unanswered').map((one) => one.priority)).toEqual([
      'high',
      'high',
      'critical',
    ]);
  });

  test('at everybody after 20 seconds, when there are no admins and caregivers', async () => {
    await newDay();
    const people = await family({
      members: { ayse: 'owner', kemal: 'adult', zeynep: 'child', nermin: 'elder' },
    });
    await ask(people.kemal, people.nermin);
    await people.ayse.phone.offline();
    await kit.clock.advance('20m');
    expect(woken(people)).toEqual([]);
    await kit.clock.advance('20s');
    expect(woken(people)).toEqual(['kemal', 'zeynep']);
  });

  test('at the admins and caregivers at once, when Fambrella is off on the phone of the close contact', async () => {
    const people = await kit.family({
      members: {
        mehmet: 'owner',
        ayse: { role: 'adult', licence: 'trial' },
        elif: 'caregiver',
        kemal: 'adult',
        nermin: 'elder',
      },
    });
    const { ayse, mehmet, elif, kemal, nermin } = people;
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [ayse.id] });
    await kit.clock.jump('8d');
    await newDay();
    for (const { phone } of [mehmet, elif, kemal, nermin]) await phone.online();
    kit.clear();

    await ask(kemal, nermin);
    await kit.clock.advance('20m');

    expect(woken(people)).toEqual(['mehmet', 'elif']);
    // The loud one takes the place of the ordinary one. Nobody gets both in the same moment.
    expect(kit.pushes(elif, 'checkin.unanswered').map((one) => one.priority)).toEqual(['high', 'critical']);
    expect(last(elif).body).toContain(REASON);
    expect(last(kemal).priority).toBe('high');
  });

  test('the same for somebody who has shown no sign of life, and for a trip that is late', async () => {
    const { ayse, mehmet, kemal, nermin } = await wholeFamily();
    ayse.phone.canRing = false;
    await set(ayse, nermin, { inactivity: { enabled: true } });
    kit.clear();
    await kit.clock.to(at('13:20:20'));
    expect(rang(mehmet)).toEqual([
      `Nermin hâlâ yanıt vermiyor | “İyi misin?” sorusuna yanıt yok. ${REASON} Soruldu: 16:00.`,
    ]);
    await nermin.phone.post('/activity', { at: kit.clock.now().toISOString(), kind: 'unlock' });
    kit.clear();

    // Kemal follows the way and hears first, on a phone that can ring. The last step belongs to her close contact.
    await kit.ctx.bus.emit('trip.late', {
      tripId: randomUUID(),
      familyId: nermin.familyId,
      memberId: nermin.id,
      followerIds: [kemal.id],
      destName: 'Ev',
      dueAt: kit.clock.now(),
    });
    await kit.settle();
    await kit.clock.advance('20m');
    await kit.clock.advance('20s');
    expect(rang(mehmet)).toHaveLength(1);
    expect(rang(mehmet)[0]).toContain(REASON);
    expect(rang(kemal)).toEqual([]);
  });

  test('names everybody who could not be reached', async () => {
    await newDay();
    const { ayse, mehmet, elif, kemal, nermin } = await family({
      members: {
        ayse: 'owner',
        mehmet: 'admin',
        elif: { role: 'caregiver', lang: 'en' },
        kemal: 'adult',
        nermin: 'elder',
      },
    });
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [ayse.id, kemal.id] });
    for (const { phone } of [ayse, kemal]) await phone.offline();
    await ask(mehmet, nermin);
    await kit.clock.advance('20m');
    await kit.clock.advance('20s');
    expect(last(mehmet).body).toContain('Yakınlarına ulaşamadık (Ayşe, Kemal), bu yüzden');
    expect(last(elif).body).toBe(
      "No answer to “How are you?” since 12:00. We couldn't reach their close contacts (Ayşe, Kemal), so we're telling you.",
    );
  });
});

describe('as soon as it is over', () => {
  test('nobody else is woken, and a phone that comes back does not ring for it', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, nermin } = people;
    const { id } = await ask(kemal, nermin);
    await ayse.phone.offline();
    for (const { phone } of [mehmet, elif]) await phone.offline();
    await kit.clock.advance('22m');

    // Kemal has reached her in another way.
    await kemal.post(`/checkins/${id}/settle`);
    await kit.clock.advance('10m');

    expect(woken(people)).toEqual([]);
    await ayse.phone.online();
    await kit.clock.advance('1m');
    expect(reads(ayse)).toEqual([
      'Kemal, Nermin ile konuştuğunu söyledi | Nermin henüz yanıt vermedi.',
    ]);
    expect(last(ayse).priority).toBe('high');
  });

  test('an SOS is the louder one and takes over', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, nermin } = people;
    await ask(kemal, nermin);
    for (const { phone } of [ayse, mehmet, elif]) await phone.offline();
    await kit.clock.advance('22m');
    await sos(nermin);
    await kit.clock.advance('10m');
    await mehmet.phone.online();
    expect(woken(people)).toEqual([]);
  });

  test('a phone that comes back while she still does not answer rings, and is enough', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, nermin } = people;
    await ask(kemal, nermin);
    for (const { phone } of [ayse, mehmet, elif]) await phone.offline();
    await kit.clock.advance('23m');
    await ayse.phone.online();
    // It says when she was asked, which is as true now as it was then.
    expect(rang(ayse)).toEqual([
      'Nermin hâlâ yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok. Soruldu: 12:00.',
    ]);
    await kit.clock.advance('10m');
    expect(woken(people)).toEqual(['ayse']);
  });

  test('when nobody waits for an answer any more, nothing rings either', async () => {
    const people = await wholeFamily();
    const { ayse, kemal, nermin } = people;
    await ask(kemal, nermin);
    await ayse.phone.offline();
    await kit.clock.advance('25m');
    await pass(at('21:01'));
    await ayse.phone.online();
    expect(reads(ayse)).toEqual([]);
  });

  test('a new start of the server in the middle loses nobody', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, nermin } = people;
    await ask(kemal, nermin);
    for (const { phone } of [ayse, mehmet, elif]) await phone.offline();
    await kit.clock.advance('21m');
    await kit.restart();
    await kit.clock.advance('5m');
    expect(woken(people)).toEqual(['kemal', 'zeynep']);
    expect(rang(kemal)).toHaveLength(1);
  });
});

describe('during a silent SOS', () => {
  test('whoever is left out is woken as if there were none', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = people;
    // Mehmet is the danger. Ayşe knows, and her phone answers: without the SOS it would have rung there.
    await meant(nermin, [ayse, elif, kemal, zeynep]);
    await sos(nermin, 'silent');
    kit.clear();
    await ask(mehmet, nermin);
    await kit.clock.advance('30m');
    expect(woken(people)).toEqual([]);
    expect(last(mehmet)).toMatchObject({ type: 'checkin.unanswered', priority: 'high' });
  });

  test('also when her close contact cannot be reached', async () => {
    const people = await wholeFamily();
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = people;
    await meant(nermin, [ayse, elif, kemal, zeynep]);
    await sos(nermin, 'silent');
    kit.clear();
    await ask(mehmet, nermin);
    await ayse.phone.offline();
    await kit.clock.advance('30m');
    expect(woken(people)).toEqual(['mehmet']);
    expect((await open(mehmet))[0]).toMatchObject({ state: 'open', step: 4 });
  });
});
