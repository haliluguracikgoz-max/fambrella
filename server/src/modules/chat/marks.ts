import { and, eq, gte, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Ctx } from '../../core/ctx.ts';
import { allBut, onlyOn } from '../../core/readers.ts';
import {
  conversationMembers as seats,
  conversations,
  members,
  messages,
  type ConversationRow,
} from '../../db/schema/index.ts';
import { newest, peopleIn, type Person, type View } from './view.ts';

interface Marks {
  memberId: string;
  deliveredUpTo: Date | null;
  readUpTo: Date | null;
}
const say = (ctx: Ctx, row: ConversationRow, now: Marks, readers: string[]): void =>
  ctx.ws.toMembers(readers, {
    type: 'chat.status',
    familyId: row.familyId,
    data: { conversationId: row.id, ...now },
  });
/** Not to somebody who came after `moment`: for them there was nothing before. */
const concerned = (people: Person[], moment: Date): string[] =>
  people.filter((person) => person.active && person.joinedAt <= moment).map((person) => person.id);

/**
 * Everything up to this moment has reached the phone of `mine`, or was read. Marks only move forward, and the others
 * hear of it only when one really moved. True when it did. Whoever has blocked somebody gives them no sign any more.
 *
 * Whoever is left out of a silent SOS, and every device of the person but the one that called, goes on seeing the marks
 * as they were before that phone moved them. What such another device moves they all see at once, as on any other day.
 */
export async function advance(ctx: Ctx, view: View, upTo: Date, how: 'delivered' | 'read'): Promise<boolean> {
  const { row, mine, people } = view;
  const isKnown = (mark: Date | null) => mark !== null && mark >= upTo;
  if (mine.blockedAt !== null) return false;
  if (isKnown(mine.deliveredUpTo) && (how === 'delivered' || isKnown(mine.readUpTo))) return false;

  const leftOut = await ctx.emergencies.cutOff(mine.userId);
  const isAway = await ctx.emergencies.isAway(mine.userId);
  const isHeld = !isAway && people.some((person) => leftOut.has(person.id));
  /** The mark as this device knows it, and whether it moves. Two devices may have the same message at the same moment. */
  const moves = (mark: AnyPgColumn, kept: AnyPgColumn, to: SQL) =>
    isAway
      ? sql`coalesce(case when ${seats.heldAt} is null then ${mark} else ${kept} end < ${to}, true)`
      : sql`coalesce(${mark} < ${to}, true)`;
  const arrives = moves(seats.deliveredUpTo, seats.heldDeliveredUpTo, sql`excluded.delivered_up_to`);
  const isRead = moves(seats.readUpTo, seats.heldReadUpTo, sql`excluded.read_up_to`);
  /** Holds back what this phone moves, or moves what is held back as well. */
  const held = (mark: AnyPgColumn, kept: AnyPgColumn, moved: SQL) =>
    isHeld
      ? sql`case when ${seats.heldAt} is null then ${mark} else ${kept} end`
      : sql`case when ${seats.heldAt} is null then null else greatest(${kept}, ${moved}) end`;
  const [seat] = await ctx.db
    .insert(seats)
    .values({
      conversationId: row.id,
      memberId: mine.id,
      deliveredUpTo: upTo,
      readUpTo: how === 'read' ? upTo : null,
      heldAt: isHeld ? ctx.clock.now() : null,
    })
    .onConflictDoUpdate({
      target: [seats.conversationId, seats.memberId],
      // They may have blocked the other one only a moment ago.
      setWhere: and(isNull(seats.blockedAt), how === 'read' ? or(arrives, isRead) : arrives),
      set: {
        deliveredUpTo: sql`greatest(${seats.deliveredUpTo}, excluded.delivered_up_to)`,
        readUpTo: sql`greatest(${seats.readUpTo}, excluded.read_up_to)`,
        heldAt: isHeld || isAway ? sql`coalesce(${seats.heldAt}, excluded.held_at)` : null,
        heldDeliveredUpTo: held(seats.deliveredUpTo, seats.heldDeliveredUpTo, sql`excluded.delivered_up_to`),
        heldReadUpTo: held(seats.readUpTo, seats.heldReadUpTo, sql`excluded.read_up_to`),
      },
    })
    .returning();
  if (!seat) return false;
  const { memberId, heldAt } = seat;
  const real = { memberId, deliveredUpTo: seat.deliveredUpTo, readUpTo: seat.readUpTo };
  const shown = heldAt
    ? { memberId, deliveredUpTo: seat.heldDeliveredUpTo, readUpTo: seat.heldReadUpTo }
    : real;
  Object.assign(mine, isAway ? shown : real);
  const readers = concerned(people, upTo);
  const caller = await ctx.emergencies.caller(mine.userId);
  if (!heldAt || !caller?.isSilent) {
    say(ctx, row, real, readers);
    return true;
  }
  const others = readers.filter((id) => id !== mine.id);
  const knowing = others.filter((id) => !leftOut.has(id));
  say(ctx, row, real, [...knowing, onlyOn(mine.id, caller.deviceId)]);
  if (isAway)
    say(ctx, row, shown, [...others.filter((id) => leftOut.has(id)), allBut(mine.id, caller.deviceId)]);
  return true;
}

