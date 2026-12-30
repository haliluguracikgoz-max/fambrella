import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** The person: profile, photo, phones, export and deletion. */
export const me: FbModule = {
  name: 'me',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
