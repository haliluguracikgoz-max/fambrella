import { expect, test } from 'vitest';
import type { Point } from '../../core/shapes.ts';
import { places } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { whereIs, whereText } from './where.ts';

const kit = await createKit();
const HOME = { lat: 40.9789, lng: 29.035 };
const north = (metres: number) => ({ lat: HOME.lat + metres / 111_195, lng: HOME.lng });

test('where somebody is, in the words of the reader', async () => {
  const { ayse, john } = await kit.family({
    members: { ayse: 'owner', john: { role: 'adult', lang: 'en' } },
  });
  const { familyId } = ayse;
  const readers = [await ayse.me(), await john.me()];
  const say = async (point: Point | null) => {
    const where = whereText(await whereIs(kit.ctx, familyId, point));
    return readers.map((reader) => where && kit.ctx.t(reader, where.key, where.params));
  };
  // Nobody has added a place yet, so there is nothing to measure from.
  expect(await say(HOME)).toEqual([null, null]);

  const at = { createdAt: kit.clock.now(), updatedAt: kit.clock.now() };
  await kit.ctx.db.insert(places).values([
    { familyId, name: 'Ev', kind: 'home', ...HOME, radiusM: 100, ...at },
    { familyId, name: 'Okul', kind: 'school', ...north(1200), radiusM: 150, ...at },
  ]);
  expect(await say(null)).toEqual([null, null]);
  expect(await say(north(60))).toEqual(['Ev', 'Ev']);
  expect(await say(north(1100))).toEqual(['Okul', 'Okul']);
  expect(await say(north(384))).toEqual(['Evden 380 m', '380 m from home']);
  // Never "1.000 m".
  expect(await say(north(996))).toEqual(['Evden 1 km', '1 km from home']);
  expect(await say(north(2449))).toEqual(['Evden 2,4 km', '2.4 km from home']);
  expect(await say(north(352_600))).toEqual(['Evden 353 km', '353 km from home']);
});
