import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { LANGS } from '../../core/i18n.ts';
import type { SignedIn } from '../../core/identity.ts';
import { Phone, Timezone } from '../../core/shapes.ts';
import { members, users } from '../../db/schema/index.ts';
import { requireMayHaveNumber } from '../families/change.ts';
import { refreshEverywhere, requireMayShow } from '../families/people.ts';
import { DisplayName } from '../families/shapes.ts';

export const ProfileEdit = z.object({
  displayName: DisplayName.optional(),
  phone: Phone.nullable().optional(),
  lang: z.enum(LANGS).optional(),
  timezone: Timezone.optional(),
});
type ProfileEdit = z.output<typeof ProfileEdit>;

/** What a person says about themselves counts in all their families. */
export async function changeMe(ctx: Ctx, me: SignedIn, wanted: ProfileEdit): Promise<void> {
  const { displayName, phone, lang, timezone } = wanted;
  const hasNewName = displayName !== undefined && displayName !== me.displayName;
  const hasNewPhone = phone !== undefined && phone !== me.phone;
  const hasNewLang = lang !== undefined && lang !== me.lang;
  if (hasNewName) await requireMayShow(ctx, me.id);
  if (hasNewPhone && phone !== null) await requireMayHaveNumber(ctx, me.id);
  await ctx.db.transaction(async (tx) => {
    // What was not sent stays as it is: another phone may be changing it at this moment.
    if (hasNewName || hasNewPhone || hasNewLang) {
      await tx.update(users).set({ displayName, phone, lang }).where(eq(users.id, me.id));
    }
    const mine = and(eq(members.userId, me.id), eq(members.status, 'active'));
    // A family that calls them something else goes on doing so.
    if (hasNewName && me.displayName !== null) {
      const sameName = and(mine, eq(members.displayName, me.displayName));
      await tx.update(members).set({ displayName }).where(sameName);
    }
    if (hasNewPhone) {
      // The newest word about a number is that of the person, whoever had entered another one before.
      await tx.update(members).set({ phone: null }).where(mine);
      await ctx.emergencies.ownNumberChanged(me.id, { phone });
    }
    if (hasNewLang) await ctx.deviceConfig.touch([me.id]);
    if (timezone !== undefined) await ctx.accounts.setTimezone(me.id, timezone);
    if (hasNewName || hasNewPhone) await refreshEverywhere(ctx, me.id);
  });
}
