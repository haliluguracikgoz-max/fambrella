import { and, asc, eq, exists, gte, ne } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { samePhone } from '../../core/silentChoices.ts';
import { sosAlerts, sosFamilies, sosTrack, users } from '../../db/schema/index.ts';
import { beganAt } from './rows.ts';

/**
 * A person's own emergencies for the file they can download. Somebody may be forced to open that file, so it says
 * nothing about silent ones, and the same sentence about that to everybody.
 */
export async function exportOf(ctx: Ctx, userId: string): Promise<unknown> {
  const [reader] = await ctx.db
    .select({ lang: users.lang, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId));
  const inSomeFamily = ctx.db.select().from(sosFamilies).where(eq(sosFamilies.sosId, sosAlerts.id));
  const rows = await ctx.db
    .select()
    .from(sosAlerts)
    .where(and(eq(sosAlerts.userId, userId), ne(sosAlerts.kind, 'silent'), exists(inSomeFamily)))
    .orderBy(asc(sosAlerts.startedAt));
  const items = [];
  for (const sos of rows) {
    const began = beganAt(sos);
    const way = await ctx.db
      .select()
      .from(sosTrack)
      .where(and(eq(sosTrack.sosId, sos.id), gte(sosTrack.at, began)))
      .orderBy(asc(sosTrack.at));
    items.push({
      kind: sos.kind,
      startedAt: began,
      note: sos.note,
      smsSentTo: sos.smsSentTo.filter((number) => !sos.smsWhileSilent.some((one) => samePhone(one, number))),
      track: way.map(({ at, lat, lng, accuracy }) => ({ at, lat, lng, accuracy })),
    });
  }
  return { items, silentSos: reader && ctx.t(reader, 'sos.exportSilent') };
}
