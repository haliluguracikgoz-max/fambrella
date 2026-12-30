import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { members, type Role } from '../../db/schema/index.ts';
import type { Client, Json } from '../../testing/client.ts';
import type { Kit, TestMember, TestUser } from '../../testing/kit.ts';
import { join } from '../families/membership.ts';

/** Helpers for the stories of this module. */

export const text = (body: string, id: string = randomUUID()) => ({ id, kind: 'text', body });

export const say = (who: Client, conversationId: string, body: string): Promise<Json> =>
  Promise.resolve(who.post(`/conversations/${conversationId}/messages`, text(body)));

/** What somebody reads on the screen, oldest first. */
export async function read(who: Client, conversationId: string): Promise<(string | null)[]> {
  const { items } = await who.get(`/conversations/${conversationId}/messages`);
  return items.map((message: Json) => message.body).toReversed();
}

export async function conversation(who: Client, id: string): Promise<Json> {
  const { items } = await who.get('/conversations');
  return items.find((one: Json) => one.id === id);
}

export const openWith = async (who: Client, other: { id: string }): Promise<string> =>
  (await who.post('/conversations', { memberId: other.id })).id;

/** Somebody who comes to a family that already has a history. */
export async function joinLater(
  kit: Kit,
  familyId: string,
  name: string,
  { role = 'adult', user }: { role?: Role; user?: TestUser } = {},
): Promise<Client & { id: string; user: TestUser }> {
  const person = user ?? (await kit.user(name));
  const { id } = await join(kit.ctx, {
    familyId,
    userId: person.id,
    displayName: name,
    role,
    shareWith: 'all',
    mode: 'precise',
  });
  await kit.settle();
  const at = (path: string) => `/families/${familyId}${path}`;
  return {
    id,
    user: person,
    get: (path, query) => person.get(at(path), query),
    post: (path, body) => person.post(at(path), body),
    put: (path, body) => person.put(at(path), body),
    patch: (path, body) => person.patch(at(path), body),
    delete: (path, body) => person.delete(at(path), body),
  };
}

export async function leave(kit: Kit, { id, familyId, userId }: TestMember): Promise<void> {
  await kit.ctx.db
    .update(members)
    .set({ status: 'left', leftAt: kit.ctx.clock.now() })
    .where(eq(members.id, id));
  await kit.ctx.bus.emit('member.left', { familyId, memberId: id, userId });
  await kit.settle();
}
