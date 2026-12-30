import { describe, expect, test } from 'vitest';
import { join } from '../modules/families/membership.ts';
import { createKit, type TestMember, type TestUser } from '../testing/kit.ts';
import { plus } from './time.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const view = async (viewer: TestMember, subject: TestMember) =>
  ctx.access.locationView(await viewer.me(), await subject.me());
const enter = (user: TestUser, { familyId }: TestMember, role: 'adult' | 'caregiver' = 'adult') =>
  join(ctx, { familyId, userId: user.id, displayName: user.name, phone: null, role, mode: 'precise' });
const sees = async (viewer: { id: string; familyId: string }, subject: TestMember) => {
  const everybody = await ctx.access.family(viewer.familyId);
  const me = everybody.find((member) => member.id === viewer.id);
  if (!me) throw new Error('not in this family');
  return ctx.access.locationView(me, await subject.me());
};

describe('somebody new', () => {
  test('is seen as they choose, and sees the others as carefully as they are with anybody else', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    await can.share([mehmet], { mode: 'approximate' });
    await mehmet.share([ayse], { mode: 'off' });
    const elif = await enter(await kit.user('Elif'), ayse);
    expect(await sees(elif, ayse)).toBe('precise');
    expect(await sees(elif, can)).toBe('approximate');
    expect(await sees(elif, mehmet)).toBe('none');
  });

  test('is seen by nobody as a caregiver sees anybody: they start without seeing where people are', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const nurse = await enter(await kit.user('Elif'), ayse, 'caregiver');
    expect(await sees(nurse, ayse)).toBe('none');
    expect(await sees(nurse, can)).toBe('none');

    // Being careful with a caregiver says nothing about the next adult.
    const kemal = await enter(await kit.user('Kemal'), ayse);
    expect(await sees(kemal, can)).toBe('precise');
  });
});

describe('sharing', () => {
  test('that is switched off for a while comes back by itself, and the screens hear about both', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const until = new Date(clock.now().getTime() + 3_600_000);
    await can.share([ayse], { temp: { mode: 'off', until } });
    expect(await view(ayse, can)).toBe('none');
    kit.clear();
    await clock.advance('1h');
    expect(await view(ayse, can)).toBe('precise');
    expect(kit.events(ayse, 'share.changed')).toHaveLength(1);
  });

  test('a grant opens the exact view for as long as it lasts and not a second longer', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', can: 'child' },
    });
    await can.share([ayse, mehmet], { mode: 'off' });
    const until = new Date(clock.now().getTime() + 600_000);
    await ctx.grants.give({ subjectId: can.id, viewerIds: [ayse.id], reason: 'trip:1', until });
    expect(await view(ayse, can)).toBe('precise');
    expect(await view(mehmet, can)).toBe('none');
    await clock.advance('10m');
    expect(await view(ayse, can)).toBe('none');
  });

  test('a grant that was over earlier than known takes back what came after, unless it was seen anyway', async () => {
    const { ayse, mehmet, elif, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', elif: 'adult', can: 'child' },
    });
    // Mehmet sees Can anyway, Elif only roughly, Ayşe not at all.
    await can.share([ayse], { mode: 'off' });
    await can.share([elif], { mode: 'approximate' });
    const reason = 'trip:1';
    const viewerIds = [ayse.id, mehmet.id, elif.id];
    await ctx.grants.give({ subjectId: can.id, viewerIds, reason, until: plus(clock.now(), '2h') });
    const start = clock.now();
    for (let i = 0; i < 6; i += 1) {
      await can.phone.at({ lat: 41 + i / 100, lng: 29 });
      await clock.advance('5m');
    }
    const minutes = async (viewer: TestMember) => {
      const trail = await ctx.positions.trail(await viewer.me(), await can.me(), start, clock.now());
      return trail.map(({ at }) => (at.getTime() - start.getTime()) / 60_000);
    };
    expect(await minutes(ayse)).toEqual([0, 5, 10, 15, 20, 25]);

    kit.clear();
    await ctx.grants.end(can.id, reason, plus(start, '12m'));
    await kit.settle();
    expect(await minutes(ayse)).toEqual([0, 5, 10]);
    expect(await minutes(elif)).toEqual([0, 5, 10]);
    expect(await minutes(mehmet)).toEqual([0, 5, 10, 15, 20, 25]);
    expect(await minutes(can)).toEqual([0, 5, 10, 15, 20, 25]);
    expect(await view(ayse, can)).toBe('none');
    expect(await view(elif, can)).toBe('approximate');
    expect(kit.events(ayse, 'share.changed')).toHaveLength(1);

    // What arrives still later is judged by the same end.
    const late = { accuracy: 10, speed: null, heading: null, altitude: null, mock: false };
    await can.phone.post('/locations', {
      points: [7, 17].map((minute) => ({
        ...late,
        at: plus(start, `${minute}m`),
        lat: 41,
        lng: 29,
        motion: 'still',
        source: 'moving',
      })),
      battery: null,
    });
    expect(await minutes(ayse)).toEqual([0, 5, 7, 10]);
  });
});

test('somebody of another family does not exist', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const { can } = await kit.family({ members: { nermin: 'owner', can: 'child' } });
  await expect(view(ayse, can)).rejects.toMatchObject({ code: 'not_found' });
  const [me, subject] = [await ayse.me(), await can.me()];
  await can.phone.at({ lat: 41, lng: 29 });
  expect((await ctx.positions.current(me, [subject])).items).toEqual([]);
  expect((await ctx.presence.of(me, [subject])).size).toBe(0);
});
