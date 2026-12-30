import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { conversationMembers, conversations } from '../../db/schema/index.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { blockedBy } from './blocks.ts';
import { change } from './conversations.ts';
import { advance } from './marks.ts';
import { conversation, say } from './testing.ts';
import { directId, enter } from './view.ts';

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

test.each([
  { when: 'just before', isBlockedYet: false },
  { when: 'just after', isBlockedYet: true },
])('a phone says that it has the message $when its owner blocks the sender', async ({ isBlockedYet }) => {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
  await ayse.phone.offline();
  const id = directId(ayse.id, mehmet.id);
  const message = await say(mehmet, id, 'Aç şunu');
  const me = await ayse.me();
  const view = await enter(kit.ctx, me, id);
  kit.clear();

  // The two meet: one of them has begun and is not stored yet when the other one comes.
  const meet = Promise.withResolvers<void>();
  const mark = meet.promise.then(() => advance(kit.ctx, view, new Date(message.at), 'delivered'));
  await kit.ctx.db.transaction(async () => {
    await enter(kit.ctx, me, id, { lock: true });
    if (isBlockedYet) await change(kit.ctx, me, id, { blocked: true });
    meet.resolve();
    await sleep(200);
    if (!isBlockedYet) await change(kit.ctx, me, id, { blocked: true });
  });

  expect(await mark).toBe(!isBlockedYet);
  // Mehmet gets no sign any more once he is blocked.
  expect(kit.events(mehmet, 'chat.status')).toHaveLength(isBlockedYet ? 0 : 1);
  expect((await conversation(mehmet, id)).last.deliveredTo).toEqual(isBlockedYet ? [] : [ayse.id]);
  expect(await conversation(ayse, id)).toMatchObject({ blocked: true });
});
