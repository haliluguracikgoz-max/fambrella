import { and, eq, isNotNull } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { conversationMembers as seats, conversations } from '../../db/schema/index.ts';

/**
 * Which of the others this member has blocked in their private conversation. Words of theirs are not shown anywhere
 * else either, such as the note of a question or the message of a siren. The question and the siren themselves come.
 */
export async function blockedBy(ctx: Ctx, memberId: string, others: string[]): Promise<Set<string>> {
  if (others.length === 0) return new Set();
  const rows = await ctx.db
    .select({ one: conversations.memberA, other: conversations.memberB })
    .from(seats)
    .innerJoin(conversations, eq(conversations.id, seats.conversationId))
    .where(and(eq(seats.memberId, memberId), isNotNull(seats.blockedAt)));
  const blocked = new Set(rows.map(({ one, other }) => (one === memberId ? other : one)));
  return new Set(others.filter((id) => blocked.has(id)));
}
