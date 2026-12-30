import { expect, test } from 'vitest';
import { safetySettings } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { sirenAllow } from './settings.ts';

const kit = await createKit();

test('whoever never changed it lets the whole family sound a siren', async () => {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  await kit.ctx.db
    .insert(safetySettings)
    .values({ memberId: mehmet.id, sirenAllow: 'close', updatedAt: kit.clock.now() });

  const allowed = await sirenAllow(kit.ctx, [ayse.id, mehmet.id]);
  expect(allowed).toEqual(
    new Map([
      [ayse.id, 'family'],
      [mehmet.id, 'close'],
    ]),
  );
  expect(await sirenAllow(kit.ctx, [])).toEqual(new Map());
});
