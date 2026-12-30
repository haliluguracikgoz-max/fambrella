import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { answerDoses, dosesOf } from './doses.ts';
import { addMed, changeMed, medsOf, refillMed, removeMed } from './meds.ts';
import { Answer, Dose, DoseQuery, Med, MedChange, MedQuery, NewMed, Refill } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/meds',
      { schema: { querystring: MedQuery, response: { 200: Items(Med) } } },
      async ({ me, query }) => ({ items: await medsOf(ctx, me, query.memberId) }),
    );
    routes.post('/meds', { schema: { body: NewMed, response: { 200: Med } } }, ({ me, body }) =>
      addMed(ctx, me, body),
    );
    routes.patch(
      '/meds/:id',
      { schema: { params: IdParam, body: MedChange, response: { 200: Med } } },
      ({ me, params, body }) => changeMed(ctx, me, params.id, body),
    );
    routes.delete(
      '/meds/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => removeMed(ctx, me, params.id),
    );
    routes.post(
      '/meds/:id/restock',
      { schema: { params: IdParam, body: Refill, response: { 200: Med } } },
      ({ me, params, body }) => refillMed(ctx, me, params.id, body),
    );

    routes.get(
      '/doses',
      { schema: { querystring: DoseQuery, response: { 200: Items(Dose) } } },
      async ({ me, query }) => ({ items: await dosesOf(ctx, me, query) }),
    );
    routes.post(
      '/doses/:id',
      { schema: { params: IdParam, body: Answer, response: { 200: Dose } } },
      async ({ me, params, body }) => {
        const [dose] = await answerDoses(ctx, me, [params.id], body);
        if (!dose) throw new Error('An answered dose is always there');
        return dose;
      },
    );
  });
}
