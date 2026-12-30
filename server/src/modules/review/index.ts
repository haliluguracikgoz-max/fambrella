import type { FbModule } from '../../core/ctx.ts';
import { registerContacts } from './contacts.ts';
import { play } from './play.ts';

/**
 * For whoever tests the app for a shop, see "Review accounts" in `docs/api/core.md`: their family is prepared when they
 * sign in, and its second member lives here in the server. It acts only through the public API, as itself, and only while
 * a tester is there.
 */
export const review: FbModule = {
  name: 'review',
  async register(app, ctx) {
    registerContacts(ctx);
    play(app, ctx);
  },
};
