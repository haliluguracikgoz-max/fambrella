import type { FbModule } from '../../core/ctx.ts';
import { register } from './register.ts';
import { routes } from './routes.ts';

/**
 * "Nasılsın?" and "İyiyim". One question to one person, whoever asks: somebody of the family, the inactivity watch or
 * a trip that is late. It is asked again louder, then the close contacts hear of it, then the whole family.
 *
 * `questions` reads them, `ask` begins them, `escalation` is what happens without an answer, `answer` ends them, and
 * `emergency` hands over to an SOS.
 */
export const checkins: FbModule = {
  name: 'checkins',
  async register(app, ctx) {
    register(ctx);
    await routes(app, ctx);
  },
};
