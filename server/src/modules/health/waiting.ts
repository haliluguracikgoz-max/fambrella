import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { healthDrafts, meds } from '../../db/schema/index.ts';

export interface Authors {
  ofMeds: string[];
  /** Those who entered only something for the card. */
  ofCard: string[];
}

/** Who has entered something about this person. Before their yes nobody else knows of it. */
export async function authorsFor(ctx: Ctx, person: Member): Promise<Authors> {
  const entered = await ctx.db
    .selectDistinct({ id: meds.createdBy })
    .from(meds)
    .where(and(eq(meds.memberId, person.id), ne(meds.createdBy, person.id), isNull(meds.deletedAt)));
  const written = await ctx.db
    .select({ id: healthDrafts.authorId })
    .from(healthDrafts)
    .where(eq(healthDrafts.memberId, person.id));
  const ofMeds = entered.flatMap(({ id }) => id ?? []);
  return { ofMeds, ofCard: written.map(({ id }) => id).filter((id) => !ofMeds.includes(id)) };
}
