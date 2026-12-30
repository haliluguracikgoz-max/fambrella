import type { FastifyRequest } from 'fastify';
import type { Ctx } from '../../core/ctx.ts';
import { networkOf } from '../../core/limits.ts';

/** Who calls without being signed in, as well as we can tell: a household, or a phone on the move. Only for limits. */
export function callerOf(ctx: Ctx, req: FastifyRequest): string {
  const { CLIENT_IP_HEADER: header } = ctx.env;
  const named = header === undefined ? undefined : req.headers[header.toLowerCase()];
  return networkOf(typeof named === 'string' ? named.trim() : req.ip);
}
