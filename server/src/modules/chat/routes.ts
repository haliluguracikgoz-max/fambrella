import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items, Nothing, pageOf, PageQuery } from '../../core/shapes.ts';
import { change, conversationsOf, markRead, openDirect } from './conversations.ts';
import { deleteMessage, messagesOf, send } from './messages.ts';
import { repliesOf, setReplies } from './quickReplies.ts';
import {
  Conversation,
  ConversationChange,
  Message,
  NewConversation,
  NewMessage,
  NewQuickReplies,
  QuickReplies,
  ReadUpTo,
} from './shapes.ts';

/** Everything here is below `/v1/families/:fid`, and `me` is an active member of that family. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get('/conversations', { schema: { response: { 200: Items(Conversation) } } }, async ({ me }) => ({
      items: await conversationsOf(ctx, me),
    }));

    routes.post(
      '/conversations',
      { schema: { body: NewConversation, response: { 200: Conversation } } },
      ({ me, body }) => openDirect(ctx, me, body.memberId),
    );

    routes.patch(
      '/conversations/:id',
      { schema: { params: IdParam, body: ConversationChange, response: { 200: Conversation } } },
      ({ me, params, body }) => change(ctx, me, params.id, body),
    );

    routes.get(
      '/conversations/:id/messages',
      { schema: { params: IdParam, querystring: PageQuery, response: { 200: pageOf(Message) } } },
      ({ me, params, query }) => messagesOf(ctx, me, params.id, query),
    );

    routes.post(
      '/conversations/:id/messages',
      { schema: { params: IdParam, body: NewMessage, response: { 200: Message } } },
      ({ me, params, body }) => send(ctx, me, params.id, body),
    );

    routes.post(
      '/conversations/:id/read',
      { schema: { params: IdParam, body: ReadUpTo, response: { 204: Nothing } } },
      ({ me, params, body }) => markRead(ctx, me, params.id, body.messageId),
    );

    routes.delete(
      '/messages/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => deleteMessage(ctx, me, params.id),
    );

    routes.get('/quick-replies', { schema: { response: { 200: QuickReplies } } }, async ({ me }) => ({
      items: await repliesOf(ctx, me),
    }));

    routes.put(
      '/quick-replies',
      { schema: { body: NewQuickReplies, response: { 200: QuickReplies } } },
      async ({ me, body }) => ({ items: await setReplies(ctx, me, body.items) }),
    );
  });
}
