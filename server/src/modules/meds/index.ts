import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { doses, meds as table, members } from '../../db/schema/index.ts';
import { dosesOf, onClock, onTaken } from './doses.ts';
import { nextDoseFor, onButton, remindersFor } from './phone.ts';
import { activeMember, alone } from './people.ts';
import { routes } from './routes.ts';
import { Dose } from './shapes.ts';
import { checkStock } from './stock.ts';

/** Long enough to compare with last year, and not for ever. */
const KEPT_FOR = '400d';

/** Medicines, doses and stock. */
export const meds: FbModule = {
  name: 'meds',
  async register(app, ctx) {
    const startedAt = ctx.clock.now();
    ctx.jobs.handle('meds.clock', ({ memberId }) => onClock(ctx, memberId, startedAt));
    ctx.jobs.handle('meds.taken', ({ memberId, dueAt }) => onTaken(ctx, memberId, new Date(dueAt)));
    ctx.jobs.handle('meds.stock', async ({ memberId }) => {
      const person = await activeMember(ctx, memberId);
      if (person) await alone(ctx, memberId, () => checkStock(ctx, person));
    });
    ctx.bus.on('person.timezone', async ({ userId }) => {
      for (const { id } of await ctx.access.memberships(userId)) await onClock(ctx, id, startedAt);
    });

    ctx.actions.handle('meds.answer', (call) => onButton(ctx, call));
    ctx.deviceConfig.contribute('reminders', (owner) => remindersFor(ctx, owner));
    ctx.deviceConfig.contribute('summaryNextDose', (owner) => nextDoseFor(ctx, owner));
    ctx.today.contribute('doses', z.array(Dose), (me, day) =>
      dosesOf(ctx, me, { memberId: me.id, from: day, to: day }),
    );

    ctx.privacy.onExport('medicines', async (userId) => {
      const mine = await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, userId));
      const ids = mine.map((member) => member.id);
      if (ids.length === 0) return [];
      const rows = await ctx.db.select().from(table).where(inArray(table.memberId, ids));
      const taken = await ctx.db.select().from(doses).where(inArray(doses.memberId, ids));
      return rows.map((med) => ({
        ...med,
        doses: taken.filter((dose) => dose.medId === med.id),
      }));
    });
    ctx.cleanup.add('medicines', async (now) => {
      await ctx.db.delete(doses).where(lt(doses.dueAt, plus(now, `-${KEPT_FOR}`)));
      // Whoever has left cannot reach their medicines any more, and nobody else may.
      const left = ctx.db.select({ id: members.id }).from(members).where(eq(members.status, 'left'));
      await ctx.db.delete(table).where(inArray(table.memberId, left));
      const empty = sql`not exists (select 1 from ${doses} where ${doses.medId} = ${table.id})`;
      await ctx.db.delete(table).where(and(lt(table.deletedAt, plus(now, '-1d')), empty));
    });

    await routes(app, ctx);
  },
};
