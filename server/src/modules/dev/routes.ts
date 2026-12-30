import type { Ctx } from '../../core/ctx.ts';
import type { Dev } from '../../core/dev.ts';
import { publicRoutes, type App } from '../../core/http.ts';
import { TRIAL } from '../../core/licence.ts';
import { Items, Nothing } from '../../core/shapes.ts';
import { plus } from '../../core/time.ts';
import { clockMover } from './clock.ts';
import { Licensed, Mail, MailQuery, Move, Now } from './shapes.ts';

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

    routes.post(
      '/dev/licence',
      { schema: { body: Licensed, response: { 204: Nothing } } },
      async ({ body: { email, state, until, kind } }) => {
        const now = ctx.clock.now();
        const none = {
          paidUntil: null,
          renews: false,
          givesAccess: false,
          yearsUntil: null,
          store: null,
          checkedAt: null,
        };
        if (state === 'active' && !until) await ctx.licence.grant(email);
        else if (state === 'active') {
          const bought =
            kind === 'year' ? { yearsUntil: until } : { paidUntil: until, givesAccess: true, renews: true };
          await ctx.licence.set(email, { ...none, ...bought, store: 'play', checkedAt: now });
        } else {
          const ends = state === 'ended' ? now : (until ?? plus(now, TRIAL));
          await ctx.licence.set(email, { ...none, trialStartedAt: plus(ends, `-${TRIAL}`) });
        }
      },
    );
  });
}
