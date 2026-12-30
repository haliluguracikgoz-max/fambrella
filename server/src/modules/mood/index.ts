import type { FbModule } from '../../core/ctx.ts';
import { register } from './mood.ts';
import { routes } from './routes.ts';

/**
 * One of five faces a day. This module is also the example to copy from: routes with schemas, a permission, a
 * notification, a feed entry, a bus event, a part of "today", a reminder on the phone, export, and tests.
 */
export const mood: FbModule = {
  name: 'mood',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};
