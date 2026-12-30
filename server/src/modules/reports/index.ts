import { eq, lt, or, sql } from 'drizzle-orm';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { familyRoutes } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { reports as table, users, type ReportOutcome } from '../../db/schema/index.ts';
import { removeMessage } from '../chat/messages.ts';
import { closeAccount } from '../me/deletion.ts';
import { removePhoto } from '../me/photo.ts';
import { hoursFor } from './desk.ts';
import { NewReport, report } from './report.ts';

/** What people tell us about a message, a photo or a person. We read it with `scripts/reports.ts`. */
export const reports: FbModule = {
  name: 'reports',
  async register(app, ctx) {
    ctx.jobs.handle('reports.mail', ({ reportId }) => tellUs(ctx, reportId), { transaction: false });
    ctx.jobs.handle('reports.suspend', ({ reportId }) => decide(ctx, reportId, 'suspended'));
    ctx.jobs.handle('reports.restore', ({ reportId }) => decide(ctx, reportId, 'nothing'));
    ctx.jobs.handle('reports.closeAccount', ({ reportId }) => decide(ctx, reportId, 'closed'));
    ctx.jobs.handle('reports.remove', ({ reportId }) => remove(ctx, reportId));

    // The same sentence for everybody, whether there is a report or not.
    ctx.privacy.onExport('reports', async (userId) => {
      const [reader] = await ctx.db
        .select({ lang: users.lang, timezone: users.timezone })
        .from(users)
        .where(eq(users.id, userId));
      return reader ? ctx.t(reader, 'reports.export') : null;
    });

    // The report stays, because whoever is reported could otherwise make it disappear. Who it was does not.
    ctx.privacy.onDelete('reports', async (userId) => {
      const nameless = (whose: 'by' | 'about') =>
        sql`${table.content} || jsonb_build_object(${whose}::text, 'A deleted account')`;
      await ctx.db
        .update(table)
        .set({ content: nameless('by') })
        .where(eq(table.reporterId, userId));
      await ctx.db
        .update(table)
        .set({ content: nameless('about') })
        .where(eq(table.userId, userId));
    });
    ctx.cleanup.add('reports', (now) =>
      ctx.db
        .delete(table)
        .where(or(lt(table.closedAt, plus(now, '-90d')), lt(table.createdAt, plus(now, '-365d')))),
    );

    await familyRoutes(app, ctx, (routes) => {
      routes.post('/reports', { schema: { body: NewReport, response: { 204: Nothing } } }, ({ me, body }) =>
        report(ctx, me, body),
      );
    });
  },
};

/** Says that there is a report, and nothing of what is in it: a mailbox is not the place for that. */
async function tellUs(ctx: Ctx, reportId: string): Promise<void> {
  const [row] = await ctx.db
    .select({ id: table.id, kind: table.kind, reason: table.reason, isTest: users.review })
    .from(table)
    .leftJoin(users, eq(users.id, table.reporterId))
    .where(eq(table.id, reportId));
  if (!row) return;
  const to = ctx.env.MAIL_REPLY_TO;
  if (!to) {
    ctx.log.warn({}, 'a report is waiting, but there is no MAIL_REPLY_TO to tell about it');
    return;
  }
  const { isTest, ...facts } = row;
  const params = { ...facts, hours: hoursFor(row.reason), from: isTest ? 'test' : 'family' };
  await ctx.mailer.send({
    kind: 'report',
    to,
    key: `report:${row.id}`,
    reader: { lang: 'en', timezone: 'UTC' },
    subject: { key: 'reports.mailSubject', params },
    preview: { key: 'reports.mailReason', params },
    title: { key: 'reports.mailTitle', params },
    paragraphs: [
      { key: 'reports.mailReason', params },
      { key: 'reports.mailHow', params },
    ],
  });
}

async function decide(ctx: Ctx, reportId: string, outcome: ReportOutcome): Promise<void> {
  const [row] = await ctx.db
    .update(table)
    .set({ closedAt: ctx.clock.now(), outcome })
    .where(eq(table.id, reportId))
    .returning({ userId: table.userId });
  if (!row?.userId) return;
  if (outcome === 'closed') return closeAccount(ctx, row.userId);
  const { accounts } = ctx;
  await (outcome === 'suspended' ? accounts.suspend(row.userId) : accounts.restore(row.userId));
  // An open screen says so before the person has written something for nothing.
  ctx.ws.toPerson(row.userId, { type: 'family.changed', data: {} });
}

/** The copy in the report stays: whoever decides about it later, or the authorities, need to see what it was. */
async function remove(ctx: Ctx, reportId: string): Promise<void> {
  const now = ctx.clock.now();
  const outcome = sql<ReportOutcome>`coalesce(${table.outcome}, 'nothing')`;
  const [row] = await ctx.db
    .update(table)
    .set({ closedAt: now, removedAt: now, outcome })
    .where(eq(table.id, reportId))
    .returning({ userId: table.userId, content: table.content });
  if (!row) return;
  const { message, photoId } = row.content;
  if (message) await removeMessage(ctx, message.id);
  if (photoId && row.userId) await removePhoto(ctx, row.userId, photoId);
}
