import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { Dev } from '../../core/dev.ts';
import { AppError } from '../../core/errors.ts';
import { publicRoutes, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { families } from '../../db/schema/index.ts';
import { clockMover } from './clock.ts';
import { Mail, MailQuery, Move, Now, Paid } from './shapes.ts';

export async function routes(app: App, ctx: Ctx, dev: Dev): Promise<void> {
  const moveTo = clockMover(ctx, dev);

  await publicRoutes(app, (routes) => {
    routes.get(
      '/dev/mail',
      { schema: { querystring: MailQuery, response: { 200: Items(Mail) } } },
      async ({ query: { to } }) => ({ items: dev.mails().filter((mail) => !to || mail.to === to) }),
    );

    routes.get('/dev/clock', { schema: { response: { 200: Now } } }, async () => ({ now: ctx.clock.now() }));

    routes.post('/dev/clock', { schema: { body: Move, response: { 200: Now } } }, async ({ body }) => {
      if ('to' in body) await moveTo(() => body.to);
      else await moveTo((now) => new Date(now.getTime() + body.advanceSec * 1000), body.away);
      return { now: ctx.clock.now() };
    });

    routes.post('/dev/plan', { schema: { body: Paid, response: { 204: Nothing } } }, async ({ body }) => {
      const { familyId, plan, until } = body;
      const changed = await ctx.db
        .update(families)
        .set({ plan, planUntil: until })
        .where(eq(families.id, familyId))
        .returning();
      if (changed.length === 0) throw new AppError('not_found');
      await ctx.bus.emit('family.planChanged', { familyId, plan });
    });
  });
}
