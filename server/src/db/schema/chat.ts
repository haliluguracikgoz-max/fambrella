import { sql } from 'drizzle-orm';
import {
  boolean,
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

export const CONVERSATION_KINDS = ['family', 'direct'] as const;
export const MESSAGE_KINDS = ['text', 'quick', 'voice'] as const;

/**
 * One for the whole family, with the id of the family, and one per pair, with an id made from the two members (see
 * `directId`). For a pair `memberA` is the smaller id. So there is only one of each, and a phone knows the id before it
 * has reached us.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey(),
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
    index('conversations_family_idx').on(t.familyId),
    index('conversations_member_a_idx').on(t.memberA),
    index('conversations_member_b_idx').on(t.memberB),
    oneOf('conversations_kind_check', t.kind, CONVERSATION_KINDS),
    check(
      'conversations_pair_check',
      sql`(${t.kind} = 'family' and ${t.id} = ${t.familyId} and num_nonnulls(${t.memberA}, ${t.memberB}) = 0) or (${t.kind} = 'direct' and ${t.memberA} < ${t.memberB})`,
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
    /** Null once the recording is gone. */
    mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
    voiceMs: integer('voice_ms'),
    /** Loudness from 0 to 100, for the waveform. */
    voiceWave: smallint('voice_wave').array(),
    /** Never twice the same in a conversation, so "read up to this moment" is exact. */
    sentAt: at('sent_at').notNull(),
    deletedAt: at('deleted_at'),
    /** Not by its author but by us, after a report. */
    removed: boolean('removed').notNull().default(false),
  },
  (t) => [
    uniqueIndex('messages_order_key').on(t.conversationId, t.sentAt.desc()),
    index('messages_from_idx').on(t.fromId),
    uniqueIndex('messages_media_key').on(t.mediaId),
    oneOf('messages_kind_check', t.kind, MESSAGE_KINDS),
  ],
);
export type MessageRow = typeof messages.$inferSelect;

/** How one member has a conversation. No row: nothing has reached them yet, and nothing is set. */
export const conversationMembers = pgTable(
  'conversation_members',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    /** Everything up to this moment is on one of their phones. */
    deliveredUpTo: at('delivered_up_to'),
    readUpTo: at('read_up_to'),
    /**
     * Set while somebody is left out of a silent SOS of this member. For them the phone has lost its connection, so
     * they go on seeing the two marks as they were before.
     */
    heldAt: at('held_at'),
    heldDeliveredUpTo: at('held_delivered_up_to'),
    heldReadUpTo: at('held_read_up_to'),
    muted: boolean('muted').notNull().default(false),
    /** Since when they have blocked the other one. */
    blockedAt: at('blocked_at'),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.memberId] }),
    index('conversation_members_member_idx').on(t.memberId),
  ],
);

/** Missing row: the defaults in the person's language. */
export const quickReplies = pgTable('quick_replies', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  items: text('items').array().notNull(),
});
