import { createHash } from 'node:crypto';
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import {
  conversationMembers as seats,
  conversations,
  members,
  messages,
  type ConversationRow,
  type MessageRow,
} from '../../db/schema/index.ts';
import type { Message } from './shapes.ts';

/** Somebody who is or was in a conversation, and how far they are in it. */
export interface Person {
  id: string;
  userId: string | null;
  displayName: string;
  colorIndex: number;
  active: boolean;
  joinedAt: Date;
  deliveredUpTo: Date | null;
  readUpTo: Date | null;
  muted: boolean;
  blockedAt: Date | null;
}

/** A conversation as one of the people in it has it. */
export interface View {
  row: ConversationRow;
  mine: Person;
  /** Everybody, `mine` included, and also those who have left. */
  people: Person[];
}

/** The id of the conversation of two members, as in RFC 9562, version 5. The app makes the same one. */
export function directId(familyId: string, one: string, other: string): string {
  const [a = '', b = ''] = [one, other].sort();
  const hash = createHash('sha1')
    .update(Buffer.from(familyId.replaceAll('-', ''), 'hex'))
    .update(`${a}:${b}`)
    .digest()
    .subarray(0, 16);
  hash.writeUInt8((hash.readUInt8(6) & 0x0f) | 0x50, 6);
  hash.writeUInt8((hash.readUInt8(8) & 0x3f) | 0x80, 8);
  return hash.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

async function peopleIn(ctx: Ctx, row: ConversationRow): Promise<Person[]> {
  const pair = [row.memberA, row.memberB].filter((id) => id !== null);
  const rows = await ctx.db
    .select({
      id: members.id,
      userId: members.userId,
      displayName: members.displayName,
      colorIndex: members.colorIndex,
      status: members.status,
      joinedAt: members.joinedAt,
      deliveredUpTo: seats.deliveredUpTo,
      readUpTo: seats.readUpTo,
      muted: seats.muted,
      blockedAt: seats.blockedAt,
    })
    .from(members)
    .leftJoin(seats, and(eq(seats.memberId, members.id), eq(seats.conversationId, row.id)))
    .where(
      row.kind === 'direct'
        ? inArray(members.id, pair)
        : and(eq(members.familyId, row.familyId), ne(members.status, 'invited')),
    )
    .orderBy(asc(members.joinedAt), asc(members.id));
  return rows.map(({ status, joinedAt, muted, ...person }) => ({
    ...person,
    active: status === 'active',
    joinedAt: joinedAt ?? new Date(0),
    muted: muted ?? false,
  }));
}

export async function look(ctx: Ctx, me: Member, row: ConversationRow): Promise<View> {
  const people = await peopleIn(ctx, row);
  const mine = people.find((person) => person.id === me.id);
  if (!mine) throw new AppError('not_found');
  return { row, mine, people };
}

/**
 * The conversation with this id, for somebody who is in it. For everybody else there is none. With `lock` others who
 * write or change something in it wait until this transaction is over.
 */
export async function enter(ctx: Ctx, me: Member, id: string, { lock = false } = {}): Promise<View> {
  const find = async () => {
    const query = ctx.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.familyId, me.familyId)));
    return (lock ? await query.for('update') : await query)[0];
  };
  let row = await find();
  // The one of the family exists from the moment somebody asks for it.
  if (!row && id === me.familyId) {
    const family = { id, familyId: id, kind: 'family' as const, createdAt: ctx.clock.now() };
    await ctx.db.insert(conversations).values(family).onConflictDoNothing();
    row = await find();
  }
  if (!row) throw new AppError('not_found');
  return look(ctx, me, row);
}

/** What was written before somebody joined is not for them. */
export const visible = ({ row, mine }: View) =>
  and(eq(messages.conversationId, row.id), gte(messages.sentAt, mine.joinedAt));

export async function newest(ctx: Ctx, view: View, only?: SQL): Promise<MessageRow | undefined> {
  const [row] = await ctx.db
    .select()
    .from(messages)
    .where(and(visible(view), only))
    .orderBy(desc(messages.sentAt))
    .limit(1);
  return row;
}

