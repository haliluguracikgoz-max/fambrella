import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyRequest,
  FastifyTypeProvider,
  RawServerDefault,
} from 'fastify';
import { z } from 'zod';
import type { Member } from './access.ts';
import { askedOn, byHand } from './asking.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import type { Reader } from './i18n.ts';
import { identifyDevice, identifyUser, type DeviceCaller, type SignedIn } from './identity.ts';
import { networkOf } from './limits.ts';
import { Id } from './shapes.ts';

/** Request parts are decoded and responses encoded with zod, so handlers are typed by their schemas. */
export interface ZodTypes extends FastifyTypeProvider {
  validator: this['schema'] extends z.ZodType ? z.output<this['schema']> : unknown;
  serializer: this['schema'] extends z.ZodType ? z.output<this['schema']> : unknown;
}
export type App = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  FastifyBaseLogger,
  ZodTypes
>;

declare module 'fastify' {
  interface FastifyRequest {
    /** The person who calls. On user and family routes. */
    user: SignedIn;
    /** Their membership in the family of this address. On family routes. */
    me: Member;
    /** The phone that calls. On device routes. */
    device: DeviceCaller;
    /** Who reads the answer, for texts in the right language. */
    reader: Reader;
  }
}

type Routes = (routes: App) => void | Promise<void>;

/** Routes without sign-in below `/v1`. They need their own rate limit. */
export async function publicRoutes(app: App, routes: Routes): Promise<void> {
  await app.register(async (scope: App) => routes(scope), { prefix: '/v1' });
}

/** Routes below `/v1` for a signed-in person: `req.user`. Closed when their licence has ended, see `core/gate.ts`. */
export async function userRoutes(app: App, ctx: Ctx, routes: Routes): Promise<void> {
  await app.register(
    async (scope: App) => {
      scope.addHook('onRequest', async (req) => signIn(ctx, req));
      noteWhoAsks(scope, ctx);
      await routes(scope);
    },
    { prefix: '/v1' },
  );
}

/**
 * Routes below `/v1/families/:fid`. Only active members get through, as `req.me`; for everybody else the family does
 * not exist. The body is looked at only afterwards.
 *
 * `evenAfterLeaving`: also somebody who left or was removed, or whose family was deleted, as long as an SOS that is
 * still open belongs to them. Then `req.me.hasLeft` is true, and what else is in the family is none of their business.
 */
export async function familyRoutes(
  app: App,
  ctx: Ctx,
  routes: Routes,
  { evenAfterLeaving = false } = {},
): Promise<void> {
  const membership = async (userId: string, familyId: string): Promise<Member> => {
    if (!Id.safeParse(familyId).success) throw new AppError('not_found');
    const isHere = (member: Member) => member.familyId === familyId;
    const member =
      (await ctx.access.memberships(userId)).find(isHere) ??
      (evenAfterLeaving ? (await ctx.emergencies.stillIn(userId)).find(isHere) : undefined);
    if (!member) throw new AppError('not_found');
    return member;
  };
  await app.register(
    async (scope: App) => {
      scope.addHook('onRequest', async (req) => {
        await signIn(ctx, req);
        req.me = await membership(req.user.id, (req.params as { fid: string }).fid);
      });
      noteWhoAsks(scope, ctx);
      await routes(scope);
    },
    { prefix: '/v1/families/:fid' },
  );
}

/** Routes below `/v1/device` for the native code of a phone: `req.device`. */
export async function deviceRoutes(app: App, ctx: Ctx, routes: Routes): Promise<void> {
  await app.register(
    async (scope: App) => {
      scope.addHook('onRequest', async (req) => {
        req.device = await identifyDevice(ctx, req.headers.authorization);
        req.reader = req.device;
        await ctx.licence.admit(req.device.userId, routeOf(req));
      });
      noteWhoAsks(scope, ctx, ['/ok', '/checkins', '/actions']);
      await routes(scope);
    },
    { prefix: '/v1/device' },
  );
}