/** The app has just fetched everything, also when the phone has not confirmed it yet. */
export async function fetched(ctx: Ctx, view: View): Promise<void> {
  const theirs = await newest(ctx, view, ne(messages.fromId, view.mine.id));
  if (theirs) await advance(ctx, view, theirs.sentAt, 'delivered');
}

/**
 * The silent SOS is over, or it is loud now: the phone has its connection back, and with it the messages. A phone that
 * was away cannot have read them, so what the person read meanwhile is unread again, for everybody and on their own
 * phone too, until they open the conversation once more. Only where they have written something it is known that they
 * have seen it.
 */
export async function letGo(ctx: Ctx, userId: string): Promise<void> {
  if ((await ctx.emergencies.cutOff(userId)).size > 0) return;
  await ctx.db.transaction(async (tx) => {
    const themselves = tx.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    const theirs = and(isNotNull(seats.heldAt), inArray(seats.memberId, themselves));
    const released = await tx
      .select({ seat: seats, row: conversations })
      .from(seats)
      .innerJoin(conversations, eq(conversations.id, seats.conversationId))
      .where(theirs)
      .for('no key update', { of: seats });
    await tx.update(seats).set({ heldAt: null, heldDeliveredUpTo: null, heldReadUpTo: null }).where(theirs);
    for (const { seat, row } of released) {
      const { memberId, heldAt, deliveredUpTo, heldDeliveredUpTo, heldReadUpTo } = seat;
      if (!deliveredUpTo || !heldAt) continue;
      const isTheirs = and(eq(messages.conversationId, row.id), eq(messages.fromId, memberId));
      const [written] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(and(isTheirs, gte(messages.sentAt, heldAt)))
        .limit(1);
      const readUpTo = written ? seat.readUpTo : heldReadUpTo;
      await tx
        .update(seats)
        .set({ readUpTo })
        .where(and(eq(seats.conversationId, row.id), eq(seats.memberId, memberId)));
      const people = await peopleIn(ctx, row, memberId);
      const tell = (now: Omit<Marks, 'memberId'>) =>
        say(ctx, row, { memberId, ...now }, concerned(people, deliveredUpTo));
      if (!isSame(deliveredUpTo, heldDeliveredUpTo)) tell({ deliveredUpTo, readUpTo: heldReadUpTo });
      if (!isSame(readUpTo, heldReadUpTo)) tell({ deliveredUpTo, readUpTo });
    }
  });
}

const isSame = (one: Date | null, other: Date | null) => one?.getTime() === other?.getTime();
