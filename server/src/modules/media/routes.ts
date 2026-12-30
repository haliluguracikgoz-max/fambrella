import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { familyRoutes, IdParam, publicRoutes, type App } from '../../core/http.ts';
import { identifyUser } from '../../core/identity.ts';
import { recognize } from '../../core/media/types.ts';
import { Id } from '../../core/shapes.ts';
import type { Duration } from '../../core/time.ts';

/** A phone may lose its connection right after the file and send the message days later. */
const UNUSED_FOR: Duration = '7d';

const Uploaded = z.object({ mediaId: Id, url: z.string() });
/** Of an address that `ctx.media.photoUrl` made. */
const Signature = z.object({ until: z.string().max(20).optional(), key: z.string().max(64).optional() });
const Bytes = z.instanceof(Buffer);

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await familyRoutes(app, ctx, (routes) => {
    /** What kind of file it is, is seen from its content and not from what the phone says about it. */
    routes.post('/media', { schema: { response: { 200: Uploaded } } }, async (req) => {
      const { userId, familyId, id } = req.me;
      ctx.limits.take('media.upload', id, { max: 60, per: '10m' });
      const file = await req.file();
      const bytes = await file?.toBuffer().catch((error: { code?: string }) => {
        if (error.code !== 'FST_REQ_FILE_TOO_LARGE') throw error;
        throw new AppError('invalid_request', { text: { key: 'common.fileTooLarge' } });
      });
      if (!bytes) throw new AppError('invalid_request');
      const type = recognize(bytes);
      const found = [...ctx.media.kinds()].find(
        ([, kind]) => kind.upload && type !== null && kind.types.includes(type),
      );
      if (!found) throw new AppError('invalid_request', { text: { key: 'common.fileNotSupported' } });
      const stored = await ctx.media.store({ kind: found[0], bytes, ownerId: userId, familyId });
      await ctx.media.keep(stored.id, UNUSED_FOR);
      return { mediaId: stored.id, url: `${ctx.env.API_URL}/v1/media/${stored.id}` };
    });
  });

  // Whoever has an address with a signature needs no sign-in: Android fetches the pictures of notifications itself.
  await publicRoutes(app, (routes) => {
    routes.get(
      '/media/:id',
      { schema: { params: IdParam, querystring: Signature, response: { 200: Bytes } } },
      async (req, reply) => {
        const { id } = req.params;
        const { until, key } = req.query;
        if (until === undefined || key === undefined) {
          const user = await identifyUser(ctx, req.headers.authorization);
          const { bytes, mime } = await ctx.media.read(id, user.id);
          reply.header('content-type', mime);
          return bytes;
        }
        const { bytes, mime } = await ctx.media.readSigned(id, until, key);
        // The file behind an id never changes.
        reply.header('content-type', mime).header('cache-control', 'private, max-age=2592000, immutable');
        return bytes;
      },
    );
  });
}
