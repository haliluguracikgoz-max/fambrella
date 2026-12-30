import { and, asc, eq, gt, lte } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { Contact } from '../../core/silentChoices.ts';
import { plus } from '../../core/time.ts';
import { reviewContacts as table } from '../../db/schema/index.ts';

/**
 * Emergency contacts of whoever tests the app for a shop, see `db/schema/review.ts`. A number they type is that of a
 * second phone of theirs, and the next tester must neither see it nor send anything to it.
 */
const KEPT = '1h';

/** Below the device, so that it goes with the account, see `core/accounts.ts`. */
const forgetting = (deviceId: string) => `device:${deviceId}:review-contacts`;

const alive = (ctx: Ctx, deviceId: string) =>
  and(eq(table.deviceId, deviceId), gt(table.usedAt, plus(ctx.clock.now(), `-${KEPT}`)));

export async function contactsOn(ctx: Ctx, deviceId: string, memberId: string): Promise<Contact[]> {
  return ctx.db
    .select({ id: table.id, name: table.name, phone: table.phone, relation: table.relation })
    .from(table)
    .where(and(alive(ctx, deviceId), eq(table.memberId, memberId)))
    .orderBy(asc(table.position));
}

export async function keepContacts(
  ctx: Ctx,
  { deviceId, memberId, userId }: { deviceId: string; memberId: string; userId: string },
  wanted: Contact[],
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await tx.delete(table).where(and(eq(table.deviceId, deviceId), eq(table.memberId, memberId)));
    const usedAt = ctx.clock.now();
    const rows = wanted.map((contact, position) => ({ ...contact, deviceId, memberId, position, usedAt }));
    if (rows.length > 0) await tx.insert(table).values(rows);
    await ctx.deviceConfig.touch([userId]);
    await forgetLater(ctx, { deviceId, userId });
  });
}

const forgetLater = (ctx: Ctx, payload: { deviceId: string; userId: string }) =>
  ctx.jobs.schedule({
    key: forgetting(payload.deviceId),
    kind: 'review.forget',
    runAt: plus(ctx.clock.now(), KEPT),
    payload,
  });

export function registerContacts(ctx: Ctx): void {
  ctx.deviceConfig.contribute('smsRecipients', async ({ deviceId }) => {
    const rows = await ctx.db
      .select({ name: table.name, phone: table.phone })
      .from(table)
      .where(alive(ctx, deviceId))
      .orderBy(asc(table.position));
    return rows;
  });
  // The hour begins anew when the numbers are used.
  ctx.bus.on('sos.started', async ({ userId }) => {
    const deviceId = (await ctx.emergencies.running(userId))?.deviceId;
    if (!deviceId) return;
    const { rowCount } = await ctx.db
      .update(table)
      .set({ usedAt: ctx.clock.now() })
      .where(alive(ctx, deviceId));
    if (rowCount) await forgetLater(ctx, { deviceId, userId });
  });
  ctx.jobs.handle('review.forget', async ({ deviceId, userId }) => {
    const isOver = lte(table.usedAt, plus(ctx.clock.now(), `-${KEPT}`));
    const { rowCount } = await ctx.db.delete(table).where(and(eq(table.deviceId, deviceId), isOver));
    if (rowCount) await ctx.deviceConfig.touch([userId]);
  });
}
