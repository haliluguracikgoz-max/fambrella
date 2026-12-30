import { eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { quickReplies } from '../../db/schema/index.ts';

const DEFAULTS = [
  'chat.quickOnMyWay',
  'chat.quickArrived',
  'chat.quickSoon',
  'chat.quickCallYou',
  'chat.quickOk',
  'chat.quickBusy',
] as const;

const defaultsFor = (ctx: Ctx, me: Member) => DEFAULTS.map((key) => ctx.t(me, key));

export async function repliesOf(ctx: Ctx, me: Member): Promise<string[]> {
  const [own] = await ctx.db.select().from(quickReplies).where(eq(quickReplies.memberId, me.id));
  return own?.items ?? defaultsFor(ctx, me);
}

/** Who goes back to our own ones gets them in every language again. */
export async function setReplies(ctx: Ctx, me: Member, wanted: string[]): Promise<string[]> {
  const items = [...new Set(wanted)];
  const defaults = defaultsFor(ctx, me);
  if (items.length === defaults.length && items.every((text, i) => text === defaults[i])) {
    await ctx.db.delete(quickReplies).where(eq(quickReplies.memberId, me.id));
  } else {
    await ctx.db
      .insert(quickReplies)
      .values({ memberId: me.id, items })
      .onConflictDoUpdate({ target: quickReplies.memberId, set: { items } });
  }
  return items;
}
