import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';

/** Comes with the next commit of core: 403 with a fitting sentence for an account we have suspended. */
interface Suspensions {
  requireNotSuspended(me: Member): Promise<void> | void;
}

export async function requireNotSuspended(ctx: Ctx, me: Member): Promise<void> {
  const access: Ctx['access'] & Partial<Suspensions> = ctx.access;
  await access.requireNotSuspended?.(me);
}
