import { customType, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { users } from './users.ts';

export const REPORT_KINDS = ['message', 'photo', 'member'] as const;
export const REPORT_REASONS = ['harassment', 'sexual', 'child', 'danger', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** What became of the account. */
export const REPORT_OUTCOMES = ['nothing', 'suspended', 'closed'] as const;
export type ReportOutcome = (typeof REPORT_OUTCOMES)[number];

const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** What was reported, as it was at that moment. */
export interface Reported {
  /** Names as they were in the family. */
  by: string;
  about: string;
  message?: {
    id: string;
    where: 'family' | 'direct';
    at: string;
    /** Null for a voice message, and when it had been deleted before. */
    body: string | null;
    voiceMs: number | null;
    deletedAt: string | null;
  };
  /** The file that was their photo then. */
  photoId?: string;
}

/**
 * What people told us about a message, a photo or a person. Only we read it. It keeps a copy of everything, because
 * whoever was reported may delete the message, leave the family or close their account.
 */
export const reports = pgTable(
  'reports',
  {
    id: id(),
    kind: choice('kind', REPORT_KINDS).notNull(),
    reason: choice('reason', REPORT_REASONS).notNull(),
    note: text('note'),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    /** The person behind it. Null once their account is gone. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    content: jsonb('content').$type<Reported>().notNull(),
    /** The photo or the recording. */
    file: bytes('file'),
    fileType: text('file_type'),
    createdAt: at('created_at').notNull(),
    closedAt: at('closed_at'),
    outcome: choice('outcome', REPORT_OUTCOMES),
    /** Since when nobody in the family has the message or the photo any more, because we have taken it away. */
    removedAt: at('removed_at'),
  },
  (t) => [
    index('reports_created_idx').on(t.createdAt),
    index('reports_reporter_idx').on(t.reporterId),
    index('reports_user_idx').on(t.userId),
    oneOf('reports_kind_check', t.kind, REPORT_KINDS),
    oneOf('reports_reason_check', t.reason, REPORT_REASONS),
    oneOf('reports_outcome_check', t.outcome, REPORT_OUTCOMES),
  ],
);
export type ReportRow = typeof reports.$inferSelect;
