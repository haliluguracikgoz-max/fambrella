import { and, eq, isNull } from 'drizzle-orm';
import type { Departure } from '../../core/accounts.ts';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { timerAlerts, timers } from '../../db/schema/index.ts';
import { listeners } from '../safety/listeners.ts';
import { raise } from './clockwork.ts';
import { tellGoesOn, tellLeft, tellOthersHear, tellStopped } from './messages.ts';
import {
  alarmKey,
  around,
  chosenIds,
  finish,
  helpersOf,
  letSee,
  lockOpenIn,
  peopleThen,
  tags,
  toldIds,
  type Timer,
} from './timers.ts';

/**
 * What becomes of the timers when somebody is no longer in the family. Nobody can switch off the protection of
 * somebody else: whoever is removed keeps theirs, like an SOS. And no timer runs to nobody.
 */
export async function leave(ctx: Ctx, member: Member, how: Departure): Promise<void> {
  const person = { ...member, hasLeft: true };
  for (const timer of await lockOpenIn(ctx, member.familyId)) {
    if (timer.memberId !== member.id) await loseOne(ctx, timer, person, how);
    else if (how.removed) await goOn(ctx, timer, person, how.family);
    else await endWith(ctx, timer, person, how);
  }
}

/** Somebody else has decided it. For those who hear of the timer nothing has changed, and nobody is told that one runs. */
async function goOn(ctx: Ctx, timer: Timer, person: Member, family: Member[]): Promise<void> {
  const others = family.filter(({ id }) => id !== person.id);
  const idsOf = (some: Member[]) => some.map(({ id }) => id);
  const then = { closeIds: idsOf(await ctx.access.closeContacts(person, family)), familyIds: idsOf(others) };
  await ctx.db.update(timers).set(then).where(eq(timers.id, timer.id));
  // Leaving has closed the view of whoever may be on their way.
  await letSee(ctx, timer, helpersOf(timer));
  await tellGoesOn(ctx, { ...timer, ...then });
}

/** They have left by themselves, or are deleting the family or their account: it is their own decision. */
async function endWith(ctx: Ctx, timer: Timer, person: Member, how: Departure): Promise<void> {
  const isAlerted = timer.status === 'alerted';
  const ended = await finish(ctx, person, timer, isAlerted ? 'alerted' : 'cancelled');
  if (isAlerted) {
    await tellLeft(ctx, ended, person, await listeners(ctx, person, toldIds(timer)), how);
  }
  if (!how.account) await tellStopped(ctx, ended, person, 'left');
}

/** Somebody has left who may have been chosen, or told already. The others hear of it as before. */
async function loseOne(ctx: Ctx, before: Timer, gone: Member, how: Departure): Promise<void> {
  const { person } = await around(ctx, before);
  // Those who were there when the person had to leave go on hearing of it, unless their account is deleted.
  if (before.familyIds && !how.account) return letSee(ctx, before, helpersOf(before));
  // They leave together, and the turn of the person comes.
  if (person.hasLeft && !before.familyIds) return;

  const { family, chosen } = await around(ctx, before, { without: gone });
  const hadReached = before.people.some((one) => one.memberId === gone.id && one.reachedAt !== null);
  const timer = await forgetToldTo(ctx, before, gone);
  if (family.length === 0) {
    const ended = await finish(ctx, person, timer, timer.status === 'alerted' ? 'alerted' : 'cancelled');
    return tellStopped(ctx, ended, person, 'nobody');
  }
  if (timer.status !== 'alerted') {
    if (chosen.length > 0 || !(await wasToHear(ctx, timer, person, gone, how.family))) return;
    await ctx.deviceConfig.touch([person.userId]);
    return tellOthersHear(ctx, timer, gone);
  }
  // The alarm had ended with the one who heard it, and nobody else did.
  if (!hadReached || timer.people.some((one) => one.reachedAt !== null)) return;
  await ctx.alarms.stop('timer.alert', alarmKey(timer));
  await ctx.link.withdraw(toldIds(timer), tags.alert(timer));
  await tellOthersHear(ctx, await raise(ctx, timer, { without: gone }), gone);
}

/** Whoever leaves by themselves, or was only one of those who heard of it, has nothing to do with it any more. */
async function forgetToldTo(ctx: Ctx, timer: Timer, { id }: Member): Promise<Timer> {
  if (!toldIds(timer).includes(id)) return timer;
  await ctx.link.withdraw([id], tags.alert(timer));
  const isTheirs = and(eq(timerAlerts.timerId, timer.id), eq(timerAlerts.memberId, id));
  // As one of the chosen people they stay in the list.
  await ctx.db.delete(timerAlerts).where(and(isTheirs, isNull(timerAlerts.position)));
  const nothing = { toldAt: null, reachedAt: null };
  await ctx.db.update(timerAlerts).set(nothing).where(isTheirs);
  const people = timer.people
    .map((one) => (one.memberId === id ? { ...one, ...nothing } : one))
    .filter((one) => one.position !== null || one.toldAt !== null);
  return { ...timer, people };
}

/** Of a timer for which nobody chosen is left any more: whether this one was the last, or heard of it instead of them. */
async function wasToHear(
  ctx: Ctx,
  timer: Timer,
  person: Member,
  gone: Member,
  family: Member[],
): Promise<boolean> {
  if (chosenIds(timer).includes(gone.id)) return true;
  const then = peopleThen(timer, person);
  if (then) return then.close.includes(gone.id);
  return (await ctx.access.closeContacts(person, family)).some(({ id }) => id === gone.id);
}
