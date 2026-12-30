import { describe, expect, test } from 'vitest';
import { createKit, type TestMember } from '../testing/kit.ts';

const kit = await createKit();
const { ctx, clock } = kit;

const CLINIC = { lat: 41.0, lng: 29.0 };
const HOME = { lat: 41.05, lng: 29.05 };
const seen = async (viewer: TestMember, subject: TestMember) =>
  ctx.positions.current(await viewer.me(), [await subject.me()]);
const trail = async (viewer: TestMember, subject: TestMember) => {
  const end = new Date(clock.now().getTime() + 1);
  return ctx.positions.trail(await viewer.me(), await subject.me(), new Date(0), end);
};

describe('a phone at rest', () => {
  test('is where it was for as long as it is heard, and no longer', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.phone.at(HOME);
    for (let i = 0; i < 4; i++) {
      await clock.advance('15m');
      await can.phone.beat();
    }
    const [now] = (await seen(ayse, can)).items;
    expect(now?.point).toMatchObject({ ...HOME, at: clock.now(), motion: 'still' });
    expect(await trail(ayse, can)).toHaveLength(5);
    await clock.advance('3h');
    await can.phone.beat();
    expect(await trail(ayse, can)).toHaveLength(5);
  });

  test('that nobody could see for a while may be somewhere else now, and nobody learns where it had been', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'adult' },
    });
    await can.share([mehmet], { mode: 'off' });
    await can.phone.at(CLINIC);
    await can.share([ayse], { mode: 'off' });
    await clock.advance('30m');
    await can.share([mehmet], { mode: 'precise' });
    await clock.advance('1s');
    await can.phone.beat();
    expect(await seen(mehmet, can)).toMatchObject({ items: [], hidden: [{ reason: 'no_data' }] });

    await can.phone.at(HOME);
    await clock.advance('15m');
    await can.phone.beat();
    expect((await seen(mehmet, can)).items[0]?.point).toMatchObject({ ...HOME, at: clock.now() });
    expect(await trail(mehmet, can)).toHaveLength(2);
    expect(await trail(ayse, can)).toMatchObject([CLINIC]);
  });
});
