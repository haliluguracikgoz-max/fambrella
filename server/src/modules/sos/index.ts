import type { FbModule } from '../../core/ctx.ts';
import { exportOf } from './export.ts';
import { mail } from './mail.ts';
import { routes } from './routes.ts';
import { expire, forgetOld, moved, reached, remind, reportNow, respond } from './sos.ts';

/**
 * Emergencies: SOS, silent SOS and crash. Who may know of one is decided in `core/emergencies.ts`; this module keeps
 * what is told about it and tells it.
 */
export const sos: FbModule = {
  name: 'sos',
  async register(app, ctx) {
    ctx.jobs.handle('sos.report', ({ sosId }) => reportNow(ctx, sosId));
    ctx.jobs.handle('sos.again', ({ sosId, round }) => remind(ctx, sosId, round));
    ctx.jobs.handle('sos.expire', ({ sosId }) => expire(ctx, sosId));
    ctx.jobs.handle('sos.mail', ({ sosId, about }) => mail(ctx, sosId, about), { transaction: false });

    ctx.bus.on('person.reached', (event) => reached(ctx, event));
    ctx.bus.on('location.received', (event) => moved(ctx, event));

    for (const state of ['seen', 'coming'] as const) {
      ctx.actions.handle(`sos.${state}`, async ({ me, payload: { sosId }, at, deviceId }) => {
        const { person, endedAt } = await respond(ctx, me, sosId, { state, at, deviceId });
        if (endedAt) return { message: { key: 'sos.over' } };
        return state === 'coming'
          ? { message: { key: 'sos.comingDone', params: { name: person.name } } }
          : undefined;
      });
    }

    ctx.privacy.onExport('sos', (userId) => exportOf(ctx, userId));
    ctx.cleanup.add('sos', (now) => forgetOld(ctx, now));
    await routes(app, ctx);
  },
};
