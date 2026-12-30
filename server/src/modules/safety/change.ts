import { isDeepStrictEqual } from 'node:util';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { localDay } from '../../core/time.ts';
import { followSettings } from '../checkins/escalation.ts';
import { tellChange } from './messages.ts';
import { check, store, type SafetySettings } from './settings.ts';
import { lookSoon } from './watch.ts';

/** New safety settings for a member. They count at once, also for a question that is open. */
export async function change(
  ctx: Ctx,
  me: Member,
  person: Member,
  wanted: SafetySettings,
): Promise<SafetySettings> {
  check(wanted);
  const { enabled, pausedUntil: until } = wanted.inactivity;
  const isAhead = enabled && until !== null && until > localDay(ctx.clock.now(), person.timezone);
  const settings = { ...wanted, inactivity: { ...wanted.inactivity, pausedUntil: isAhead ? until : null } };
  await ctx.db.transaction(async () => {
    const before = await store(ctx, person.id, settings, me.id);
    if (isDeepStrictEqual(before, settings)) return;
    await followSettings(ctx, person.id);
    await ctx.deviceConfig.touch([person.userId]);
    await ctx.presence.changed(person.userId);
    await lookSoon(ctx, person);
    if (me.id !== person.id) await tellChange(ctx, person, me, { before, now: settings });
    const family = await ctx.access.family(person.familyId);
    const viewers = family.filter((member) => ctx.access.can(member, 'safety.see', person));
    ctx.ws.toMembers(
      viewers.map((viewer) => viewer.id),
      {
        type: 'safety.changed',
        familyId: person.familyId,
        data: { id: person.id, memberId: person.id },
      },
    );
  });
  return settings;
}
