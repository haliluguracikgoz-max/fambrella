import { asc, eq, lt, sql } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { approximatePositions, positions, users } from '../../db/schema/index.ts';

/** How long positions are kept, also the last known one. */
export const KEPT_DAYS = 30;

export function register(ctx: Ctx): void {
  ctx.cleanup.add('positions', async (now) => {
    const last = plus(now, `-${KEPT_DAYS}d`);
    // By person, so that the index does the work however long the table is.
    await ctx.db.execute(
      sql`delete from ${positions} p using ${users} u where p.user_id = u.id and p.at < ${last}::timestamptz`,
    );
    await ctx.db.delete(approximatePositions).where(lt(approximatePositions.pointAt, last));
  });

  // Not who could see it and not why it was recorded: that could tell of a silent SOS.
  ctx.privacy.onExport('positions', (userId) =>
    ctx.db
      .select({
        at: positions.at,
        lat: positions.lat,
        lng: positions.lng,
        accuracy: positions.accuracy,
        motion: positions.motion,
      })
      .from(positions)
      .where(eq(positions.userId, userId))
      .orderBy(asc(positions.at)),
  );
}
