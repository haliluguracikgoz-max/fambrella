import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, type App } from '../../core/http.ts';
import { Day } from '../../core/shapes.ts';
import { localDay } from '../../core/time.ts';

/** Each part was already checked against the schema of the module it comes from. */
const Items = z.array(z.unknown());
const Today = z.object({
  day: Day,
  doses: Items,
  events: Items,
  tasks: Items,
  trips: Items,
  timers: Items,
  myMood: z.unknown(),
});

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    routes.get('/today', { schema: { response: { 200: Today } } }, async ({ me }) => {
      const day = localDay(ctx.clock.now(), me.timezone);
      const parts = await ctx.today.of(me, day);
      const list = (part: keyof typeof parts) => (parts[part] ?? []) as unknown[];
      return {
        day,
        doses: list('doses'),
        events: list('events'),
        tasks: list('tasks'),
        trips: list('trips'),
        timers: list('timers'),
        myMood: parts.myMood ?? null,
      };
    });
  });
}
