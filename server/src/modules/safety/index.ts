import type { FbModule } from '../../core/ctx.ts';
import { register } from './register.ts';
import { routes } from './routes.ts';

/**
 * Inactivity, battery, a phone that is off or out of reach, and the settings for them.
 *
 * `watch` looks after each member and decides what is due, `phoneNews` says who hears what about a phone, `hours` is
 * the time of day, and `settings` are read by other modules too. What follows from a question is in `checkins`.
 */
export const safety: FbModule = {
  name: 'safety',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};
