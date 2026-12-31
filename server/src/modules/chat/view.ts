import { and, asc, count, desc, eq, gt, gte, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import { namedId } from '../../core/crypto.ts';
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
  mine: Person & { userId: string };
  /** Everybody, `mine` included, and also those who have left. With the marks that `mine` may see. */
  people: Person[];
}

/** All that a message needs of it. */
export type People = Pick<View, 'row' | 'people'>;

/** The namespace of `directId`. It never changes, the app has the same one. */
const PAIRS = '5b0f6c0e-7d3a-4c1e-9a52-c8f1d6e4b793';

/**
 * The id of the conversation of two members: a UUID of version 5 (RFC 9562) over "smaller:larger". The app makes it as
 * well, so that somebody without internet can already write to a person for the first time.
 */
export function directId(one: string, other: string): string {
  const [a = '', b = ''] = [one, other].sort();
  return namedId(PAIRS, `${a}:${b}`);
}

/** Everybody who is or was in a conversation, as the member with the id `viewerId` may see them. */
export async function peopleIn(ctx: Ctx, row: ConversationRow, viewerId: string): Promise<Person[]> {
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
      heldAt: seats.heldAt,
      heldDeliveredUpTo: seats.heldDeliveredUpTo,
      heldReadUpTo: seats.heldReadUpTo,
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
  const isHeldFrom = async (person: { id: string; userId: string }) =>
    person.id === viewerId
      ? ctx.emergencies.isAway(person.userId)
      : (await ctx.emergencies.cutOff(person.userId)).has(viewerId);
  return Promise.all(
    rows.map(async ({ status, joinedAt, muted, heldAt, heldDeliveredUpTo, heldReadUpTo, ...person }) => {
      const { id, userId } = person;
      const isHeld = heldAt !== null && userId !== null && (await isHeldFrom({ id, userId }));
      return {
        ...person,
        ...(isHeld && { deliveredUpTo: heldDeliveredUpTo, readUpTo: heldReadUpTo }),
        active: status === 'active',
        joinedAt: joinedAt ?? new Date(0),
        muted: muted ?? false,
      };
    }),
  );
}

export async function look(ctx: Ctx, me: Member, row: ConversationRow): Promise<View> {
  const people = await peopleIn(ctx, row, me.id);
  const mine = people.find((person) => person.id === me.id);
  if (!mine) throw new AppError('not_found');
  return { row, mine: Object.assign(mine, { userId: me.userId }), people };
}

/** The one of the family and that of every two members exist from the moment somebody asks for them. */
async function begin(ctx: Ctx, { id: myId, familyId }: Member, id: string): Promise<boolean> {
  const row = { id, familyId, createdAt: ctx.clock.now() };
  const add = async (values: typeof conversations.$inferInsert) => {
    await ctx.db.insert(conversations).values(values).onConflictDoNothing();
    return true;
  };
  if (id === familyId) return add({ ...row, kind: 'family' });
  const other = (await ctx.access.family(familyId)).find((one) => directId(one.id, myId) === id);
  if (!other || other.id === myId) return false;
  const [memberA, memberB] = [myId, other.id].sort();
  return add({ ...row, kind: 'direct', memberA, memberB });
}

/**
 * The conversation with this id, for somebody who is in it. For everybody else there is none. With `lock` others who
 * write or change something in it wait until this transaction is over. A mark does not wait: it only needs the
 * conversation to exist, and a stronger lock would let the two wait for each other.
 */
export async function enter(ctx: Ctx, me: Member, id: string, { lock = false } = {}): Promise<View> {
  const find = async () => {
    const query = ctx.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.familyId, me.familyId)));
    return (lock ? await query.for('no key update') : await query)[0];
  };
  let row = await find();
  if (!row && (await begin(ctx, me, id))) row = await find();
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

/** How many messages each of these members has not read, as all their devices may know. Those without any are missing. */
export async function unread(
  ctx: Ctx,
  conversationId: string,
  memberIds: string[],
): Promise<Map<string, number>> {
  const held = sql<Date | null>`case when ${seats.heldAt} is null then ${seats.readUpTo} else ${seats.heldReadUpTo} end`;
  return countUnread(ctx, conversationId, memberIds, held);
}
/** The same for one of them, as the device may know it that asks. */
export async function unreadHere(ctx: Ctx, conversationId: string, me: View['mine']): Promise<number> {
  const isAway = await ctx.emergencies.isAway(me.userId);
  const found = isAway
    ? await unread(ctx, conversationId, [me.id])
    : await countUnread(ctx, conversationId, [me.id], seats.readUpTo);
  return found.get(me.id) ?? 0;
}

async function countUnread(
  ctx: Ctx,
  conversationId: string,
  memberIds: string[],
  readUpTo: typeof seats.readUpTo | SQL<Date | null>,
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
        or(isNull(readUpTo), gt(messages.sentAt, readUpTo)),
      ),
    )
    .where(inArray(members.id, memberIds))
    .groupBy(members.id);
  return new Map(rows.map((row) => [row.id, row.count]));
}

/** Who has got, or read, this message. Without its author, who has it anyway. Of a deleted one nobody has anything. */
const passed = (view: People, row: MessageRow, mark: 'deliveredUpTo' | 'readUpTo'): string[] =>
  (row.deletedAt === null ? view.people : [])
    .filter((person) => {
      const upTo = person[mark];
      return upTo !== null && upTo >= row.sentAt && person.joinedAt <= row.sentAt && person.id !== row.fromId;
    })
    .map((person) => person.id);

export const toMessage = (view: People, row: MessageRow): Message => ({
  id: row.id,
  conversationId: row.conversationId,
  fromId: row.fromId,
  kind: row.kind,
  body: row.body,
  voice: row.voiceMs === null ? null : { mediaId: row.mediaId, ms: row.voiceMs, wave: row.voiceWave ?? [] },
  at: row.sentAt,
  deletedAt: row.deletedAt,
  removed: row.removed,
  deliveredTo: passed(view, row, 'deliveredUpTo'),
  readBy: passed(view, row, 'readUpTo'),
});
