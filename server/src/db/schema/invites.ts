import { index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { families, members, ROLES } from './families.ts';

/** The code is stored readable because admins see it again in the list. It works once and for 48 hours. */
export const invites = pgTable(
  'invites',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    role: choice('role', ROLES).notNull(),
    /** The member prepared with this invite, if the admin typed a name. */
    memberId: uuid('member_id').references(() => members.id, { onDelete: 'cascade' }),
    email: text('email'),
    mailedAt: at('mailed_at'),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    usedBy: uuid('used_by').references(() => members.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('invites_code_key').on(t.code),
    index('invites_family_idx').on(t.familyId, t.createdAt.desc()),
    index('invites_member_idx').on(t.memberId),
    oneOf('invites_role_check', t.role, ROLES),
  ],
);
export type InviteRow = typeof invites.$inferSelect;
