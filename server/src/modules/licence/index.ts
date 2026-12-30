import { eq } from 'drizzle-orm';
import type { Ctx, FbModule } from '../../core/ctx.ts';
import type { AskStore } from '../../core/licence.ts';
import { licenceYears } from '../../db/schema/index.ts';
import { tellWhoseEndIsNear } from './ending.ts';
import { hook } from './hook.ts';
import { revenueCat } from './revenuecat.ts';
import { routes } from './routes.ts';

/** The licence of a person: showing it, asking the shop about it. What it opens and closes is in core. */
export const licence: FbModule = {
  name: 'licence',
  async register(app, ctx) {
    const { REVENUECAT_PROJECT_ID: project, REVENUECAT_KEY: key } = ctx.env;
    ctx.licence.askWith(project && key ? revenueCat(ctx, { project, key }) : standIn(ctx));
    warnOfSettings(ctx);
    const { REVENUECAT_HOOK_SECRET: secret, REVENUECAT_HOOK_AUTHORIZATION: authorization } = ctx.env;
    if (secret && authorization) await hook(app, ctx, { secret, authorization });

    ctx.cleanup.add('licence.ending', (now) => tellWhoseEndIsNear(ctx, now));
    ctx.privacy.onExport('licence', async (userId) => {
      const mine = await ctx.licence.of(userId);
      const years = await ctx.db
        .select({ boughtAt: licenceYears.boughtAt, counts: licenceYears.counts })
        .from(licenceYears)
        .where(eq(licenceYears.licenceId, mine.licenceId));
      return { ...mine, years };
    });
    await routes(app, ctx);
  },
};

/** Both are for a test, and nobody would notice that they are still on. */
function warnOfSettings({ env, log, clock }: Ctx): void {
  const { LICENCE_OPEN_UNTIL: until, LICENCE_TEST_PURCHASES } = env;
  if (until && until > clock.now()) {
    log.warn({ until }, 'LICENCE_OPEN_UNTIL is on: until then nobody has to pay');
  } else if (until) log.warn({ until }, 'LICENCE_OPEN_UNTIL is over: take the setting away');
  if (LICENCE_TEST_PURCHASES) log.warn({}, 'LICENCE_TEST_PURCHASES is on: test cards buy real licences');
}

/** Without a shop nobody can buy and nothing is renewed: what was paid ends when it ends. */
const standIn =
  (ctx: Ctx): AskStore =>
  async (_, last) => ({
    ...last,
    givesAccess: last.givesAccess && (last.paidUntil === null || last.paidUntil > ctx.clock.now()),
    years: [],
  });
