import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, MemberParam, type App } from '../../core/http.ts';
import { ProtectionView } from '../../core/presence.ts';
import { Nothing } from '../../core/shapes.ts';
import { change } from './change.ts';
import { sendTest } from './messages.ts';
import { SafetySettings, settingsOf } from './settings.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get(
      '/members/:mid/safety',
      { schema: { params: MemberParam, response: { 200: SafetySettings } } },
      async ({ me, params }) => {
        const person = await ctx.access.member(me, params.mid);
        ctx.access.require(me, 'safety.see', person);
        return settingsOf(ctx, person.id);
      },
    );
    routes.put(
      '/members/:mid/safety',
      { schema: { params: MemberParam, body: SafetySettings, response: { 200: SafetySettings } } },
      async ({ me, params, body }) => {
        const person = await ctx.access.member(me, params.mid);
        ctx.access.require(me, 'safety.edit', person);
        return change(ctx, me, person, body);
      },
    );
    // "Koruma durumu" of the main device.
    routes.get(
      '/members/:mid/protection',
      { schema: { params: MemberParam, response: { 200: ProtectionView } } },
      async ({ me, params }) => {
        const person = await ctx.access.member(me, params.mid);
        ctx.access.require(me, 'safety.see', person);
        return ctx.presence.protection(me, person);
      },
    );
    // A real message through the link to one's own phones: it shows that the whole way works.
    routes.post('/protection/test', { schema: { response: { 204: Nothing } } }, ({ me }) =>
      sendTest(ctx, me),
    );
  });
}
