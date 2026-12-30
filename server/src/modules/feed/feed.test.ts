import { describe, expect, test } from 'vitest';
import type { NewFeedEntry } from '../../core/feed.ts';
import { plus } from '../../core/time.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { joinLater, leave, silentSos } from '../../testing/later.ts';

const kit = await createKit();

/** The modules that write these entries have their own tests. Here somebody else decides what happened. */
type AnyEntry = Omit<NewFeedEntry<'mood.set'>, 'type' | 'data'> & { type: string; data?: object };
const write = (entry: AnyEntry) => kit.ctx.feed.add({ data: {}, ...entry } as NewFeedEntry<'mood.set'>);

const types = (answer: { items: { type: string }[] }) => answer.items.map((entry) => entry.type);

describe('who reads what', () => {
  test('every type is seen by exactly the people the contract names', async () => {
    const family = await kit.family({
      members: {
        ayse: 'owner',
        mehmet: 'admin',
        zeynep: 'adult',
        kemal: 'adult',
        nermin: 'elder',
        can: 'child',
        elif: 'caregiver',
      },
    });
    const { ayse, mehmet, zeynep, kemal, nermin, can, elif } = family;
    const everybody = Object.values(family);

    // Can goes to school and is seen exactly by three; Zeynep asks Nermin, whose close contact is Ayşe; Nermin's
    // medicines concern the admins, the caregiver and Zeynep; Can's silent SOS is meant for Ayşe and Zeynep.
    const sawCan = [can, ayse, mehmet, nermin];
    const followers = [can, ayse, zeynep];
    const asked = [zeynep, nermin, ayse];
    const helpers = [ayse, zeynep];
    const mayKnowMedicines = [nermin, ayse, mehmet, elif, zeynep];
    const stories: [type: string, about: TestMember, readers: TestMember[] | 'family'][] = [
      ['member.joined', can, 'family'],
      ['member.left', can, 'family'],
      ['member.role', zeynep, 'family'],
      ['place.added', ayse, 'family'],
      ['place.arrived', can, sawCan],
      ['place.left', can, sawCan],
      ['trip.started', can, followers],
      ['trip.arrived', can, followers],
      ['trip.ended', can, followers],
      ['checkin.ok', nermin, asked],
      ['checkin.help', nermin, asked],
      ['checkin.unanswered', nermin, asked],
      ['sos.started', can, helpers],
      ['sos.ended', can, helpers],
      ['siren.rung', can, [ayse, can]],
      ['timer.alerted', zeynep, [zeynep, kemal]],
      ['timer.done', zeynep, [zeynep, kemal]],
      ['phone.off', kemal, 'family'],
      ['phone.on', kemal, 'family'],
      ['dose.missed', nermin, mayKnowMedicines],
      ['dose.late', nermin, mayKnowMedicines],
      ['med.low', nermin, mayKnowMedicines],
      ['mood.set', zeynep, 'family'],
      ['event.added', zeynep, 'family'],
      ['event.changed', zeynep, 'family'],
      ['event.removed', zeynep, 'family'],
      ['list.done', mehmet, 'family'],
      ['task.done', mehmet, 'family'],
    ];

    for (const [type, about, readers] of stories) {
      kit.clear();
      const visibleTo = (readers === 'family' ? 'family' : readers.map((one) => one.id)) as 'family';
      await write({ type, familyId: ayse.familyId, subjectId: about.id, visibleTo });

      for (const member of everybody) {
        const may = readers === 'family' || readers.includes(member);
        const who = `${type} for ${member.name}`;
        const mine = { limit: 1, memberId: about.id };
        expect(types(await member.get('/feed', mine)).includes(type), who).toBe(may);
        expect(kit.events(member, 'feed.added').length, who).toBe(may ? 1 : 0);
      }
      await kit.clock.advance('1m');
    }

    // The whole list again: nobody finds a trace of the rest, not even in the number of pages.
    for (const member of everybody) {
      const mine = stories.filter(([, , readers]) => readers === 'family' || readers.includes(member));
      const expected = mine.map(([type]) => type).toReversed();
      const all = await member.get('/feed', { limit: expected.length });
      expect(types(all), member.name).toEqual(expected);
      expect(all.nextBefore, member.name).toBeNull();
    }
  });

  test('what is not for everybody cannot be opened to everybody by mistake', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const entry = { type: 'test.private', familyId: ayse.familyId, data: {} } as const;

    await kit.ctx.feed.add({ ...entry, visibleTo: [ayse.id] });
    // @ts-expect-error -- the type of this entry is not one for the whole family
    expect(() => kit.ctx.feed.add({ ...entry, visibleTo: 'family' })).toBeTypeOf('function');
  });

  test('somebody who joins later does not see what happened before', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    await write({ type: 'phone.off', familyId, subjectId: can.id, visibleTo: 'family' });
    await kit.clock.advance('10m');

    const zeynep = await joinLater(kit, ayse, 'Zeynep', 'adult');
    await kit.clock.advance('10m');
    // The phone of Can could report this only now, but it is from before Zeynep was there.
    const at = plus(kit.clock.now(), '-15m');
    const visibleTo = [ayse.id, can.id, zeynep.id] as never;
    await write({ type: 'place.arrived', familyId, subjectId: can.id, at, visibleTo });
    await write({ type: 'phone.on', familyId, subjectId: can.id, visibleTo: 'family' });

    expect(types(await zeynep.get('/feed'))).toEqual(['phone.on']);
    expect(types(await ayse.get('/feed'))).toEqual(['phone.on', 'place.arrived', 'phone.off']);
  });

  test('whoever leaves reads nothing any more, and the others still read who it was', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    await write({ type: 'phone.off', familyId, subjectId: can.id, visibleTo: 'family' });
    expect((await ayse.get('/feed')).people).toEqual([]);

    await leave(kit, can);

    await can.get('/feed').fails('not_found');
    expect(await ayse.get('/feed')).toMatchObject({
      items: [{ type: 'phone.off', subjectId: can.id }],
      people: [{ id: can.id, name: 'Can', colorIndex: 1 }],
    });
    // They are no longer somebody to filter by.
    await ayse.get('/feed', { memberId: can.id }).fails('not_found');
  });

  test('another family does not exist', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { kemal } = await kit.family({ name: 'Demir', members: { kemal: 'owner' } });

    await kemal.user.get(`/families/${ayse.familyId}/feed`).fails('not_found');
    await kemal.get('/feed', { memberId: ayse.id }).fails('not_found');
  });
});

