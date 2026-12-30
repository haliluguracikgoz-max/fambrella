import type { FbModule } from '../../core/ctx.ts';
import { register } from './register.ts';
import { routes } from './routes.ts';

/**
 * Safety timer: "if I don't say İyiyim within 30 minutes, tell these people". `timers` holds the state and what the
 * person does with it, `clockwork` what happens when the time is up.
 */
export const timers: FbModule = {
  name: 'timers',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};
