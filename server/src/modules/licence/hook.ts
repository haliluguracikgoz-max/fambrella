import { createHmac } from 'node:crypto';
import { lt } from 'drizzle-orm';
import { z } from 'zod';
import { safeEqual } from '../../core/crypto.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { publicRoutes, type App } from '../../core/http.ts';
import { plus } from '../../core/time.ts';
import { storeEvents } from '../../db/schema/index.ts';

/** How far apart their clock and ours may be. They sign every try anew. */
const FRESH_MS = 5 * 60_000;
/** They try for 80 minutes, and somebody may send an old one again by hand. */
const KEPT = '30d';

const Ids = z.array(z.string()).default([]);
/** 16 bytes of a hash and not a UUID by the book, as `Id` wants it. */
const LicenceId = z.guid();
/** Whom it is about, and nothing of what they say has happened: that we ask, see `revenuecat.ts`. */
const Message = z.object({
  event: z.object({
    id: z.string().min(1).max(200),
    app_user_id: z.string().default(''),
    original_app_user_id: z.string().default(''),
    aliases: Ids,
    /** A subscription went from one person to another. Both have to be asked about. */
    transferred_from: Ids,
    transferred_to: Ids,
  }),
});

const Heard = z.object({ ok: z.literal(true) });

/** `t=<seconds>,v1=<HMAC-SHA256 of "<seconds>.<body>">` */
function isSigned(header: unknown, body: Buffer, secret: string, now: Date): boolean {
  const [, at = '', signature = ''] = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(String(header)) ?? [];
  if (!at || Math.abs(now.getTime() - Number(at) * 1000) > FRESH_MS) return false;
  return safeEqual(signature, createHmac('sha256', secret).update(`${at}.`).update(body).digest('hex'));
}

/** RevenueCat calls when somebody has bought, renewed, cancelled or got their money back. */
export async function hook(
  app: App,
  ctx: Ctx,
  { secret, authorization }: { secret: string; authorization: string },
): Promise<void> {
  ctx.cleanup.add('store.events', async (now) => {
    await ctx.db.delete(storeEvents).where(lt(storeEvents.at, plus(now, `-${KEPT}`)));
  });

  await publicRoutes(app, (routes) => {
    // The signature is about the bytes as they came.
    routes.removeContentTypeParser('application/json');
    routes.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_, body, done) =>
      done(null, body),
    );

    // For them any other status than 200 is a failure.
    routes.post('/hooks/revenuecat', { schema: { response: { 200: Heard } } }, async ({ headers, body }) => {
      const now = ctx.clock.now();
      const isTheirs =
        Buffer.isBuffer(body) &&
        safeEqual(headers.authorization ?? '', authorization) &&
        isSigned(headers['x-revenuecat-webhook-signature'], body, secret, now);
      if (!isTheirs) throw new AppError('unauthorized');
      const { event } = Message.parse(JSON.parse(body.toString()));
      const {
        app_user_id: one,
        original_app_user_id: first,
        aliases,
        transferred_from,
        transferred_to,
      } = event;
      const people = [one, first, ...aliases, ...transferred_from, ...transferred_to];
      await ctx.db.transaction(async (tx) => {
        const { rowCount } = await tx
          .insert(storeEvents)
          .values({ id: event.id, at: now })
          .onConflictDoNothing();
        if (!rowCount) return;
        // Whoever opened the shop without an account has an id that is none of ours.
        const ours = new Set(people.filter((id) => LicenceId.safeParse(id).success));
        for (const licenceId of ours) await ctx.licence.checkSoon(licenceId);
      });
      return { ok: true as const };
    });
  });
}
