import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { localDay, localTime } from '../../core/time.ts';
import { meds, type MedRow } from '../../db/schema/index.ts';
import { activeMeds } from './rows.ts';
import { daysCovered } from './schedule.ts';
import { tellLow } from './tell.ts';

/** Nobody buys tablets at night. Whatever is found then waits for the round in the morning. */
const DAYTIME = { from: '08:00', to: '22:00' };

/** Mentions every box that runs low, once per box, and once more when it covers only one more day. */
export async function checkStock(ctx: Ctx, person: Member): Promise<void> {
  const now = ctx.clock.now();
  const slot = { day: localDay(now, person.timezone), time: localTime(now, person.timezone) };
  if (slot.time < DAYTIME.from || slot.time >= DAYTIME.to) return;
  const low: { med: MedRow; daysLeft: number }[] = [];
  for (const med of await activeMeds(ctx, person.id)) {
    if (!med.stock) continue;
    const daysLeft = daysCovered(med, med.stock, slot);
    if (daysLeft === null || daysLeft > med.stock.warnDays) continue;
    const isLast = daysLeft <= 1;
    if (isLast ? med.stockLastDayWarnedAt : med.stockWarnedAt) continue;
    await ctx.db
      .update(meds)
      .set({ stockWarnedAt: now, ...(isLast && { stockLastDayWarnedAt: now }) })
      .where(eq(meds.id, med.id));
    low.push({ med, daysLeft });
  }
  if (low.length > 0) await tellLow(ctx, person, low);
}
