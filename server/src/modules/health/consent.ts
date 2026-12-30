import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';

/** Health data is stored only after the person said yes to exactly that. */
export const hasAgreed = async (ctx: Ctx, userId: string) =>
  (await ctx.consents.has([userId], 'health')).has(userId);

/** Somebody else entered something: the person's own phone asks, at most once a day. */
export async function askConsent(ctx: Ctx, person: Member, by: Member): Promise<void> {
  const data = { id: person.id, memberId: person.id };
  ctx.ws.toMembers([person.id], { type: 'health.changed', familyId: person.familyId, data });
  await ctx.notify({
    type: 'health.ask',
    familyId: person.familyId,
    to: [person.id],
    about: by.id,
    channel: 'meds',
    title: { key: 'health.askTitle', params: { name: by.displayName } },
    body: { key: 'health.askBody' },
    tag: 'consent:health',
    link: '/consent/health',
    data: {},
    once: `consent:health:${ctx.clock.now().toISOString().slice(0, 10)}`,
  });
}
