import { and, eq, inArray, isNotNull, ne, sql, type SQL } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import {
  conversationMembers as seats,
  conversations,
  members,
  messages,
  type ConversationRow,
} from '../../db/schema/index.ts';
import { cutOff } from './cutOff.ts';
import { newest, peopleIn, type Person, type View } from './view.ts';

interface Marks {
  memberId: string;
  deliveredUpTo: Date | null;
  readUpTo: Date | null;
}
const marks = {
  memberId: seats.memberId,
  deliveredUpTo: seats.deliveredUpTo,
  readUpTo: seats.readUpTo,
};

/** Not to somebody who came after `moment`: for them there was nothing before. */
function tell(ctx: Ctx, row: ConversationRow, now: Marks, people: Person[], moment: Date): void {
  const concerned = people.filter((person) => person.active && person.joinedAt <= moment);
  ctx.ws.toMembers(
    concerned.map((person) => person.id),
    { type: 'chat.status', familyId: row.familyId, data: { conversationId: row.id, ...now } },
  );
}

/**
 * Everything up to this moment has reached the phone of `mine`, or was read. Marks only move forward, and the others
 * hear of it only when one really moved. True when it did. Whoever has blocked somebody gives them no sign any more.
 */
export async function advance(ctx: Ctx, view: View, upTo: Date, how: 'delivered' | 'read'): Promise<boolean> {
  const { row, mine, people } = view;
  const isKnown = (mark: Date | null) => mark !== null && mark >= upTo;
  if (mine.blockedAt !== null) return false;
  if (isKnown(mine.deliveredUpTo) && (how === 'delivered' || isKnown(mine.readUpTo))) return false;

  // Whoever is left out of a silent SOS goes on seeing the marks as they were before the first of them moved.
  const leftOut = await cutOff(ctx, mine.userId);
  const held = (kept: SQL) => (leftOut.size > 0 ? kept : null);
  const [seat] = await ctx.db
    .insert(seats)
    .values({
      conversationId: row.id,
      memberId: mine.id,
      deliveredUpTo: upTo,
      readUpTo: how === 'read' ? upTo : null,
      heldAt: leftOut.size > 0 ? ctx.clock.now() : null,
    })
    .onConflictDoUpdate({
      target: [seats.conversationId, seats.memberId],
      set: {
        deliveredUpTo: sql`greatest(${seats.deliveredUpTo}, excluded.delivered_up_to)`,
        readUpTo: sql`greatest(${seats.readUpTo}, excluded.read_up_to)`,
        heldAt: held(sql`coalesce(${seats.heldAt}, excluded.held_at)`),
        heldDeliveredUpTo: held(
          sql`case when ${seats.heldAt} is null then ${seats.deliveredUpTo} else ${seats.heldDeliveredUpTo} end`,
        ),
        heldReadUpTo: held(
          sql`case when ${seats.heldAt} is null then ${seats.readUpTo} else ${seats.heldReadUpTo} end`,
        ),
      },
    })
    .returning(marks);
  if (!seat) return false;
  mine.deliveredUpTo = seat.deliveredUpTo;
  mine.readUpTo = seat.readUpTo;
  tell(
    ctx,
    row,
    seat,
    people.filter((person) => !leftOut.has(person.id)),
    upTo,
  );
  return true;
}

/** The app has just fetched everything, also when the phone has not confirmed it yet. */
export async function fetched(ctx: Ctx, view: View): Promise<void> {
  const theirs = await newest(ctx, view, ne(messages.fromId, view.mine.id));
  if (theirs) await advance(ctx, view, theirs.sentAt, 'delivered');
}

/** The silent SOS is over, or it is loud now: the phone has its connection back, and the marks come at this moment. */
export async function letGo(ctx: Ctx, userId: string): Promise<void> {
  if ((await cutOff(ctx, userId)).size > 0) return;
  const themselves = ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
  const released = await ctx.db
    .update(seats)
    .set({ heldAt: null, heldDeliveredUpTo: null, heldReadUpTo: null })
    .where(and(isNotNull(seats.heldAt), inArray(seats.memberId, themselves)))
    .returning({ conversationId: seats.conversationId, ...marks });
  for (const { conversationId, ...now } of released) {
    const [row] = await ctx.db.select().from(conversations).where(eq(conversations.id, conversationId));
    if (!row || !now.deliveredUpTo) continue;
    tell(ctx, row, now, await peopleIn(ctx, row, now.memberId), now.deliveredUpTo);
  }
}
