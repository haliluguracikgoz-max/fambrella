import { eq, inArray } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { healthCards, healthDrafts, members } from '../../db/schema/index.ts';
import { forgetMeds, startWaiting } from '../meds/meds.ts';
import { acceptDrafts, NOTHING, tellScreens } from './card.ts';
import { authorsFor, type Authors } from './waiting.ts';

/** The person agreed that we keep health data, or does not want it (any more). In the same transaction as the answer. */
export async function onAnswer(ctx: Ctx, userId: string, given: boolean): Promise<void> {
  const people = await ctx.access.memberships(userId);
  const authors = new Map<Member, Authors>();
  for (const person of people) authors.set(person, await authorsFor(ctx, person));

  if (given) {
    for (const person of people) {
      await acceptDrafts(ctx, person);
      await startWaiting(ctx, person);
    }
  } else await forget(ctx, userId);

  await ctx.deviceConfig.touch([userId]);
  for (const [person, { ofMeds, ofCard }] of authors) {
    await tellScreens(ctx, person);
    await tellAuthors(ctx, person, ofMeds, given, given ? 'health.yesBodyMeds' : 'health.noBodyMeds');
    await tellAuthors(ctx, person, ofCard, given, given ? 'health.yesBody' : 'health.noBody');
  }
}

/** Whoever entered something must know whether the phone reminds now, or nothing is kept. */
async function tellAuthors(
  ctx: Ctx,
  person: Member,
  to: string[],
  given: boolean,
  body: 'health.yesBody' | 'health.yesBodyMeds' | 'health.noBody' | 'health.noBodyMeds',
): Promise<void> {
  await ctx.notify({
    type: 'health.answer',
    familyId: person.familyId,
    to,
    about: person.id,
    channel: 'meds',
    title: {
      key: given ? 'health.yesTitle' : 'health.noTitle',
      params: { name: person.displayName },
    },
    body: { key: body },
    tag: `consent:${person.id}`,
    link: `/member/${person.id}`,
    data: { memberId: person.id, given },
  });
}

/** Also what is left from families the person is no longer in. */
async function forget(ctx: Ctx, userId: string): Promise<void> {
  const rows = await ctx.db
    .select({ id: members.id, familyId: members.familyId })
    .from(members)
    .where(eq(members.userId, userId));
  if (rows.length === 0) return;
  for (const row of rows) await forgetMeds(ctx, row);
  const ids = rows.map((row) => row.id);
  // The switch for the lock screen is no health data. Name and emergency contacts stay readable if they were.
  await ctx.db.update(healthCards).set(NOTHING).where(inArray(healthCards.memberId, ids));
  await ctx.db.delete(healthDrafts).where(inArray(healthDrafts.memberId, ids));
}
