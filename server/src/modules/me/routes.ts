import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { IdParam, userRoutes, type App } from '../../core/http.ts';
import type { SignedIn } from '../../core/identity.ts';
import { Licence } from '../../core/licence.ts';
import { uploadedFile } from '../../core/media/upload.ts';
import { line, Nothing, Time } from '../../core/shapes.ts';
import { CONSENTS } from '../../db/schema/index.ts';
import { changeMe, ProfileEdit } from './change.ts';
import { deleteAccount } from './deletion.ts';
import { devicesOf, DeviceView, endDevice, endOthers, makeMain } from './devices.ts';
import { exportOf } from './export.ts';
import { changePhoto } from './photo.ts';
import { Membership, membershipsOf, Profile, profileOf } from './profile.ts';

const Me = z.object({
  user: Profile,
  memberships: z.array(Membership),
  licence: Licence,
  /** From when on this device shows and changes who gets a silent SOS. Null: it does already. */
  silentSosFrom: Time.nullable(),
});
const Devices = z.object({ items: z.array(DeviceView) });
const KindParam = z.object({ kind: z.enum(CONSENTS) });
const Answer = z.object({ version: line(40), given: z.boolean() });
const Sure = z.object({ confirm: z.literal(true) });
const File = z.instanceof(Buffer);

/** Everything here is about the person who calls, whatever family they are in. */
export async function routes(app: App, ctx: Ctx): Promise<void> {
  const meOf = async ({ id, deviceId }: SignedIn) => ({
    user: await profileOf(ctx, id),
    memberships: await membershipsOf(ctx, id),
    licence: await ctx.licence.of(id),
    silentSosFrom: await ctx.emergencies.opensAt({ userId: id, deviceId }),
  });

  await userRoutes(app, ctx, (routes) => {
    routes.get('/me', { schema: { response: { 200: Me } } }, ({ user }) => meOf(user));

    routes.patch('/me', { schema: { body: ProfileEdit, response: { 200: Me } } }, async ({ user, body }) => {
      await changeMe(ctx, user, body);
      return meOf(user);
    });

    routes.put('/me/photo', { schema: { response: { 200: Me } } }, async (req) => {
      ctx.limits.take('me.photo', req.user.id, { max: 20, per: '1h' });
      await changePhoto(ctx, req.user.id, await uploadedFile(req));
      return meOf(req.user);
    });
    routes.delete('/me/photo', { schema: { response: { 204: Nothing } } }, ({ user }) =>
      changePhoto(ctx, user.id, null),
    );

    routes.put(
      '/me/consents/:kind',
      { schema: { params: KindParam, body: Answer, response: { 200: Me } } },
      async ({ user, params: { kind }, body }) => {
        // Without the terms there is no account: whoever no longer agrees deletes it.
        if (kind === 'terms' && !body.given) throw new AppError('invalid_request');
        await ctx.consents.set(user.id, kind, body);
        return meOf(user);
      },
    );

    routes.get('/me/devices', { schema: { response: { 200: Devices } } }, async ({ user }) => ({
      items: await devicesOf(ctx, user),
    }));
    routes.delete('/me/devices', { schema: { response: { 204: Nothing } } }, ({ user }) =>
      endOthers(ctx, user),
    );
    routes.patch(
      '/me/devices/:id',
      {
        schema: { params: IdParam, body: z.object({ main: z.literal(true) }), response: { 200: DeviceView } },
      },
      ({ user, params }) => makeMain(ctx, user, params.id),
    );
    routes.delete(
      '/me/devices/:id',
      { schema: { params: IdParam, response: { 204: Nothing } } },
      ({ user, params }) => endDevice(ctx, user, params.id),
    );

    routes.get('/me/export', { schema: { response: { 200: File } } }, async ({ user }, reply) => {
      ctx.limits.take('me.export', user.id, { max: 10, per: '1h' });
      const day = ctx.clock.now().toISOString().slice(0, 10);
      reply
        .header('content-type', 'application/json; charset=utf-8')
        .header('content-disposition', `attachment; filename="fambrella-${day}.json"`);
      return exportOf(ctx, user.id);
    });
    routes.delete('/me', { schema: { body: Sure, response: { 204: Nothing } } }, ({ user }) =>
      deleteAccount(ctx, user.id),
    );
  });
}
