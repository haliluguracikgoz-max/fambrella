import { asc, eq, lt, sql } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { approximatePositions, families, members, positions, users } from '../../db/schema/index.ts';

const FREE = '48h';
const PLUS = '30d';
/** A renewal can come a little late. That must not cost a family its whole history. */
const LATE = '3d';

/** How long positions are kept: as long as the plan says, and the last known one for thirty days in any case. */
export function register(ctx: Ctx): void {
  ctx.cleanup.add('positions', async (now) => {
    const isPaid = sql`exists (
      select 1 from ${members} m join ${families} f on f.id = m.family_id
      where m.user_id = ${users.id} and m.status = 'active' and f.plan <> 'free'
        and (f.plan_until is null or f.plan_until > ${plus(now, `-${LATE}`)}::timestamptz)
    )`;
    const last = plus(now, `-${PLUS}`);
    // By person, so that the index does the work however long the table is.
    await ctx.db.execute(sql`
      delete from ${positions} p
      using (
        select ${users.id} as id,
          case when ${isPaid} then ${last}::timestamptz else ${plus(now, `-${FREE}`)}::timestamptz end as since
        from ${users}
      ) person
      where p.user_id = person.id and p.at < person.since and (
        p.at < ${last}::timestamptz
        or exists (select 1 from ${positions} newer where newer.user_id = p.user_id and newer.at > p.at)
      )`);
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
