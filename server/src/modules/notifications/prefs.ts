import type { Ctx } from '../../core/ctx.ts';
import { readPrefs, type NotificationPref } from '../../core/notify.ts';
import { notificationPrefs as table } from '../../db/schema/index.ts';
import type { PrefsChange } from './shapes.ts';

export async function changePrefs(
  ctx: Ctx,
  memberId: string,
  change: PrefsChange,
): Promise<Record<NotificationPref, boolean>> {
  if (Object.keys(change).length > 0)
    await ctx.db
      .insert(table)
      .values({ memberId, ...change })
      .onConflictDoUpdate({ target: table.memberId, set: change });
  return readPrefs(ctx, memberId);
}

export async function exportPrefs(ctx: Ctx, userId: string) {
  const mine = [];
  for (const { id, familyId } of await ctx.access.memberships(userId))
    mine.push({ familyId, ...(await readPrefs(ctx, id)) });
  return mine;
}
