import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { deviceRoutes, familyRoutes, IdParam, MemberParam, userRoutes, type App } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { load } from './rows.ts';
import { Answer, Choice, CurrentChoice, End, HelpCall, OwnEnd, Sos, SosList } from './shapes.ts';
import { end, endFromPhone, help, respond } from './sos.ts';
import { running, seenByPerson } from './view.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await deviceRoutes(app, ctx, (routes) => {
    routes.post(
      '/sos',
      { schema: { body: HelpCall, response: { 200: SosList } } },
      async ({ device, body }) => ({ items: await help(ctx, device, body) }),
    );

    routes.post(
      '/sos/:id/end',
      { schema: { params: IdParam, body: OwnEnd, response: { 204: Nothing } } },
      ({ device, params, body }) => endFromPhone(ctx, device, params.id, body.reason),
    );
  });

  // By person and not by family: a link holds only the id, somebody may be in two families, and whoever is removed from
  // one keeps an SOS they got until it is over.
  await userRoutes(app, ctx, (routes) => {
    routes.get('/me/sos', { schema: { response: { 200: SosList } } }, async ({ user }) => ({
      items: await running(ctx, user.id),
    }));

    routes.get(
      '/me/sos/:id',
      { schema: { params: IdParam, response: { 200: Sos } } },
      async ({ user, params }) => {
        const emergency = await load(ctx, params.id);
        const view = emergency && (await seenByPerson(ctx, user.id, emergency, { withTrack: true }));
        if (!view) throw new AppError('not_found');
        return view;
      },
    );
  });

  // Whoever got it before they left may still be the one who comes.
  await familyRoutes(
    app,
    ctx,
    (routes) => {
      routes.post(
        '/sos/:id/respond',
        { schema: { params: IdParam, body: Answer, response: { 200: Sos } } },
        ({ me, user, params, body }) =>
          respond(ctx, me, params.id, {
            state: body.state,
            at: body.at ?? ctx.clock.now(),
            deviceId: user.deviceId,
            isClockRight: false,
          }),
      );
    },
    { evenAfterLeaving: true },
  );

  await familyRoutes(app, ctx, (routes) => {
    routes.post(
      '/sos/:id/end',
      { schema: { params: IdParam, body: End, response: { 200: Sos } } },
      ({ me, params, body }) => end(ctx, me, params.id, body.reason),
    );

    /** Nobody else learns whether there is a choice, so everybody else always gets the same answer. */
    const self = async (me: Member, memberId: string) => {
      const member = await ctx.access.member(me, memberId);
      if (member.id !== me.id) throw new AppError('forbidden');
    };

    routes.get(
      '/members/:mid/silent-sos',
      { schema: { params: MemberParam, response: { 200: CurrentChoice } } },
      async ({ me, params }) => {
        await self(me, params.mid);
        return ctx.emergencies.choice(me);
      },
    );

    routes.put(
      '/members/:mid/silent-sos',
      { schema: { params: MemberParam, body: Choice, response: { 200: CurrentChoice } } },
      async ({ me, params, body }) => {
        await self(me, params.mid);
        await ctx.emergencies.choose(me, body);
        return ctx.emergencies.choice(me);
      },
    );
  });
}
