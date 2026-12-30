import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { LANGS } from '../../core/i18n.ts';
import { Avatar, Id, Time } from '../../core/shapes.ts';
import { families, PLANS, ROLES, users } from '../../db/schema/index.ts';

const Consent = z.object({ version: z.string(), at: Time });

/** The person as they see themselves: `User` in `docs/api/core.md`. */
export const Profile = z.object({
  id: Id,
  email: z.string(),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  lang: z.enum(LANGS),
  timezone: z.string(),
  avatar: Avatar,
  createdAt: Time,
  consents: z.object({ terms: Consent.nullable(), health: Consent.nullable() }),
});
export type Profile = z.output<typeof Profile>;

export async function profileOf(ctx: Ctx, userId: string): Promise<Profile> {
  const [user] = await ctx.db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError('unauthorized');
  return {
    ...user,
    avatar: { photoUrl: ctx.media.photoUrl(user.photoId) },
    consents: await ctx.consents.of(userId),
  };
}

export const Membership = z.object({
  family: z.object({ id: Id, name: z.string(), plan: z.enum(PLANS) }),
  memberId: Id,
  role: z.enum(ROLES),
});
export type Membership = z.output<typeof Membership>;

/** Their families, the one they have been in longest first. */
export async function membershipsOf(ctx: Ctx, userId: string): Promise<Membership[]> {
  const mine = await ctx.access.memberships(userId);
  const ids = mine.map((member) => member.familyId);
  if (ids.length === 0) return [];
  const rows = await ctx.db
    .select({ id: families.id, name: families.name })
    .from(families)
    .where(inArray(families.id, ids));
  const found: Membership[] = [];
  for (const { id: memberId, familyId, role } of mine) {
    const family = rows.find((row) => row.id === familyId);
    if (!family) continue;
    const { plan } = await ctx.plan.of(familyId);
    found.push({ family: { ...family, plan }, memberId, role });
  }
  return found;
}
