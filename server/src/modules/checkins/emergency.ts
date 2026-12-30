import { and, eq, gt, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { sha256 } from '../../core/crypto.ts';
import { plus } from '../../core/time.ts';
import { checkins } from '../../db/schema/index.ts';
import { finish } from './end.ts';
import { changed, lock, STILL_COUNTS, tags, toldIds, viewerIds, waitingIds } from './questions.ts';
import { spare } from './spared.ts';

/**
 * When the phone hears no answer to "Yardım lazım", it starts an SOS by itself. Its id is made from the token of the
 * button, so that one emergency stays one. See "Yardım lazım" in `docs/api/device.md`.
 */
export function sosIdOf(token: string): string {
  const bytes = Buffer.from(sha256(`help:${token}`), 'base64url').subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * An SOS says it louder and takes over: what is still open about the same person ends without a word. `knownBy` are
 * those who know of a silent one, null for a loud one. For whoever is left out of a silent one everything goes on as
 * if there were none, and nothing is written down, because the person's own app would show it.
 */
export async function takeOver(
  ctx: Ctx,
  person: Member,
  { at, knownBy }: { at: Date; knownBy: string[] | null },
): Promise<void> {
  const knows = (memberId: string) => !knownBy || knownBy.includes(memberId);
  await ctx.db.transaction(async () => {
    const isOpen = eq(checkins.state, 'open');
    const wantsHelp = and(
      eq(checkins.state, 'help'),
      eq(checkins.endedBy, 'answer'),
      gt(checkins.endedAt, plus(ctx.clock.now(), `-${STILL_COUNTS}`)),
    );
    for (const question of await lock(ctx, and(eq(checkins.toId, person.id), or(isOpen, wantsHelp)))) {
      const waiting = waitingIds(question).filter(knows);
      await ctx.link.withdraw(waiting, tags.news(question.id));
      if (question.helps > 0) await ctx.link.withdraw(waiting, tags.help(question));
      if (!knownBy) {
        await finish(ctx, question, { state: 'help', endedBy: 'sos', at, note: question.answerNote });
        continue;
      }
      // A phone that was not heard before it lost the message must be heard now as well.
      const told = toldIds(question).filter(knows);
      const people = (await ctx.access.family(person.familyId)).filter(({ id }) => told.includes(id));
      await spare(ctx, tags.newest(question), people);
      changed(ctx, question, viewerIds(question).filter(knows));
    }
  });
}
