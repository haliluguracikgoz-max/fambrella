import { z } from 'zod';
import { Id, line, Phone } from '../../core/shapes.ts';
import { ROLES } from '../../db/schema/index.ts';

export const FamilyName = line(60);
export const NewFamily = z.object({ id: Id.optional(), name: FamilyName });
export const FamilyEdit = z.object({ name: FamilyName });

export const DisplayName = line(60);
export const Relation = line(40).nullable();
export const MemberEdit = z.object({
  displayName: DisplayName.optional(),
  relation: Relation.optional(),
  colorIndex: z.number().int().min(0).max(7).optional(),
  phone: Phone.nullable().optional(),
  simpleMode: z.boolean().optional(),
  role: z.enum(ROLES).optional(),
});
export type MemberEdit = z.output<typeof MemberEdit>;

export const NewOwner = z.object({ memberId: Id });
export const CloseContacts = z.object({ memberIds: z.array(Id).max(20) });

/** People outside the family whom one can call, and who get an SOS as SMS. In this order. */
export const EmergencyContacts = z.object({
  items: z
    .array(z.object({ id: Id, name: DisplayName, phone: Phone, relation: Relation }))
    .max(10)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
});