describe('the list', () => {
  test('comes in pages, by the time things happened and not by the time we heard of them', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await kit.clock.advance('4h');
    const now = kit.clock.now();
    for (const ago of ['1h', '3h', '2h', '3.5h', '3h'] as const) {
      await write({
        type: 'phone.on',
        familyId: ayse.familyId,
        at: plus(now, `-${ago}`),
        visibleTo: 'family',
      });
    }
    // A clock that runs ahead does not pin an entry to the top.
    await write({ type: 'phone.off', familyId: ayse.familyId, at: plus(now, '7h'), visibleTo: 'family' });

    const hoursAgo: number[] = [];
    let before: string | undefined;
    do {
      const { items, nextBefore } = await can.get('/feed', { limit: 2, before });
      expect(items).toHaveLength(2);
      const ago = (entry: { at: string }) => (now.getTime() - Date.parse(entry.at)) / 3_600_000;
      hoursAgo.push(...items.map(ago));
      before = nextBefore ?? undefined;
    } while (before);

    expect(hoursAgo).toEqual([0, 1, 2, 3, 3, 3.5]);
  });

  test('shows only one person when asked to, whether they did it or it is about them', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    await write({ type: 'place.added', familyId, actorId: ayse.id, visibleTo: 'family' });
    await write({ type: 'phone.off', familyId, subjectId: can.id, visibleTo: 'family' });
    await write({ type: 'member.role', familyId, actorId: ayse.id, subjectId: can.id, visibleTo: 'family' });

    expect(types(await ayse.get('/feed', { memberId: can.id })).toSorted()).toEqual([
      'member.role',
      'phone.off',
    ]);
  });
});

