import { z } from 'zod';
import type { FbModule } from '../../core/ctx.ts';
import * as assigned from './assigned.ts';
import * as leaving from './leaving.ts';
import { tasksOf } from './reading.ts';
import { routes } from './routes.ts';
import { Task } from './shapes.ts';

/** Shopping and to-do lists. */
export const lists: FbModule = {
  name: 'lists',
  async register(app, ctx) {
    ctx.today.contribute('tasks', z.array(Task), (me, day) => tasksOf(ctx, me, day));
    assigned.register(ctx);
    leaving.register(ctx);
    await routes(app, ctx);
  },
};
