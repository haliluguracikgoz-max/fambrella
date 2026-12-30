import { expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';

const kit = await createKit();

// An example to start from. Replace it with stories about this module.
test('checkins: a family to work with', async () => {
  const { ayse, nermin } = await kit.family({ members: { ayse: 'owner', nermin: 'elder' } });
  const state = await nermin.get('/');
  expect(state.me).toBe(nermin.id);
  expect(state.members.map((member: { id: string }) => member.id)).toEqual([ayse.id, nermin.id]);
});