describe('an entry', () => {
  test('is written once, however often a job repeats', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const entry = { type: 'phone.off', familyId: ayse.familyId, visibleTo: 'family', once: 'off:1' } as const;
    await write({ ...entry, data: { pct: 3 } });
    await write({ ...entry, data: { pct: 2 } });
    expect((await ayse.get('/feed')).items).toMatchObject([{ data: { pct: 3 } }]);
  });

  test('can change in place and reach more people, but never somebody who came later', async () => {
    const { ayse, can, zeynep } = await kit.family({
      members: { ayse: 'owner', can: 'child', zeynep: 'adult' },
    });
    const { familyId } = ayse;
    const question = { type: 'checkin.unanswered', familyId, subjectId: can.id, once: 'checkin:1' };
    await write({ ...question, data: { step: 3 }, visibleTo: [ayse.id, can.id] as never });
    const [first] = (await ayse.get('/feed')).items;
    await kit.clock.advance('10m');
    const kemal = await joinLater(kit, ayse, 'Kemal', 'adult');
    expect((await zeynep.get('/feed')).items).toEqual([]);

    await write({ ...question, data: { step: 4 }, visibleTo: 'family', update: true });

    const entry = { id: first.id, at: first.at, data: { step: 4 } };
    for (const member of [ayse, can, zeynep]) {
      expect((await member.get('/feed')).items).toMatchObject([entry]);
      expect(kit.events(member, 'feed.added').at(-1)).toMatchObject({ data: { entry } });
    }
    expect((await kemal.get('/feed')).items).toEqual([]);
    expect(kit.events(kemal, 'feed.added')).toEqual([]);
  });

  test('can be taken back', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    const done = (key: string) => ({ type: 'task.done', familyId, visibleTo: 'family', once: key }) as const;
    await write(done('task:1'));
    await write(done('task:10'));
    await write(done('task:1:again'));
    const ids = async () => (await can.get('/feed')).items.map((entry: { id: string }) => entry.id);
    const before: string[] = await ids();

    await kit.ctx.feed.remove(familyId, 'task:1');

    const left: string[] = await ids();
    expect(left).toHaveLength(1);
    const gone = new Set(kit.events(can, 'feed.changed').map((event) => event.data.id));
    expect(gone).toEqual(new Set(before.filter((id) => !left.includes(id))));
  });

  test('is gone after 90 days', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await write({ type: 'phone.off', familyId: ayse.familyId, visibleTo: 'family' });
    await kit.ctx.cleanup.start();
    await kit.clock.jump('80d');
    await write({ type: 'phone.on', familyId: ayse.familyId, visibleTo: 'family' });
    expect(types(await ayse.get('/feed'))).toEqual(['phone.on', 'phone.off']);

    await kit.clock.jump('11d');
    expect(types(await ayse.get('/feed'))).toEqual(['phone.on']);
  });
});

