import { inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { safetySettings, type SafetySettingsRow } from '../../db/schema/index.ts';

export type SirenAllow = SafetySettingsRow['sirenAllow'];

/** Who may sound a siren on the phones of these members. Whoever never changed it lets the whole family. */
export async function sirenAllow(ctx: Ctx, memberIds: string[]): Promise<Map<string, SirenAllow>> {
  const allowed = new Map<string, SirenAllow>(memberIds.map((id) => [id, 'family']));
  if (memberIds.length === 0) return allowed;
  const rows = await ctx.db
    .select({ memberId: safetySettings.memberId, allow: safetySettings.sirenAllow })
    .from(safetySettings)
    .where(inArray(safetySettings.memberId, memberIds));
  for (const { memberId, allow } of rows) allowed.set(memberId, allow);
  return allowed;
}
