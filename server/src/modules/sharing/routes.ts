import { z } from 'zod';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { familyRoutes, type App } from '../../core/http.ts';
import { Id } from '../../core/shapes.ts';
import { settingAt, type ShareChange } from '../../core/sight.ts';
import { tellAdmins } from './limits.ts';
import { Change, Locations, MemberShare, Shares } from './shapes.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  const withOthers = async (me: Member): Promise<MemberShare[]> => {
    const now = ctx.clock.now();
    return [...(await ctx.shares.settings(me))].map(([memberId, { mine, theirs }]) => {
      const { mode, modeChosen: chosen, tempMode, tempUntil } = mine;
      const [from, to] = [settingAt(mine, now)?.mode ?? 'off', settingAt(theirs, now)?.mode ?? 'off'];
      return {
        memberId,
        mine: {
          mode,
          chosen,
          temp: tempMode && tempUntil && tempUntil > now ? { mode: tempMode, until: tempUntil } : null,
        },
        theirs: { mode: to },
        // From the switches alone: that somebody sees more because of a silent SOS must not show here.
        visible: from !== 'off' && to !== 'off',
      };
    });
  };

  const sharesOf = async (me: Member) => ({
    items: await withOthers(me),
    myCircle: await ctx.positions.ownCircle(me.userId),
  });

  const change = async (me: Member, wanted: ShareChange, apply: () => Promise<void>) => {
    if (wanted.temp && wanted.temp.until <= ctx.clock.now()) {
      throw new AppError('invalid_request', { text: { key: 'sharing.endIsOver' } });
    }
    await ctx.db.transaction(async () => {
      const before = await ctx.shares.settings(me);
      await apply();
      if (me.role === 'child') await tellAdmins(ctx, me, before, await ctx.shares.settings(me));
    });
  };

  await familyRoutes(app, ctx, (routes) => {
    routes.get('/locations', { schema: { response: { 200: Locations } } }, async ({ me }) =>
      ctx.positions.current(me, await ctx.access.family(me.familyId)),
    );

    routes.get('/shares', { schema: { response: { 200: Shares } } }, async ({ me }) => sharesOf(me));

    routes.put('/shares', { schema: { body: Change, response: { 200: Shares } } }, async ({ me, body }) => {
      await change(me, body, () => ctx.shares.changeAll(me, body));
      return sharesOf(me);
    });

    routes.put(
      '/shares/:memberId',
      { schema: { params: z.object({ memberId: Id }), body: Change, response: { 200: MemberShare } } },
      async ({ me, params, body }) => {
        const other = await ctx.access.member(me, params.memberId);
        await change(me, body, () => ctx.shares.change(me, [other], body));
        const share = (await withOthers(me)).find(({ memberId }) => memberId === other.id);
        // Nobody shares with themselves.
        if (!share) throw new AppError('invalid_request');
        return share;
      },
    );
  });
}
