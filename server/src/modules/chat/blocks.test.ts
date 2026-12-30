import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { conversationMembers, conversations } from '../../db/schema/index.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { blockedBy } from './blocks.ts';

const kit = await createKit();

/** The private conversation of two members, blocked by the first one or only opened. */
async function talk(who: TestMember, other: TestMember, { blocked }: { blocked: boolean }) {
  const [memberA, memberB] = [who.id, other.id].sort();
  const createdAt = kit.clock.now();
  const conversationId = randomUUID();
  const { familyId } = who;
  await kit.ctx.db
    .insert(conversations)
    .values({ id: conversationId, familyId, kind: 'direct', memberA, memberB, createdAt });
  await kit.ctx.db
    .insert(conversationMembers)
    .values({ conversationId, memberId: who.id, blockedAt: blocked ? createdAt : null });
}

test('whom somebody has blocked, asked from their side only', async () => {
  const { ayse, mehmet, can, nermin } = await kit.family({
    members: { ayse: 'owner', mehmet: 'adult', can: 'child', nermin: 'elder' },
  });
  // Whichever of the two ids is the smaller one.
  await talk(ayse, mehmet, { blocked: true });
  await talk(can, ayse, { blocked: true });
  await talk(ayse, nermin, { blocked: false });
  const everybody = [ayse.id, mehmet.id, can.id, nermin.id];

  expect(await blockedBy(kit.ctx, ayse.id, everybody)).toEqual(new Set([mehmet.id]));
  expect(await blockedBy(kit.ctx, can.id, everybody)).toEqual(new Set([ayse.id]));
  // The one who was blocked learns nothing from it.
  expect(await blockedBy(kit.ctx, mehmet.id, everybody)).toEqual(new Set());
  // Only about those who were asked for.
  expect(await blockedBy(kit.ctx, ayse.id, [can.id, nermin.id])).toEqual(new Set());
  expect(await blockedBy(kit.ctx, ayse.id, [])).toEqual(new Set());
});
