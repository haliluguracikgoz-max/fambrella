import { and, desc, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { page, readCursor } from '../../core/shapes.ts';
import type { Duration } from '../../core/time.ts';
import { conversations, media, messages, type MessageRow } from '../../db/schema/index.ts';
import { fetched } from './marks.ts';
import { tagOf, tellPhones } from './phones.ts';
import type { Message, NewMessage } from './shapes.ts';
import { enter, isWritable, peopleIn, toMessage, visible, type People } from './view.ts';

/** Enough for a lively evening and for a phone that comes back with everything written on the way. */
const WRITING = { max: 60, per: '1m' } as const;
const KEEP_VOICE: Duration = '90d';

/** Tells every open screen of the conversation, those of the author too. */
function show(ctx: Ctx, view: People, row: MessageRow): void {
  const concerned = view.people.filter((person) => person.active && person.joinedAt <= row.sentAt);
  ctx.ws.toMembers(
    concerned.map((person) => person.id),
    { type: 'chat.message', familyId: view.row.familyId, data: { message: toMessage(view, row) } },
  );
}

/** The recording belongs to this message from now on. */
async function claim(ctx: Ctx, me: Member, mediaId: string): Promise<void> {
  const [file] = await ctx.db
    .select({ id: media.id })
    .from(media)
    .leftJoin(messages, eq(messages.mediaId, media.id))
    .where(
      and(
        eq(media.id, mediaId),
        eq(media.kind, 'voice'),
        eq(media.ownerId, me.userId),
        eq(media.familyId, me.familyId),
        isNull(messages.id),
      ),
    );
  if (!file) throw new AppError('invalid_request', { text: { key: 'chat.recordingGone' } });
  await ctx.media.keep(mediaId, KEEP_VOICE);
}

/**
 * The phone makes the id, so sending the same message again changes nothing. The time is ours: the order is the same
 * for everybody, whatever the clocks of the phones say.
 */
export async function send(
  ctx: Ctx,
  me: Member,
  conversationId: string,
  draft: NewMessage,
): Promise<Message> {
  ctx.limits.take('chat.send', me.id, WRITING);
  return ctx.db.transaction(async (tx) => {
    const view = await enter(ctx, me, conversationId, { lock: true });
    const [known] = await tx.select().from(messages).where(eq(messages.id, draft.id));
    if (known) {
      if (known.fromId !== me.id || known.conversationId !== conversationId) throw new AppError('conflict');
      return toMessage(view, known);
    }
    if (!isWritable(view)) throw new AppError('forbidden', { text: { key: 'chat.closed' } });
    ctx.access.requireNotSuspended(me);

    const now = ctx.clock.now().getTime();
    const last = view.row.lastMessageAt?.getTime() ?? 0;
    const values = {
      id: draft.id,
      conversationId,
      fromId: me.id,
      kind: draft.kind,
      sentAt: new Date(Math.max(now, last + 1)),
    };
    let content: Partial<MessageRow>;
    if (draft.kind === 'voice') {
      const { mediaId, ms, wave } = draft.voice;
      await claim(ctx, me, mediaId);
      content = { mediaId, voiceMs: ms, voiceWave: wave };
    } else content = { body: draft.body };
    const [row] = await tx
      .insert(messages)
      .values({ ...values, ...content })
      .returning();
    if (!row) throw new Error('No message was stored');
    await tx
      .update(conversations)
      .set({ lastMessageAt: row.sentAt })
      .where(eq(conversations.id, conversationId));
    show(ctx, view, row);
    await tellPhones(ctx, view, row);
    const { familyId } = me;
    const written = { messageId: row.id, fromId: me.id, text: row.body, at: row.sentAt };
    await ctx.bus.emit('chat.sent', { familyId, conversationId, ...written });
    return toMessage(view, row);
  });
}

/** Newest first. */
export async function messagesOf(
  ctx: Ctx,
  me: Member,
  conversationId: string,
  { limit, before }: { limit: number; before?: string | undefined },
) {
  const view = await enter(ctx, me, conversationId);
  const cursor = readCursor(before);
  if (!cursor) await fetched(ctx, view);
  const rows = await ctx.db
    .select()
    .from(messages)
    .where(and(visible(view), cursor ? lt(messages.sentAt, cursor.at) : undefined))
    .orderBy(desc(messages.sentAt))
    .limit(limit + 1);
  return page(
    rows,
    limit,
    (row) => ({ at: row.sentAt, id: row.id }),
    (row) => toMessage(view, row),
  );
}

/** A message that this person can see, for example to report it. */
export async function findMessage(ctx: Ctx, me: Member, messageId: string) {
  const [found] = await ctx.db.select().from(messages).where(eq(messages.id, messageId));
  if (!found) throw new AppError('not_found');
  const view = await enter(ctx, me, found.conversationId);
  if (found.sentAt < view.mine.joinedAt) throw new AppError('not_found');
  return { view, row: found };
}

/** For everyone, by the author only. */
export async function deleteMessage(ctx: Ctx, me: Member, messageId: string): Promise<void> {
  const { view, row } = await findMessage(ctx, me, messageId);
  if (row.fromId !== me.id) throw new AppError('forbidden', { text: { key: 'chat.notYours' } });
  await takeAway(ctx, view, row, { removed: false });
}

/** By us, after a report. Nobody is told why, and what the author has deleted meanwhile stays as it is. */
export async function removeMessage(ctx: Ctx, messageId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const [found] = await tx
      .select({ row: messages, conversation: conversations })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(messages.id, messageId));
    if (!found) return;
    const { row, conversation } = found;
    const people = await peopleIn(ctx, conversation, row.fromId);
    await takeAway(ctx, { row: conversation, people }, row, { removed: true });
    await ctx.markers.set('removed', messageId);
  });
}

