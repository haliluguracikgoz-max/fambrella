import type { FbModule } from '../../core/ctx.ts';
import { register } from './keeping.ts';
import { routes } from './routes.ts';

/** Where somebody was during a day. */
export const history: FbModule = {
  name: 'history',
  async register(app, ctx) {
    register(ctx);
    ctx.bus.on('device.heartbeat', ({ deviceId: id, userId }) => ctx.positions.still({ id, userId }));
    await routes(app, ctx);
  },
};
