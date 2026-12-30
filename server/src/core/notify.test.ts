import { beforeEach, describe, expect, test } from 'vitest';
import type { FbModule } from './ctx.ts';
import { createKit } from '../testing/kit.ts';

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