/** What is left says that there was a message. */
async function takeAway(
  ctx: Ctx,
  view: People,
  found: MessageRow,
  { removed }: Pick<MessageRow, 'removed'>,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (found.mediaId) await ctx.media.keep(found.mediaId, '0s');
    const nothing = { body: null, mediaId: null, voiceMs: null, voiceWave: null };
    const [row] = await tx
      .update(messages)
      .set({ ...nothing, deletedAt: ctx.clock.now(), removed })
      .where(and(eq(messages.id, found.id), isNull(messages.deletedAt)))
      .returning();
    // Already gone, for example because the request came twice.
    if (!row) return;
    show(ctx, view, row);

    // A notification shows the newest message of the others. If that was this one, it goes away.
    const later = await tx
      .selectDistinct({ fromId: messages.fromId })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, row.conversationId),
          gt(messages.sentAt, row.sentAt),
          isNull(messages.deletedAt),
        ),
      );
    const showing = view.people.filter(
      (person) =>
        person.active &&
        person.id !== row.fromId &&
        !(person.readUpTo && person.readUpTo >= row.sentAt) &&
        later.every(({ fromId }) => fromId === person.id),
    );
    await ctx.link.withdraw(
      showing.map((person) => person.id),
      tagOf(row.conversationId),
    );
  });
}

/** Whether this person may listen to a recording: only with the message it belongs to. */
export async function mayListen(ctx: Ctx, mediaId: string, userId: string): Promise<boolean> {
  const [message] = await ctx.db
    .select({ id: messages.id, familyId: conversations.familyId })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(eq(messages.mediaId, mediaId));
  if (!message) return false;
  try {
    await findMessage(ctx, await ctx.access.membership(userId, message.familyId), message.id);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === 'not_found') return false;
    throw error;
  }
}

/** Everything a person has written, for the file with their data. */
export async function writtenBy(ctx: Ctx, memberIds: string[]) {
  if (memberIds.length === 0) return [];
  const rows = await ctx.db
    .select({ row: messages, conversation: conversations.kind })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(inArray(messages.fromId, memberIds))
    .orderBy(messages.sentAt);
  return rows.map(({ row, conversation }) => ({
    at: row.sentAt,
    conversation,
    text: row.body,
    voiceSeconds: row.voiceMs === null ? null : Math.round(row.voiceMs / 1000),
    recording: ctx.media.photoUrl(row.mediaId),
    deletedAt: row.deletedAt,
  }));
}
