import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { at, choice, id, oneOf } from '../columns.ts';
import { users } from './users.ts';

export const PLANS = ['free', 'plus'] as const;
export type Plan = (typeof PLANS)[number];
export const ROLES = ['owner', 'admin', 'adult', 'elder', 'child', 'caregiver'] as const;
export type Role = (typeof ROLES)[number];
/** How somebody lets somebody else see where they are. */
export const SHARE_MODES = ['precise', 'approximate', 'off'] as const;
export type ShareMode = (typeof SHARE_MODES)[number];
/** `left` keeps the row so that old messages and entries still have an author. It is never shown as a member. */
export const MEMBER_STATUSES = ['active', 'invited', 'left'] as const;

export const families = pgTable(
  'families',
  {
    id: id(),
    name: text('name').notNull(),
    plan: choice('plan', PLANS).notNull().default('free'),
    planUntil: at('plan_until'),
    /** Belongs to a review account: nobody is invited, nobody joins. */
    review: boolean('review').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull(),
    /** Deleted while an SOS was open in it. Everybody has left, and the rows go when it is over. */
    deletedAt: at('deleted_at'),
  },
  (t) => [
    index('families_deleted_idx')
      .on(t.id)
      .where(sql`${t.deletedAt} is not null`),
    oneOf('families_plan_check', t.plan, PLANS),
  ],
);
export type Family = typeof families.$inferSelect;

export const members = pgTable(
  'members',
  {
    id: id(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** Null while somebody is only invited. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    status: choice('status', MEMBER_STATUSES).notNull(),
    displayName: text('display_name').notNull(),
    relation: text('relation'),
    role: choice('role', ROLES).notNull(),
    colorIndex: smallint('color_index').notNull(),
    phone: text('phone'),
    simpleMode: boolean('simple_mode').notNull().default(false),
    /** How this member last chose to share with everyone; it also applies to people who join later. */
    shareDefault: choice('share_default', SHARE_MODES),
    /** Of a child: who said to be its parent or guardian when they invited it, and when. */
    guardianId: uuid('guardian_id').references((): AnyPgColumn => members.id, { onDelete: 'set null' }),
    guardianAt: at('guardian_at'),
    createdAt: at('created_at').notNull(),
    joinedAt: at('joined_at'),
    leftAt: at('left_at'),
  },
  (t) => [
    index('members_family_idx').on(t.familyId),
    index('members_user_idx').on(t.userId),
    uniqueIndex('members_active_key')
      .on(t.familyId, t.userId)
      .where(sql`${t.status} = 'active'`),
    uniqueIndex('members_one_owner_key')
      .on(t.familyId)
      .where(sql`${t.role} = 'owner' and ${t.status} = 'active'`),
    oneOf('members_status_check', t.status, MEMBER_STATUSES),
    oneOf('members_role_check', t.role, ROLES),
    oneOf('members_share_default_check', t.shareDefault, SHARE_MODES),
    check('members_color_check', sql`${t.colorIndex} between 0 and 7`),
    check(
      'members_active_check',
      sql`${t.status} <> 'active' or (${t.userId} is not null and ${t.joinedAt} is not null)`,
    ),
  ],
);

/** Who hears first when something is wrong with `memberId`, in this order. */
export const closeContacts = pgTable(
  'close_contacts',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.contactId] }),
    index('close_contacts_contact_idx').on(t.contactId),
    check('close_contacts_other_check', sql`${t.memberId} <> ${t.contactId}`),
  ],
);

/** People outside the family who may be called or get the SOS by SMS. */
export const emergencyContacts = pgTable(
  'emergency_contacts',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    relation: text('relation'),
    position: smallint('position').notNull(),
  },
  (t) => [index('emergency_contacts_member_idx').on(t.memberId, t.position)],
);
