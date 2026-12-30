import { index, integer, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, id } from '../columns.ts';
import { devices } from './devices.ts';
import { users } from './users.ts';

/** Sign-in codes. Anybody can ask for one, so neither the code nor the address is stored, only a keyed hash of each. */
export const otpCodes = pgTable(
  'otp_codes',
  {
    id: id(),
    emailHash: text('email_hash').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: smallint('attempts').notNull().default(0),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
  },
  (t) => [
    index('otp_codes_email_idx').on(t.emailHash, t.createdAt.desc()),
    index('otp_codes_expires_idx').on(t.expiresAt),
  ],
);
export type OtpCode = typeof otpCodes.$inferSelect;

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    createdAt: at('created_at').notNull(),
    lastUsedAt: at('last_used_at').notNull(),
    /** How often it was renewed. */
    renewals: integer('renewals').notNull().default(0),
    revokedAt: at('revoked_at'),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_device_idx').on(t.deviceId)],
);

/**
 * The keys that renew a session, one after the other. Presenting one gives the next. When that answer is lost on the
 * way the same key works again, so there can be several of the same number, until one of them is used. See
 * `modules/auth/tokens.ts`.
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** Which renewal it is for: 1 is the first. */
    number: integer('number').notNull(),
    createdAt: at('created_at').notNull(),
    usedAt: at('used_at'),
  },
  (t) => [
    uniqueIndex('refresh_tokens_hash_key').on(t.tokenHash),
    index('refresh_tokens_session_idx').on(t.sessionId),
  ],
);
