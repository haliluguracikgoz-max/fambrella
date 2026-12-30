import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Appointments and birthdays. */
export const calendar: FbModule = {
  name: 'calendar',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
