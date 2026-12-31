import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { conversations, members, messages, quickReplies } from '../../db/schema/index.ts';
import { forgetNotifications, markRead } from './conversations.ts';
import { advance, letGo } from './marks.ts';
import { mayListen, send, writtenBy } from './messages.ts';
import { routes } from './routes.ts';
import { LONGEST_TEXT, tidy } from './shapes.ts';
import { enter, isWritable } from './view.ts';

const MEGABYTE = 1024 * 1024;

/** One conversation for the family and private ones between two members. */
export const chat: FbModule = {
  name: 'chat',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};

function register(ctx: Ctx): void {
  // Two minutes of speech are about one megabyte.
  ctx.media.kind('voice', {
    types: ['audio/mp4', 'audio/ogg', 'audio/webm'],
    maxBytes: 3 * MEGABYTE,
    keptFree: { files: 50, bytes: 50 * MEGABYTE },
    upload: true,
    mayRead: (file, userId) => mayListen(ctx, file.id, userId),
  });

  ctx.actions.handle('chat.reply', async ({ me, payload, input }) => {
    const body = tidy(input ?? '').slice(0, LONGEST_TEXT);
    if (body === '') return;
    await markRead(ctx, me, payload.conversationId, payload.messageId);
    await send(ctx, me, payload.conversationId, { id: randomUUID(), kind: 'text', body });
  });
  ctx.actions.handle('chat.read', ({ me, payload }) =>
    markRead(ctx, me, payload.conversationId, payload.messageId),
  );

  ctx.bus.on('link.receipt', async ({ type, data, memberId }) => {
    if (type === 'chat.message' && memberId) await arrived(ctx, memberId, String(data.messageId));
  });
  ctx.bus.on('screen.typing', ({ userId, conversationId }) => typing(ctx, userId, conversationId));
  ctx.bus.on('member.left', ({ familyId, memberId }) => forgetNotifications(ctx, familyId, memberId));
  // Announced once more when a silent one is made loud.
  ctx.bus.on('sos.started', ({ userId }) => letGo(ctx, userId));
  ctx.bus.on('sos.ended', ({ userId }) => letGo(ctx, userId));

  ctx.privacy.onExport('messages', async (userId) => {
    const rows = await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
    return writtenBy(
      ctx,
      rows.map((row) => row.id),
    );
  });
  ctx.privacy.onExport('quickReplies', (userId) =>
    ctx.db
      .select({ items: quickReplies.items })
      .from(quickReplies)
      .innerJoin(members, eq(members.id, quickReplies.memberId))
      .where(eq(members.userId, userId)),
  );
}

/** A phone of this member has the message, and with it everything before. */
async function arrived(ctx: Ctx, memberId: string, messageId: string): Promise<void> {
  const [found] = await ctx.db
    .select({ message: messages, familyId: conversations.familyId })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(eq(messages.id, messageId));
  if (!found) return;
  // Nobody asks a second time for this mark. In a transaction it is tried again when it meets another change.
  const mark = () =>
    ctx.db.transaction(async () => {
      const me = await ctx.access.member(found, memberId);
      // Written before their licence ended, but it came afterwards: they cannot open it.
      if (me.offSince) return;
      const view = await enter(ctx, me, found.message.conversationId);
      await advance(ctx, view, found.message.sentAt, 'delivered');
    });
  await quietly(mark);
}

async function typing(ctx: Ctx, userId: string, conversationId: string): Promise<void> {
  await quietly(async () => {
    ctx.limits.take('chat.typing', `${userId}:${conversationId}`, { max: 1, per: '2s' });
    const [row] = await ctx.db
      .select({ familyId: conversations.familyId })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    if (!row) return;
    const me = await ctx.access.membership(userId, row.familyId);
    const view = await enter(ctx, me, conversationId);
    if (!isWritable(view)) return;
    ctx.access.requireNotSuspended(me);
    const leftOut = await ctx.emergencies.heldFrom(userId);
    const others = view.people.filter(
      (person) => person.active && person !== view.mine && !leftOut.has(person.id),
    );
    ctx.ws.toMembers(
      others.map((person) => person.id),
      {
        type: 'chat.typing',
        familyId: row.familyId,
        data: { conversationId, memberId: view.mine.id },
      },
    );
  });
}

/** For what nobody waits for: a stranger, somebody who has just left or types too fast is simply not heard. */
async function quietly(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof AppError) || error.code === 'internal') throw error;
  }
}
