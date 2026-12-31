import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { deviceRoutes, familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Id, Items, Nothing, Time } from '../../core/shapes.ts';
import { phoneTime } from '../../core/time.ts';
import { endLeftTimersWithOk } from '../timers/timers.ts';
import { answer, sayOk, settle, takeBack } from './answer.ts';
import { ask } from './ask.ts';
import { questionOf, questionsOf } from './questions.ts';
import { Answer, Checkin, NewCheckin, Ok, Which, type Checkin as CheckinView } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.post(
      '/checkins',
      { schema: { body: NewCheckin, response: { 200: Items(Checkin) } } },
      async ({ me, body }) => ({ items: await ask(ctx, me, body) }),
    );
    routes.get(
      '/checkins',
      { schema: { querystring: Which, response: { 200: Items(Checkin) } } },
      async ({ me, query }) => ({ items: await questionsOf(ctx, me, query.state) }),
    );
    routes.get(
      '/checkins/:id',
      { schema: { params: IdParam, response: { 200: Checkin } } },
      ({ me, params }) => questionOf(ctx, me, params.id),
    );
    routes.post(
      '/checkins/:id/answer',
      { schema: { params: IdParam, body: Answer, response: { 200: Checkin } } },
      async ({ me, params, body }) => {
        await answer(ctx, me, params.id, body);
        return questionOf(ctx, me, params.id);
      },
    );
    routes.post(
      '/checkins/:id/cancel',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => takeBack(ctx, me, params.id),
    );
    routes.post(
      '/checkins/:id/settle',
      { schema: { params: IdParam, response: { 200: Checkin } } },
      async ({ me, params }) => {
        await settle(ctx, me, params.id);
        return questionOf(ctx, me, params.id);
      },
    );
    routes.post('/ok', { schema: { body: Ok, response: { 204: Nothing } } }, async ({ me, body, id }) => {
      const now = ctx.clock.now();
      const at = body.at ? phoneTime(body.at, now) : now;
      await ctx.db.transaction(async () => {
        await endLeftTimersWithOk(ctx, me.userId, at);
        await sayOk(ctx, me, { at, note: body.note ?? null, key: body.id ?? id });
      });
    });
  });

  // The phone calls these while the app is closed: the widget, the tile, the watch, the lock screen.
  await deviceRoutes(app, ctx, (routes) => {
    const OkAt = z.object({ at: Time });
    routes.post('/ok', { schema: { body: OkAt, response: { 204: Nothing } } }, async ({ device, body }) => {
      const key = body.at.toISOString();
      const at = phoneTime(body.at, ctx.clock.now());
      await ctx.phones.heard(device, { lastActivityAt: at });
      await ctx.phones.once(device, `ok:${key}`, async () => {
        await endLeftTimersWithOk(ctx, device.userId, at);
        for (const me of await ctx.access.memberships(device.userId)) {
          await sayOk(ctx, me, { at, note: null, key });
        }
      });
    });

    const Ask = z.object({ id: Id, memberIds: z.array(Id).min(1).max(50) });
    routes.post(
      '/checkins',
      { schema: { body: Ask, response: { 200: Items(Checkin) } } },
      async ({ device, body }) => {
        await ctx.phones.heard(device);
        const items: CheckinView[] = [];
        for (const me of await ctx.access.memberships(device.userId)) {
          const family = (await ctx.access.family(me.familyId)).map((member) => member.id);
          const memberIds = body.memberIds.filter((id) => family.includes(id));
          if (memberIds.length > 0) items.push(...(await ask(ctx, me, { id: body.id, memberIds })));
        }
        if (items.length === 0) throw new AppError('not_found');
        return { items };
      },
    );
  });
}
