import type { FbModule } from '../../core/ctx.ts';
import { register } from './feed.ts';
import { routes } from './routes.ts';

/** "Akış": what happened in the family, for each person only what they may know. Entries come from `ctx.feed.add`. */
export const feed: FbModule = {
  name: 'feed',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};
