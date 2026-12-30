import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';
import { answer, exportOf, finish, forgetOld, heard, isRinging, ringAgain, settle } from './sirens.ts';

/** Sounding a siren on the phone of somebody who does not hear it otherwise. */
export const sirens: FbModule = {
  name: 'sirens',
  async register(app, ctx) {
    ctx.jobs.handle('siren.settle', ({ sirenId }) => settle(ctx, sirenId));
    ctx.jobs.handle('siren.again', ({ sirenId, round }) => ringAgain(ctx, sirenId, round));
    ctx.jobs.handle('siren.over', ({ sirenId }) => finish(ctx, sirenId));
    ctx.bus.on('link.receipt', (receipt) => heard(ctx, receipt));
    ctx.actions.handle('siren.answer', async ({ me, payload: { sirenId }, at, deviceId }) => {
      const isTold = await answer(ctx, me, sirenId, { at, deviceId });
      return isTold ? { message: { key: 'sirens.answerDone' } } : undefined;
    });
    ctx.privacy.onExport('sirens', (userId) => exportOf(ctx, userId));
    ctx.cleanup.add('sirens', (now) => forgetOld(ctx, now));
    ctx.licence.whileRunning('sirens', (userId) => isRinging(ctx, userId));
    await routes(app, ctx);
  },
};
