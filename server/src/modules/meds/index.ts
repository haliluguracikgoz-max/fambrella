import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { FbModule } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { doses, meds as table, members } from '../../db/schema/index.ts';
import { heard } from './answers.ts';
import { dosesOf, isReminded, onClock, onHeld, onTaken } from './doses.ts';
import { nextDoseFor, onButton, remindersFor } from './phone.ts';
import { activeMember, alone, viewersOf } from './people.ts';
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
    ctx.jobs.handle('meds.held', ({ memberId }) => onHeld(ctx, memberId));
    ctx.jobs.handle('meds.stock', async ({ memberId }) => {
      const person = await activeMember(ctx, memberId);
      if (person) await alone(ctx, memberId, () => checkStock(ctx, person));
    });
    ctx.bus.on('person.timezone', async ({ userId }) => {
      for (const { id } of await ctx.access.memberships(userId)) await onClock(ctx, id, startedAt);
    });

    // At once and all of it. "Taken" next to a stock that has not changed yet would say that something was held back.
    ctx.bus.on('silence.over', async ({ userId }) => {
      for (const { id } of await ctx.access.memberships(userId)) await onHeld(ctx, id);
    });

    ctx.licence.alsoStops(async (person, rest) => {
      if (!(await isReminded(ctx, person))) return null;
      return {
        to: await viewersOf(ctx, person),
        channel: 'meds',
        body: { key: 'meds.stopped', params: { rest } },
      };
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
      const written = await ctx.db.select().from(doses).where(inArray(doses.memberId, ids));
      const now = ctx.clock.now();
      const isAway = await ctx.emergencies.isAway(userId);
      return rows.map((med) => ({
        ...med,
        // Whom we told what is not in it, and that an answer is held back must not be read anywhere.
        doses: written
          .filter((dose) => dose.medId === med.id)
          .map((dose) => (isAway ? dose : heard(dose, now)))
          .map(({ day, time, dueAt, state, at, byId }) => ({ day, time, dueAt, state, at, byId })),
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
