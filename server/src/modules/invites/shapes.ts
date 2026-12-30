import { z } from 'zod';
import { EmailAddress } from '../../core/email.ts';
import { Id, Time, westernDigits } from '../../core/shapes.ts';
import { ROLES, SHARE_MODES } from '../../db/schema/index.ts';
import { DisplayName, Relation } from '../families/shapes.ts';

/** The code alone is the key, whoever holds it. So it makes nobody an admin; that comes after joining. */
const INVITED_AS = ['adult', 'elder', 'child', 'caregiver'] as const;

export const NewInvite = z
  .object({
    id: Id.optional(),
    role: z.enum(INVITED_AS).optional(),
    name: DisplayName.optional(),
    relation: Relation.optional(),
    email: EmailAddress.optional(),
    /** The caller says that they are the parent or guardian of this child. */
    guardian: z.boolean().optional(),
    /** Somebody who is prepared and still waits. Then role and name are theirs. */
    memberId: Id.optional(),
  })
  .refine(({ role, memberId }) => role !== undefined || memberId !== undefined);
export type NewInvite = z.output<typeof NewInvite>;

export const Invite = z.object({
  id: Id,
  code: z.string(),
  url: z.url(),
  role: z.enum(ROLES),
  memberId: Id.nullable(),
  email: z.string().nullable(),
  expiresAt: Time,
  usedAt: Time.nullable(),
  createdBy: Id.nullable(),
});
export type Invite = z.output<typeof Invite>;

/** Often typed by hand: with small letters, spaces and the digits of another keyboard. */
export const CodeParam = z.object({
  code: z
    .string()
    .max(100)
    .overwrite((text) => westernDigits(text).replace(/[\s-]/g, '').toUpperCase()),
});

export const Preview = z.discriminatedUnion('valid', [
  z.object({
    valid: z.literal(true),
    familyName: z.string(),
    inviterName: z.string(),
    role: z.enum(ROLES),
    memberName: z.string().nullable(),
  }),
  z.object({ valid: z.literal(false) }),
]);
export type Preview = z.output<typeof Preview>;

export const Acceptance = z.object({
  displayName: DisplayName.optional(),
  /** How they share with everybody. For only some of them the app joins with `off` and then says for whom. */
  mode: z.enum(SHARE_MODES),
});
export type Acceptance = z.output<typeof Acceptance>;
