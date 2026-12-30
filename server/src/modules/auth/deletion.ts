import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { users } from '../../db/schema/index.ts';
import { deleteAccount } from '../me/deletion.ts';
import { withCode } from './codes.ts';
import type { Deletion } from './shapes.ts';

/** For the website: whoever reads the mails of this address deletes the account without the app. */
export const deleteByCode = (ctx: Ctx, { email, code, families }: Deletion, caller: string): Promise<void> =>
  withCode(ctx, { email, code, caller }, async ({ usedAt }) => {
    const [person] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.email, email));
    // There never was one, or the answer to the first request was lost.
    if (!person) return;
    // It has signed somebody in. For something that cannot be undone they ask for a new one.
    if (usedAt) throw new AppError('code_expired');
    await deleteAccount(ctx, person.id, { withFamilies: families === 'delete' });
  });
