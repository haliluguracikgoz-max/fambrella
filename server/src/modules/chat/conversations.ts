import { and, desc, eq, gt, inArray, isNotNull, lte, ne, or, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import { askedBy } from '../../core/asking.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { conversationMembers as seats, conversations, messages } from '../../db/schema/index.ts';
import { advance, fetched } from './marks.ts';
import { tagOf } from './phones.ts';
import type { Conversation, ConversationChange } from './shapes.ts';
import {
  directId,
  enter,
  isWritable,
  look,
  newest,
  toMessage,
  unreadHere,
  visible,
  type View,
} from './view.ts';

/** The names behind old messages, for whoever could still see them. */
async function formerPeople(ctx: Ctx, view: View): Promise<Conversation['former']> {
  let gone = view.people.filter((person) => !person.active);
  if (gone.length > 0 && view.row.kind === 'family') {
    const ids = gone.map((person) => person.id);
    const authors = await ctx.db
      .selectDistinct({ id: messages.fromId })
      .from(messages)
      .where(and(visible(view), inArray(messages.fromId, ids)));
    gone = gone.filter((person) => authors.some((author) => author.id === person.id));
  }
  return gone.map(({ id, displayName, colorIndex }) => ({ id, displayName, colorIndex }));
}

async function toConversation(ctx: Ctx, me: Member, view: View): Promise<Conversation> {
  const { row, mine, people } = view;
  const last = await newest(ctx, view);
  const isBlocked = mine.blockedAt !== null;
  const count = await unreadHere(ctx, row.id, mine);
  return {
    id: row.id,
    kind: row.kind,
    memberIds: people.filter((person) => row.kind === 'direct' || person.active).map((person) => person.id),
    former: await formerPeople(ctx, view),
    last: last ? toMessage(view, last) : null,
    unread: isBlocked ? 0 : count,
    muted: mine.muted,
    blocked: isBlocked,
    writable: isWritable(view) && !me.suspended,
    notice: me.suspended ? ctx.t(me, 'common.suspended') : null,
  };
}

/**
 * The family first, then the private ones, the newest at the top. One that somebody only opened is not shown to the
 * other person before there is a message in it.
 */
export async function conversationsOf(ctx: Ctx, me: Member): Promise<Conversation[]> {
  const family = await enter(ctx, me, me.familyId);
  const mySeat = and(eq(seats.conversationId, conversations.id), eq(seats.memberId, me.id));
  const direct = await ctx.db
    .select({ row: conversations })
    .from(conversations)
    .leftJoin(seats, mySeat)
    .where(
      and(
        eq(conversations.familyId, me.familyId),
        or(eq(conversations.memberA, me.id), eq(conversations.memberB, me.id)),
        or(isNotNull(conversations.lastMessageAt), isNotNull(seats.memberId)),
      ),
    )
    .orderBy(sql`${desc(conversations.lastMessageAt)} nulls last`);
  const views = [family, ...(await Promise.all(direct.map(({ row }) => look(ctx, me, row))))];
  return Promise.all(
    views.map(async (view) => {
      await fetched(ctx, view);
      return toConversation(ctx, me, view);
    }),
  );
}

/** The private conversation with another member. There is one per pair, whoever asks first. */
export async function openDirect(ctx: Ctx, me: Member, memberId: string): Promise<Conversation> {
  if (memberId === me.id) throw new AppError('invalid_request');
  const other = await ctx.access.member(me, memberId);
  const view = await enter(ctx, me, directId(me.id, other.id));
  return toConversation(ctx, me, view);
}

export async function change(
  ctx: Ctx,
  me: Member,
  id: string,
  { muted, blocked }: ConversationChange,
): Promise<Conversation> {
  return ctx.db.transaction(async () => {
    const view = await enter(ctx, me, id, { lock: true });
    if (blocked !== undefined && view.row.kind === 'family') throw new AppError('invalid_request');
    const { mine } = view;
    if (muted !== undefined) mine.muted = muted;
    if (blocked !== undefined) mine.blockedAt = blocked ? (mine.blockedAt ?? ctx.clock.now()) : null;
    const set = { muted: mine.muted, blockedAt: mine.blockedAt };
    await ctx.db
      .insert(seats)
      .values({ conversationId: id, memberId: me.id, ...set })
      .onConflictDoUpdate({ target: [seats.conversationId, seats.memberId], set });
    if (blocked) await ctx.link.withdraw([me.id], tagOf(id));
    return toConversation(ctx, me, view);
  });
}

/** Everything up to this message is read. The notification goes away on all phones of the person. */
export async function markRead(ctx: Ctx, me: Member, id: string, messageId: string): Promise<void> {
  await ctx.db.transaction(async () => {
    const view = await enter(ctx, me, id);
    const [message] = await ctx.db
      .select({ sentAt: messages.sentAt })
      .from(messages)
      .where(and(visible(view), eq(messages.id, messageId)));
    if (!message) throw new AppError('not_found');
    const since = view.mine.readUpTo;
    if (!(await advance(ctx, view, message.sentAt, 'read'))) return;
    // One's own messages never made a notification.
    const [heard] = await ctx.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          visible(view),
          ne(messages.fromId, me.id),
          lte(messages.sentAt, message.sentAt),
          since === null ? undefined : gt(messages.sentAt, since),
        ),
      )
      .limit(1);
    if (!heard || (await unreadHere(ctx, id, view.mine)) > 0) return;
    // During a silent SOS their other devices must not notice that somebody reads here.
    const isHeld = (await ctx.emergencies.heldFrom(me.userId)).size > 0;
    const onlyDevice = isHeld ? askedBy()?.deviceId : undefined;
    await ctx.link.withdraw([me.id], tagOf(id), { onlyDevice });
  });
}

/** Whoever leaves keeps no notification with words of the family on the phone. */
export async function forgetNotifications(ctx: Ctx, familyId: string, memberId: string): Promise<void> {
  const rows = await ctx.db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.familyId, familyId),
        or(
          eq(conversations.kind, 'family'),
          eq(conversations.memberA, memberId),
          eq(conversations.memberB, memberId),
        ),
      ),
    );
  for (const { id } of rows) await ctx.link.withdraw([memberId], tagOf(id));
}
