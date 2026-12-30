import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** What the native code of a phone calls while the app is closed. */
export const device: FbModule = {
  name: 'device',
  async register(app, ctx) {
    await routes(app, ctx);
  },
};
