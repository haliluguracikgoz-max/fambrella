import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, IdParam, type App } from '../../core/http.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { addItem, clearDone, editItem, removeItem } from './items.ts';
import { addList, editList, listsOf, removeList } from './lists.ts';
import { suggestionsOf } from './reading.ts';
import {
  Clearing,
  ItemEdit,
  ItemParam,
  ItemView,
  KindQuery,
  ListEdit,
  ListView,
  NewItem,
  NewList,
  Removal,
  Suggestion,
} from './shapes.ts';

/** The lists belong to the whole family, like the one on the fridge: everybody reads and writes them. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get('/lists', { schema: { response: { 200: Items(ListView) } } }, async ({ me }) => ({
      items: await listsOf(ctx, me.familyId),
    }));

    routes.post('/lists', { schema: { body: NewList, response: { 200: ListView } } }, ({ me, body }) =>
      addList(ctx, me, body),
    );

    routes.get(
      '/lists/suggestions',
      { schema: { querystring: KindQuery, response: { 200: Items(Suggestion) } } },
      async ({ me, query }) => ({ items: await suggestionsOf(ctx, me, query.kind) }),
    );

    routes.patch(
      '/lists/:id',
      { schema: { params: IdParam, body: ListEdit, response: { 200: ListView } } },
      ({ me, params, body }) => editList(ctx, me, params.id, body),
    );

    routes.delete(
      '/lists/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ me, params }) => removeList(ctx, me, params.id),
    );

    routes.post(
      '/lists/:id/items',
      { schema: { params: IdParam, body: NewItem, response: { 200: ItemView.nullable() } } },
      ({ me, params, body }) => addItem(ctx, me, params.id, body),
    );

    routes.patch(
      '/lists/:id/items/:itemId',
      { schema: { params: ItemParam, body: ItemEdit, response: { 200: ItemView.nullable() } } },
      ({ me, params, body }) => editItem(ctx, me, params.id, params.itemId, body),
    );

    routes.delete(
      '/lists/:id/items/:itemId',
      { schema: { params: ItemParam, querystring: Removal, response: { 204: Nothing } } },
      ({ me, params, query }) => removeItem(ctx, me, params.id, params.itemId, query.at),
    );

    routes.post(
      '/lists/:id/clear-done',
      { schema: { params: IdParam, body: Clearing, response: { 200: ListView } } },
      ({ me, params, body }) => clearDone(ctx, me, params.id, body),
    );
  });
}
