import { z } from 'zod';
import { Id, Time, line } from '../../core/shapes.ts';
import { CONVERSATION_KINDS, MESSAGE_KINDS } from '../../db/schema/index.ts';

export const LONGEST_TEXT = 4000;
/** Two minutes, and a little for the moment in which the phone stops recording. */
const LONGEST_VOICE_MS = 125_000;
const QUICK_REPLIES = { most: 12, longest: 60 };

/** Lines stay as they are typed. PostgreSQL cannot store the character zero. */
export const tidy = (text: string) => text.replace(/\r\n?/g, '\n').replaceAll('\0', '').trim();
const Body = z.string().overwrite(tidy).min(1).max(LONGEST_TEXT);

export const Message = z.object({
  id: Id,
  conversationId: Id,
  fromId: Id,
  kind: z.enum(MESSAGE_KINDS),
  body: z.string().nullable(),
  /** `mediaId` is null when the recording is no longer kept. */
  voice: z
    .object({ mediaId: Id.nullable(), ms: z.number().int(), wave: z.array(z.number().int()) })
    .nullable(),
  at: Time,
  deletedAt: Time.nullable(),
  /** With `deletedAt`: not its author has deleted it, we have, after a report. */
  removed: z.boolean(),
  deliveredTo: z.array(Id),
  readBy: z.array(Id),
});
export type Message = z.output<typeof Message>;

export const Conversation = z.object({
  id: Id,
  kind: z.enum(CONVERSATION_KINDS),
  memberIds: z.array(Id),
  /** Who was here and has left the family since, for the names of old messages. */
  former: z.array(z.object({ id: Id, displayName: z.string(), colorIndex: z.number().int() })),
  last: Message.nullable(),
  unread: z.number().int(),
  muted: z.boolean(),
  blocked: z.boolean(),
  writable: z.boolean(),
  /** What the reader finds in the place of the field when it is their own account that cannot write. */
  notice: z.string().nullable(),
});
export type Conversation = z.output<typeof Conversation>;

export const NewMessage = z.discriminatedUnion('kind', [
  z.object({ id: Id, kind: z.literal('text'), body: Body }),
  z.object({ id: Id, kind: z.literal('quick'), body: Body }),
  z.object({
    id: Id,
    kind: z.literal('voice'),
    voice: z.object({
      mediaId: Id,
      ms: z.number().int().min(1).max(LONGEST_VOICE_MS),
      /** Loudness from 0 to 100. */
      wave: z.array(z.number().int().min(0).max(100)).min(1).max(120),
    }),
  }),
]);
export type NewMessage = z.output<typeof NewMessage>;

export const NewConversation = z.object({ memberId: Id });
export const ConversationChange = z.object({
  muted: z.boolean().optional(),
  blocked: z.boolean().optional(),
});
export type ConversationChange = z.output<typeof ConversationChange>;
export const ReadUpTo = z.object({ messageId: Id });

/** The answer is as it was stored; what is new must fit. */
export const QuickReplies = z.object({ items: z.array(z.string()) });
export const NewQuickReplies = z.object({
  items: z.array(line(QUICK_REPLIES.longest)).max(QUICK_REPLIES.most),
});