/**
 * Everything knows on which device it is asked, because during a silent SOS not every device of the person shows the
 * same. Whatever is changed in the app somebody does with their own hand. The native code of a phone calls by itself
 * most of the time, so there it is `only` the buttons of the widget, the watch and the notifications. What waited for
 * the internet says when it was.
 */
function noteWhoAsks(scope: App, ctx: Ctx, only?: string[]): void {
  scope.addHook('onRoute', (route) => {
    const isRead = route.method === 'GET' || route.method === 'HEAD';
    const isAct = !isRead && (!only || only.includes(route.routePath));
    const { handler } = route;
    route.handler = function asked(req, reply) {
      const from = only
        ? { userId: req.device.userId, deviceId: req.device.id }
        : { userId: req.user.id, deviceId: req.user.deviceId };
      if (!isAct) return askedOn(from, () => handler.call(this, req, reply));
      const { at: said } = (req.body ?? {}) as { at?: unknown };
      const act = { ...from, at: said instanceof Date ? said : ctx.clock.now() };
      return byHand(ctx, act, async () => handler.call(this, req, reply));
    };
  });
}

/**
 * Whom a limit counts when nobody is signed in: the network the call comes from, so a household counts as one, and so
 * do all phones behind the same address of a mobile network. The website names its visitor in the same header.
 */
export function callerOf(ctx: Ctx, req: FastifyRequest): string {
  const header = ctx.env.CLIENT_IP_HEADER;
  const named = header === undefined ? undefined : req.headers[header];
  return networkOf(typeof named === 'string' ? named.trim() : req.ip);
}

async function signIn(ctx: Ctx, req: FastifyRequest): Promise<void> {
  req.user = await identifyUser(ctx, req.headers.authorization);
  req.reader = req.user;
  await ctx.licence.admit(req.user.id, routeOf(req));
}

/** As `core/gate.ts` names it, for example `GET /v1/families/:fid`. */
export const routeOf = ({ method, routeOptions }: FastifyRequest) =>
  `${method} ${routeOptions.url?.replace(/\/$/, '')}`;

/** The path parameter of most routes. An id that cannot exist is simply not found. */
export const IdParam = z.object({ id: Id });
export const MemberParam = z.object({ mid: Id });

/** Tells zod problems to the developer without repeating what the person typed. */
export function invalidRequest(error: z.ZodError, part = 'body'): AppError {
  const issues = error.issues
    .slice(0, 10)
    .map((issue) => ({ path: [part, ...issue.path].join('.'), problem: issue.code }));
  return new AppError('invalid_request', { details: { issues } });
}

export function useZod(app: FastifyInstance): App {
  app.setValidatorCompiler<z.ZodType>(({ schema, httpPart }) => (data) => {
    const result = z.safeDecode(schema, data as never);
    if (result.success) return { value: result.data };
    // A path that cannot belong to anything is "not found", like any other id we do not know.
    return {
      error: httpPart === 'params' ? new AppError('not_found') : invalidRequest(result.error, httpPart),
    };
  });
  app.setSerializerCompiler<z.ZodType>(
    ({ schema }) =>
      (data) =>
        JSON.stringify(z.encode(schema, data)),
  );

  app.addHook('onRoute', (route) => {
    if (route.method === 'HEAD' || route.method === 'OPTIONS' || route.websocket) return;
    const response = route.schema?.response as Record<string, unknown> | undefined;
    if (!response) throw new Error(`${String(route.method)} ${route.url} does not describe its response`);
    if (Object.keys(response).join() !== '204') return;
    const before = route.preHandler ?? [];
    route.preHandler = [
      async (_req, reply) => void reply.code(204),
      ...(Array.isArray(before) ? before : [before]),
    ];
  });
  return app.withTypeProvider<ZodTypes>();
}
