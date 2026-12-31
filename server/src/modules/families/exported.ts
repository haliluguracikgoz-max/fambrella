import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { closeContacts, emergencyContacts, families, members } from '../../db/schema/index.ts';

/** For the file a person can download: their families, also those they have left, as they stand in each of them. */
export async function exported(ctx: Ctx, userId: string) {
  const mine = await ctx.db
    .select({ family: families.name, member: members })
    .from(members)
    .innerJoin(families, eq(families.id, members.familyId))
    .where(eq(members.userId, userId))
    .orderBy(asc(members.joinedAt));
  return Promise.all(
    mine.map(async ({ family, member: { id, displayName: name, ...member } }) => {
      const { relation, role, phone, simpleMode, joinedAt, leftAt, guardianAt } = member;
      const contacts = await ctx.db
        .select({ name: members.displayName })
        .from(closeContacts)
        .innerJoin(members, eq(members.id, closeContacts.contactId))
        .where(eq(closeContacts.memberId, id))
        .orderBy(asc(closeContacts.position));
      return {
        family,
        name,
        relation,
        role,
        phone,
        simpleMode,
        joinedAt,
        leftAt,
        /** When a parent or guardian said that this person may be here. */
        guardianAt,
        closeContacts: contacts.map((contact) => contact.name),
        // They go with the membership. If they are still there an SOS needs them, and that must not show here.
        emergencyContacts: leftAt
          ? []
          : await ctx.db
              .select({
                name: emergencyContacts.name,
                phone: emergencyContacts.phone,
                relation: emergencyContacts.relation,
              })
              .from(emergencyContacts)
              .where(eq(emergencyContacts.memberId, id))
              .orderBy(asc(emergencyContacts.position)),
        /** For whom this person has said to be the parent or guardian. */
        guardianOf: await ctx.db
          .select({ name: members.displayName, at: members.guardianAt })
          .from(members)
          .where(and(eq(members.guardianId, id), isNotNull(members.guardianAt)))
          .orderBy(asc(members.guardianAt)),
      };
    }),
  );
}
