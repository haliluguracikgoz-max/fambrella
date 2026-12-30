import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { users } from '../../db/schema/index.ts';

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'account.restored': Record<never, never>;
  }
}

/**
 * An old database was put back, and now everybody chooses again, see `core/restored/restore.ts`. The same words for
 * everybody: they must not tell anybody who reads along that this person had left somebody out.
 */
export async function tellRestored(ctx: Ctx, userId: string): Promise<void> {
  await ctx.db.update(users).set({ restoredAt: null }).where(eq(users.id, userId));
  await ctx.tellPerson(userId, {
    type: 'account.restored',
    priority: 'high',
    channel: 'safety',
    title: { key: 'auth.restoredTitle' },
    body: { key: 'auth.restored' },
    tag: 'account:restored',
    link: '/sharing',
    ttl: '30d',
    buttons: [{ id: 'family', label: { key: 'auth.restoredFamily' }, link: '/family' }],
    data: {},
  });
}
