import { and, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { SignedIn } from '../../core/identity.ts';
import { timerAlerts, timers } from '../../db/schema/index.ts';
import { whereIs, whereText } from '../sos/where.ts';
import type { PersonalTimer } from './shapes.ts';
import {
  around,
  chosenIds,
  extend,
  helpersOf,
  stop,
  timersWith,
  toldIds,
  view,
  type Around,
  type Timer,
} from './timers.ts';

/**
 * Timers by person and not by family: one's own goes on after somebody else has taken the person out of the family,
 * and whoever is alerted may be out of it as well.
 */

/** The person in every family they are in, or still belong to because of a timer. */
const everywhere = async (ctx: Ctx, userId: string): Promise<Member[]> => [
  ...(await ctx.access.memberships(userId)),
  ...(await ctx.accounts.stillIn(userId, 'timer.')),
];

/** What is running now: their own, and those of others who did not say "İyiyim" and chose them to hear of it. */
export async function running(ctx: Ctx, user: SignedIn): Promise<PersonalTimer[]> {
  const mine = await everywhere(ctx, user.id);
  const ids = mine.map(({ id }) => id);
  const called = ctx.db
    .select({ id: timerAlerts.timerId })
    .from(timerAlerts)
    .where(
      and(
        inArray(timerAlerts.memberId, ids),
        isNotNull(timerAlerts.position),
        isNotNull(timerAlerts.toldAt),
      ),
    );
  const isTheirs = or(inArray(timers.memberId, ids), inArray(timers.id, called));
  const views: PersonalTimer[] = [];
  for (const timer of await timersWith(ctx, and(isTheirs, isNull(timers.finishedAt)))) {
    const seen = await seenBy(ctx, user, mine, timer);
    if (seen) views.push(seen);
  }
  return views;
}

export async function one(ctx: Ctx, user: SignedIn, id: string): Promise<PersonalTimer> {
  const [timer] = await timersWith(ctx, eq(timers.id, id));
  const seen = timer && (await seenBy(ctx, user, await everywhere(ctx, user.id), timer));
  if (!seen) throw new AppError('not_found');
  return seen;
}

/** Only the person changes it. For everybody else, also for whoever was alerted, there is nothing here. */
async function ownerOf(ctx: Ctx, user: SignedIn, id: string): Promise<Member> {
  const [timer] = await timersWith(ctx, eq(timers.id, id));
  const me = (await everywhere(ctx, user.id)).find((member) => member.id === timer?.memberId);
  if (!me) throw new AppError('not_found');
  return me;
}

export async function end(
  ctx: Ctx,
  user: SignedIn,
  id: string,
  status: 'done' | 'cancelled',
): Promise<PersonalTimer> {
  await stop(ctx, await ownerOf(ctx, user, id), id, { status, at: ctx.clock.now() });
  return one(ctx, user, id);
}

export async function giveMore(
  ctx: Ctx,
  user: SignedIn,
  id: string,
  more: { minutes: number; endsAt?: Date | undefined },
): Promise<PersonalTimer> {
  await extend(ctx, await ownerOf(ctx, user, id), id, more);
  return one(ctx, user, id);
}

/** Null: for them there is none. */
async function seenBy(
  ctx: Ctx,
  user: SignedIn,
  mine: Member[],
  timer: Timer,
): Promise<PersonalTimer | null> {
  const here = await around(ctx, timer);
  const { person, family } = here;
  const helpers = helpersOf(timer);
  const isTheirs = ({ id }: Member) => mine.some((me) => me.id === id);
  const me = [person, ...family.filter(({ id }) => helpers.includes(id))].find(isTheirs);
  if (!me) return null;
  const point = me.id !== person.id && !timer.finishedAt ? await pointFor(ctx, me, person) : null;
  const place = whereText(await whereIs(ctx, timer.familyId, point));
  return {
    ...view(timer),
    me: me.id,
    person: {
      name: person.displayName,
      colorIndex: person.colorIndex,
      photoUrl: ctx.media.photoUrl(person.photoId),
      phone: person.phone,
    },
    people: peopleOf(timer, here),
    point,
    place: place && ctx.t(user, place.key, place.params),
  };
}

const pointFor = async (ctx: Ctx, helper: Member, person: Member) => {
  const { items } = await ctx.positions.current(helper, [person]);
  return items.find((item) => !item.approximate)?.point ?? null;
};

function peopleOf(timer: Timer, { family, first }: Around): PersonalTimer['people'] {
  const ids = new Set([...chosenIds(timer), ...toldIds(timer), ...first.map(({ id }) => id)]);
  return [...ids].flatMap((id) => {
    const member = family.find((one) => one.id === id);
    if (!member) return [];
    const { displayName: name, colorIndex } = member;
    return { memberId: id, name, colorIndex, first: first.includes(member) };
  });
}
