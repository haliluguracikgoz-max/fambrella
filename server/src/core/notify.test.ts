import { beforeEach, describe, expect, test } from 'vitest';
import type { FbModule } from './ctx.ts';
import { createKit, type TestMember } from '../testing/kit.ts';

let undone: { userId: string; value: string; deviceId: string }[] = [];
const undo: FbModule = {
  name: 'undo',
  register(_app, ctx) {
    ctx.actions.handleForPerson('test.undo', async ({ userId, payload: { value }, deviceId }) => {
      undone.push({ userId, value, deviceId });
      return { message: { key: 'common.buttonExpired' } };
    });
  },
};
const kit = await createKit({ modules: [undo] });
const { ctx, clock } = kit;
beforeEach(() => {
  undone = [];
});

const tell = async (userId: string, more: { exceptDevice?: string; once?: string } = {}) => {
  await ctx.tellPerson(userId, {
    type: 'test.note',
    channel: 'family',
    title: 'A new sign-in',
    body: 'Pixel 9',
    tag: 'sign-in',
    buttons: [
      { id: 'undo', label: { key: 'common.buttonExpired' }, action: 'test.undo', payload: { value: 'x' } },
    ],
    data: {},
    ...more,
  });
  await kit.settle();
};

describe('what concerns a person and no family', () => {
  test('reaches all their devices but the one it is about, and the open app hears of it', async () => {
    const can = await kit.user('Can');
    const [tablet, stranger] = [
      await kit.user('Can', { email: can.email, kind: 'tablet' }),
      await kit.user('Elif'),
    ];
    kit.clear();
    await tell(can.id, { exceptDevice: tablet.phone.deviceId });
    expect(kit.pushes(can)).toMatchObject([{ title: 'A new sign-in', familyId: null, memberId: null }]);
    expect(kit.pushes(tablet)).toEqual([]);
    expect(kit.pushes(stranger)).toEqual([]);
    for (const screen of [can, tablet]) {
      expect(kit.events(screen, 'notification.added')).toMatchObject([{ familyId: null }]);
    }
  });

  test('has buttons that work on each of their devices, once, and for nobody else', async () => {
    const can = await kit.user('Can');
    const elif = await kit.user('Elif');
    const tablet = await kit.user('Can', { email: can.email, kind: 'tablet' });
    kit.clear();
    await tell(can.id);
    const [push] = kit.pushes(can);
    if (!push) throw new Error('no message');
    await expect(elif.phone.press(push, 'undo')).rejects.toThrow('gone');
    expect(await tablet.phone.press(push, 'undo')).toContain('düğme');
    expect(await tablet.phone.press(push, 'undo')).toContain('düğme');
    expect(undone).toEqual([{ userId: can.id, value: 'x', deviceId: tablet.phone.deviceId }]);
    await clock.jump('25h');
    await expect(can.phone.press(push, 'undo')).rejects.toThrow('gone');
  });

  test('comes only once for the same reason, but for everybody', async () => {
    const [can, elif] = [await kit.user('Can'), await kit.user('Elif')];
    for (const { id } of [can, can, elif]) await tell(id, { once: 'welcome' });
    expect([can, elif].map((who) => kit.pushes(who).length)).toEqual([1, 1]);
  });
});

describe('a tap on it', () => {
  const tellIn = async (familyId: string, to: string[]) => {
    await ctx.notify({
      type: 'sos.test',
      familyId,
      to,
      channel: 'sos',
      title: 'x',
      body: 'x',
      tag: 'x',
      link: '/sos/1',
      buttons: [{ id: 'show', label: { key: 'common.buttonExpired' }, link: '/calendar/1?day=2' }],
      data: {},
    });
    await kit.settle();
  };
  /** As they were sent: `received` has them without the family. */
  const linksOf = ({ phone }: TestMember) =>
    phone.frames
      .filter((frame) => frame.type === 'envelope' && frame.envelope.type === 'sos.test')
      .map(({ envelope: { notify } }) => [notify.link, notify.actions[0].link]);

  test('leads into the family it is about, for whoever is in two', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    const { mehmet, can: there } = await kit.family({
      name: 'Kaya',
      members: { mehmet: 'owner', can: { role: 'child', user: can.user } },
    });
    await tellIn(ayse.familyId, [can.id]);
    await tellIn(mehmet.familyId, [there.id]);
    expect(linksOf(can)).toEqual([
      [`/sos/1?family=${ayse.familyId}`, `/calendar/1?day=2&family=${ayse.familyId}`],
      [`/sos/1?family=${mehmet.familyId}`, `/calendar/1?day=2&family=${mehmet.familyId}`],
    ]);
    expect(kit.pushes(can)).toMatchObject([ayse, mehmet].map(() => ({ notify: { link: '/sos/1' } })));
  });

  test('names no family that somebody has left, who is still told about an SOS', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'adult' } });
    await ctx.accounts.leave(await can.me(), { removed: true });
    await tellIn(ayse.familyId, [ayse.id, can.id]);
    expect(linksOf(ayse)).toEqual([
      [`/sos/1?family=${ayse.familyId}`, `/calendar/1?day=2&family=${ayse.familyId}`],
    ]);
    expect(linksOf(can)).toEqual([['/sos/1', '/calendar/1?day=2']]);
  });
});
