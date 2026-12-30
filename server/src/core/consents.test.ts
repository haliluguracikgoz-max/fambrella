import { beforeEach, describe, expect, test } from 'vitest';
import { createKit } from '../testing/kit.ts';

const kit = await createKit();
const { ctx, clock } = kit;

let heard: [string, boolean][] = [];
ctx.consents.onChange('health', async (userId, given) => void heard.push([userId, given]));
beforeEach(() => {
  heard = [];
});

describe('a consent', () => {
  test('is asked for until it is given, and counts from then on', async () => {
    const [ayse, can] = [await kit.user('Ayşe'), await kit.user('Can')];
    await expect(ctx.consents.require(ayse.id, 'health')).rejects.toMatchObject({
      code: 'conflict',
      details: { consent: 'health' },
    });
    await ctx.consents.set(ayse.id, 'health', { version: '1', given: true });
    await ctx.consents.require(ayse.id, 'health');
    const at = clock.now();
    expect(await ctx.consents.of(ayse.id)).toEqual({ terms: null, health: { version: '1', at } });
    expect(await ctx.consents.has([ayse.id, can.id], 'health')).toEqual(new Set([ayse.id]));
    expect(await ctx.consents.has([ayse.id, can.id], 'terms')).toEqual(new Set());
    expect(await ctx.privacy.export(ayse.id)).toMatchObject({ consents: { health: { version: '1' } } });
  });

  test('to a new text gets a new time, the same answer again does not', async () => {
    const ayse = await kit.user('Ayşe');
    const say = (version: string) => ctx.consents.set(ayse.id, 'terms', { version, given: true });
    await say('1');
    const first = clock.now();
    await clock.advance('1h');
    await say('1');
    expect((await ctx.consents.of(ayse.id)).terms).toEqual({ version: '1', at: first });
    await say('2');
    expect((await ctx.consents.of(ayse.id)).terms).toEqual({ version: '2', at: clock.now() });
  });

  test('tells who waits for it: a yes when there was none, and every no, also the very first', async () => {
    const nermin = await kit.user('Nermin');
    const say = (given: boolean, version = '1') => ctx.consents.set(nermin.id, 'health', { version, given });
    await say(false);
    expect(heard).toEqual([[nermin.id, false]]);
    await say(true);
    await say(true);
    await say(true, '2');
    expect(heard).toEqual([
      [nermin.id, false],
      [nermin.id, true],
    ]);
    await say(false);
    await say(false);
    expect(heard.slice(2)).toEqual([
      [nermin.id, false],
      [nermin.id, false],
    ]);
    expect((await ctx.consents.of(nermin.id)).health).toBeNull();
    // Another question.
    await ctx.consents.set(nermin.id, 'terms', { version: '1', given: false });
    expect(heard).toHaveLength(4);
  });

  test('is not taken back when what hangs on it could not be deleted', async () => {
    const can = await kit.user('Can');
    await ctx.consents.set(can.id, 'health', { version: '1', given: true });
    ctx.consents.onChange('health', async (userId, given) => {
      if (userId === can.id && !given) throw new Error('the medicines are locked');
    });
    await expect(ctx.consents.set(can.id, 'health', { version: '1', given: false })).rejects.toThrow(
      'locked',
    );
    expect(await ctx.consents.has([can.id], 'health')).toEqual(new Set([can.id]));
  });
});
