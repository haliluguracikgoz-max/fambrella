import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members } from './families.ts';
import { media } from './media.ts';

export const CONVERSATION_KINDS = ['family', 'private'] as const;
export const MESSAGE_KINDS = ['text', 'quick', 'voice'] as const;

/** One for the whole family and one per pair. For a pair `memberA` is the smaller id, so there is only one. */
export const conversations = pgTable(
  'conversations',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    kind: choice('kind', CONVERSATION_KINDS).notNull(),
    memberA: uuid('member_a').references(() => members.id, { onDelete: 'cascade' }),
    memberB: uuid('member_b').references(() => members.id, { onDelete: 'cascade' }),
    createdAt: at('created_at').notNull(),
    lastMessageAt: at('last_message_at'),
  },
  (t) => [
    uniqueIndex('conversations_family_key')
      .on(t.familyId)
      .where(sql`${t.kind} = 'family'`),
    uniqueIndex('conversations_pair_key')
      .on(t.memberA, t.memberB)
      .where(sql`${t.kind} = 'private'`),
    index('conversations_member_b_idx').on(t.memberB),
    oneOf('conversations_kind_check', t.kind, CONVERSATION_KINDS),
    check(
      'conversations_pair_check',
      sql`(${t.kind} = 'family' and num_nonnulls(${t.memberA}, ${t.memberB}) = 0) or (${t.kind} = 'private' and ${t.memberA} < ${t.memberB})`,
    ),
  ],
);
export type ConversationRow = typeof conversations.$inferSelect;

export const messages = pgTable(
  'messages',
  {
    id: id(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    fromId: uuid('from_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    kind: choice('kind', MESSAGE_KINDS).notNull(),
    /** Null for voice, and for a message deleted for everyone. */
    body: text('body'),
    mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
    voiceMs: integer('voice_ms'),
    /** Loudness from 0 to 100, for the waveform. */
    voiceWave: smallint('voice_wave').array(),
    sentAt: at('sent_at').notNull(),
    deletedAt: at('deleted_at'),
  },
  (t) => [
    index('messages_conversation_idx').on(t.conversationId, t.sentAt.desc(), t.id.desc()),
    index('messages_from_idx').on(t.fromId),
    index('messages_media_idx').on(t.mediaId),
    oneOf('messages_kind_check', t.kind, MESSAGE_KINDS),
  ],
);
export type MessageRow = typeof messages.$inferSelect;

/** Everything up to these moments has reached, or was read by, the member. */
export const conversationMarks = pgTable(
  'conversation_marks',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    deliveredUpTo: at('delivered_up_to'),
    readUpTo: at('read_up_to'),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.memberId] }),
    index('conversation_marks_member_idx').on(t.memberId),
  ],
);

/** Missing row: the defaults in the person's language. */
export const quickReplies = pgTable('quick_replies', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  items: text('items').array().notNull(),
});