// "Akış" must not betray it. For whoever is left out the phone has lost its connection, and then nothing new comes,
// nothing changes and nothing is taken back.
describe('during a silent SOS', () => {
  const home = async () => {
    const people = await kit.family({ members: { ayse: 'owner', mehmet: 'admin', can: 'child' } });
    const about = { familyId: people.can.familyId, subjectId: people.can.id, visibleTo: 'family' } as const;
    return { ...people, about };
  };
  const read = async (who: TestMember) =>
    (await who.get('/feed')).items.map((entry: { type: string; data: { n?: number } }) =>
      entry.data.n === undefined ? entry.type : `${entry.type} ${entry.data.n}`,
    );
  const heard = (who: TestMember) => kit.events(who).filter(({ type }) => type.startsWith('feed.')).length;

  test('news stays with those who were chosen, and is not made up for afterwards', async () => {
    const { ayse, mehmet, can, about } = await home();
    const end = await silentSos(kit, can, [ayse]);
    kit.clear();
    await write({ ...about, type: 'phone.on' });
    expect([await read(can), await read(ayse), await read(mehmet)]).toEqual([['phone.on'], ['phone.on'], []]);

    await kit.clock.advance('30m');
    const during = plus(kit.clock.now(), '-10m');
    await end();
    await kit.clock.advance('1h');
    // The phone of Can had no internet when this happened and tells it only now.
    await write({ ...about, type: 'phone.off', at: during });
    expect(await read(mehmet)).toEqual([]);
    expect(heard(mehmet)).toBe(0);
    expect(await read(ayse)).toEqual(['phone.off', 'phone.on']);

    await write({ ...about, type: 'mood.set' });
    expect(await read(mehmet)).toEqual(['mood.set']);
  });

  test('an entry that changes stays as it was for the others, until they hear of it again', async () => {
    const { ayse, mehmet, can, about } = await home();
    const mood = { ...about, type: 'mood.set', once: 'mood:1', update: true };
    await write({ ...mood, data: { n: 1 } });
    const [known] = (await mehmet.get('/feed')).items;
    const end = await silentSos(kit, can, [ayse]);
    kit.clear();

    await write({ ...mood, data: { n: 2 } });
    await write({ ...mood, data: { n: 3 } });
    for (const who of [can, ayse]) expect(await read(who)).toEqual(['mood.set 3']);
    expect((await mehmet.get('/feed')).items).toEqual([known]);

    await end();
    expect((await mehmet.get('/feed')).items).toEqual([known]);
    expect(heard(mehmet)).toBe(0);

    await write({ ...mood, data: { n: 4 } });
    for (const who of [can, ayse, mehmet]) expect(await read(who)).toEqual(['mood.set 4']);
    expect(kit.events(mehmet, 'feed.changed')).toMatchObject([{ data: { id: known.id } }]);
  });

  test('an entry that is taken back stays for the others, until it is taken back once more', async () => {
    const { ayse, mehmet, can, about } = await home();
    await write({ ...about, type: 'mood.set', once: 'mood:1' });
    const end = await silentSos(kit, can, [ayse]);
    kit.clear();

    await kit.ctx.feed.remove(can.familyId, 'mood');
    expect([await read(can), await read(ayse), await read(mehmet)]).toEqual([[], [], ['mood.set']]);
    expect(heard(mehmet)).toBe(0);

    await end();
    await kit.ctx.feed.remove(can.familyId, 'mood');
    expect(await read(mehmet)).toEqual([]);
  });

  test('what looks like a lost connection is told to everybody', async () => {
    const { ayse, mehmet, can, about } = await home();
    await write({ ...about, type: 'phone.off', once: 'phone:1' });
    await silentSos(kit, can, [ayse]);

    await write({ ...about, type: 'phone.off', evenFrozen: true });
    expect(await read(mehmet)).toEqual(['phone.off', 'phone.off']);
    await kit.ctx.feed.remove(can.familyId, 'phone', { evenFrozen: true });
    expect(await read(mehmet)).toEqual(['phone.off']);
  });
});

describe('the data of a person', () => {
  test('goes with their account, except that they left', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    const visibleTo = 'family';
    await write({ type: 'checkin.ok', familyId, actorId: can.id, subjectId: can.id, visibleTo });
    await write({ type: 'mood.set', familyId, actorId: can.id, visibleTo });
    await write({ type: 'sos.ended', familyId, actorId: can.id, subjectId: ayse.id, visibleTo });
    await write({ type: 'member.left', familyId, subjectId: can.id, data: { name: 'Can' }, visibleTo });
    await write({ type: 'phone.off', familyId, subjectId: ayse.id, visibleTo });

    await kit.ctx.privacy.delete(can.userId);

    const rest = types(await ayse.get('/feed')).toSorted();
    expect(rest).toEqual(['member.left', 'phone.off', 'sos.ended']);
  });

  test('is in the export, but not what they do not know of themselves', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { familyId } = ayse;
    await write({ type: 'phone.off', familyId, subjectId: can.id, data: { pct: 4 }, visibleTo: 'family' });
    await write({ type: 'phone.off', familyId, subjectId: ayse.id, visibleTo: 'family' });
    await write({ type: 'sos.started', familyId, subjectId: can.id, visibleTo: [ayse.id] as never });

    const { feed } = await kit.ctx.privacy.export(can.userId);
    expect(feed).toEqual([{ at: kit.clock.now(), type: 'phone.off', data: { pct: 4 } }]);
  });
});

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'test.private': Record<never, never>;
  }
}