/** Nobody can write any more to somebody who has left, nor when one of the two has blocked the other. */
export const isWritable = ({ row, people }: View) =>
  row.kind === 'family' || people.every((person) => person.active && person.blockedAt === null);

/** How many messages each of these members has not read. Those without any are missing. */
export async function unread(
  ctx: Ctx,
  conversationId: string,
  memberIds: string[],
): Promise<Map<string, number>> {
  if (memberIds.length === 0) return new Map();
  const rows = await ctx.db
    .select({ id: members.id, count: count() })
    .from(members)
    .leftJoin(seats, and(eq(seats.memberId, members.id), eq(seats.conversationId, conversationId)))
    .innerJoin(
      messages,
      and(
        eq(messages.conversationId, conversationId),
        ne(messages.fromId, members.id),
        isNull(messages.deletedAt),
        gte(messages.sentAt, members.joinedAt),
        or(isNull(seats.readUpTo), gt(messages.sentAt, seats.readUpTo)),
      ),
    )
    .where(inArray(members.id, memberIds))
    .groupBy(members.id);
  return new Map(rows.map((row) => [row.id, row.count]));
}

/** Who has got, or read, this message. Without its author, who has it anyway. */
const passed = (view: View, row: MessageRow, mark: 'deliveredUpTo' | 'readUpTo'): string[] =>
  view.people
    .filter((person) => {
      const upTo = person[mark];
      return upTo !== null && upTo >= row.sentAt && person.joinedAt <= row.sentAt && person.id !== row.fromId;
    })
    .map((person) => person.id);

export const toMessage = (view: View, row: MessageRow): Message => ({
  id: row.id,
  conversationId: row.conversationId,
  fromId: row.fromId,
  kind: row.kind,
  body: row.body,
  voice: row.voiceMs === null ? null : { mediaId: row.mediaId, ms: row.voiceMs, wave: row.voiceWave ?? [] },
  at: row.sentAt,
  deletedAt: row.deletedAt,
  deliveredTo: passed(view, row, 'deliveredUpTo'),
  readBy: passed(view, row, 'readUpTo'),
});

/**
 * Everything up to this moment has reached the phone of `mine`, or was read. Marks only move forward, and the others
 * hear of it only when one really moved. True when it did. Whoever has blocked somebody gives them no sign any more.
 */
export async function advance(ctx: Ctx, view: View, upTo: Date, how: 'delivered' | 'read'): Promise<boolean> {
  const { row, mine, people } = view;
  const isKnown = (mark: Date | null) => mark !== null && mark >= upTo;
  if (mine.blockedAt !== null) return false;
  if (isKnown(mine.deliveredUpTo) && (how === 'delivered' || isKnown(mine.readUpTo))) return false;
  const [seat] = await ctx.db
    .insert(seats)
    .values({
      conversationId: row.id,
      memberId: mine.id,
      deliveredUpTo: upTo,
      readUpTo: how === 'read' ? upTo : null,
    })
    .onConflictDoUpdate({
      target: [seats.conversationId, seats.memberId],
      set: {
        deliveredUpTo: sql`greatest(${seats.deliveredUpTo}, excluded.delivered_up_to)`,
        readUpTo: sql`greatest(${seats.readUpTo}, excluded.read_up_to)`,
      },
    })
    .returning({ deliveredUpTo: seats.deliveredUpTo, readUpTo: seats.readUpTo });
  if (!seat) return false;
  Object.assign(mine, seat);
  // Not to somebody who came later: for them there was nothing before.
  const concerned = people.filter((person) => person.active && person.joinedAt <= upTo);
  ctx.ws.toMembers(
    concerned.map((person) => person.id),
    {
      type: 'chat.status',
      familyId: row.familyId,
      data: { conversationId: row.id, memberId: mine.id, ...seat },
    },
  );
  return true;
}

/** The app has just fetched everything, also when the phone has not confirmed it yet. */
export async function fetched(ctx: Ctx, view: View): Promise<void> {
  const theirs = await newest(ctx, view, ne(messages.fromId, view.mine.id));
  if (theirs) await advance(ctx, view, theirs.sentAt, 'delivered');
}
