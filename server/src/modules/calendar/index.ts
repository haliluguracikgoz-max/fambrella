import { z } from 'zod';
import type { FbModule } from '../../core/ctx.ts';
import { eventsIn } from './events.ts';
import * as leaving from './leaving.ts';
import { phoneReminders } from './reminders.ts';
import { routes } from './routes.ts';
import { EventView } from './shapes.ts';

/** Appointments and birthdays. */
export const calendar: FbModule = {
  name: 'calendar',
  async register(app, ctx) {
    ctx.deviceConfig.contribute('reminders', (owner) => phoneReminders(ctx, owner));
    ctx.today.contribute('events', z.array(EventView), (me, day) => eventsIn(ctx, me, day, day));
    leaving.register(ctx);
    await routes(app, ctx);
  },
};
