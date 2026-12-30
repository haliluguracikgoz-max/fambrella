import type { AskStore } from '../../core/licence.ts';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** The licence of a person: showing it, and asking the store about it. What it opens and closes is in core. */
export const licence: FbModule = {
  name: 'licence',
  async register(app, ctx) {
    ctx.licence.askWith(standIn(ctx));
    ctx.privacy.onExport('licence', (userId) => ctx.licence.of(userId));
    await routes(app, ctx);
  },
};

/** Without a store nobody can buy and nothing is renewed: what was paid ends when it ends. */
const standIn =
  (ctx: Ctx): AskStore =>
  async (_, last) => ({
    ...last,
    givesAccess: last.givesAccess && (last.paidUntil === null || last.paidUntil > ctx.clock.now()),
  });
