import type { Ctx } from '../../core/ctx.ts';
import { profileOf } from './profile.ts';

/** Everything we know about a person, as a file they can read. Each module adds its part, see `core/privacy.ts`. */
export async function exportOf(ctx: Ctx, userId: string): Promise<Buffer> {
  const { id, email, displayName, phone, lang, timezone, avatar, createdAt } = await profileOf(ctx, userId);
  const person = { id, email, displayName, phone, lang, timezone, photo: avatar.photoUrl, createdAt };
  const file = { exportedAt: ctx.clock.now(), person, ...(await ctx.privacy.export(userId)) };
  return Buffer.from(JSON.stringify(file, null, 2));
}
