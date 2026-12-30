import { describe, expect, test } from 'vitest';
import { join } from '../modules/families/membership.ts';
import { createKit, type TestMember, type TestUser } from '../testing/kit.ts';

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
