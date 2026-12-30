import { and, eq, inArray, or } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';
import {
  approximatePositions,
  consents,
  conversationMembers,
  conversations,
  families,
  feedEntries,
  liveRequests,
  members,
  messages,
  notifications,
  placeAlerts,
  places,
  positions,
  safetySettings,
  shares,
  silentSosLeftOut,
  sosAlerts,
  users,
} from '../../db/schema/index.ts';
import { join } from '../families/membership.ts';
import { endFromPhone } from '../sos/sos.ts';
import type { Cast } from './cast.ts';
import { APPOINTMENT, FAMILY, PLACES, SHOPPING, TALK } from './content.ts';
import type { Tom } from './tom.ts';
import { pastDays, SPOTS, ZONE } from './way.ts';

/** Since when Kate and Tom have been a family, as they tell it. */
const FOUNDED = '3d';
/** So far back Tom's days reach. Older positions are not kept. */
const DAYS = '47h';
const RADIUS_M = 100;

/** Whether everything is there that Tom needs. What else testers have changed waits for the next set-up. */
export async function isWhole(ctx: Ctx, cast: Cast, kateId: string, tomId: string): Promise<boolean> {
  const people = await ctx.access.family(cast.familyId);
  const kate = people.find(({ id }) => id === cast.kateId);
  const tom = people.find(({ id }) => id === cast.tomId);
  return kate?.userId === kateId && kate.role === 'owner' && tom?.userId === tomId && tom.role === 'adult';
}

/**
 * The family as it is meant to be, whatever testers have done with it. Nothing outside of review families is ever
 * touched: only rows of these two accounts and of families that are marked as theirs.
 */
export async function setUp(ctx: Ctx, cast: Cast, kateUser: string, tom: Tom): Promise<void> {
  const tomUser = await tom.userId();
  const both = [kateUser, tomUser];
  for (const userId of both) {
    const sos = await ctx.emergencies.running(userId);
    if (sos) await endFromPhone(ctx, { userId }, sos.sosId, 'safe');
  }
  const now = ctx.clock.now();
  const founded = plus(now, `-${FOUNDED}`);

  await ctx.db.transaction(async (tx) => {
    await takeAway(ctx, cast, both);
    const plan = ctx.env.REVIEW_ACCOUNTS.find(({ email }) => email === cast.address)?.plus ? 'plus' : 'free';
    await tx.insert(families).values({
      id: cast.familyId,
      name: FAMILY,
      plan,
      review: true,
      createdBy: kateUser,
      createdAt: founded,
    });
    const seat = { familyId: cast.familyId, status: 'invited', createdAt: founded } as const;
    await tx.insert(members).values([
      { ...seat, id: cast.kateId, displayName: 'Kate', role: 'owner', colorIndex: 0 },
      { ...seat, id: cast.tomId, displayName: 'Tom', role: 'adult', colorIndex: 1 },
    ]);
    const joining = { familyId: cast.familyId, mode: 'precise' } as const;
    const kate = { userId: kateUser, displayName: 'Kate', role: 'owner', preparedId: cast.kateId } as const;
    await join(ctx, { ...joining, ...kate });
    await join(ctx, {
      ...joining,
      userId: tomUser,
      displayName: 'Tom',
      role: 'adult',
      preparedId: cast.tomId,
    });
    // They have known each other for a while, so what Tom did meanwhile and what they wrote is there to be seen.
    await tx.update(members).set({ joinedAt: founded }).where(eq(members.id, cast.kateId));
    await tx
      .update(members)
      .set({ joinedAt: plus(founded, '10m') })
      .where(eq(members.id, cast.tomId));
    await tx.update(shares).set({ modeSince: founded }).where(eq(shares.familyId, cast.familyId));

    const place = {
      familyId: cast.familyId,
      radiusM: RADIUS_M,
      createdBy: cast.tomId,
      createdAt: founded,
      updatedAt: founded,
    };
    await tx.insert(places).values([
      { ...place, ...SPOTS.home, id: cast.homeId, name: PLACES.home, kind: 'home' },
      { ...place, ...SPOTS.library, id: cast.libraryId, name: PLACES.library, kind: 'work' },
    ]);
    await writeTalk(ctx, cast, now);
  });

  await liveTwoDays(tom, now, ctx);
  await plan(ctx, cast, tom, now);
  // From now on, and not for what he did in these two days.
  const alert = { listenerId: cast.kateId, memberId: cast.tomId, onArrive: true, onLeave: true };
  await ctx.db.insert(placeAlerts).values([
    { ...alert, placeId: cast.homeId },
    { ...alert, placeId: cast.libraryId },
  ]);
  await ctx.db
    .update(feedEntries)
    .set({ at: founded })
    .where(and(eq(feedEntries.familyId, cast.familyId), eq(feedEntries.type, 'member.joined')));
  await ctx.db.delete(notifications).where(inArray(notifications.userId, both));
  await ctx.link.forget({ memberIds: [cast.kateId, cast.tomId] });
}

/** Everything the two have, as when an account is deleted, except that they stay signed in. */
async function takeAway(ctx: Ctx, cast: Cast, both: string[]): Promise<void> {
  const theirs = ctx.db.select({ id: members.familyId }).from(members).where(inArray(members.userId, both));
  const old = await ctx.db
    .select({ id: families.id })
    .from(families)
    .where(and(eq(families.review, true), or(eq(families.id, cast.familyId), inArray(families.id, theirs))));
  for (const { id: familyId } of old) {
    const people = await ctx.db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.familyId, familyId));
    await ctx.link.forget({ memberIds: people.map(({ id }) => id) });
    await ctx.media.forget({ familyId });
    await ctx.db.delete(families).where(eq(families.id, familyId));
  }
  for (const userId of both) {
    await ctx.privacy.delete(userId);
    await ctx.media.forget({ ownerId: userId });
  }
  // Where the tester before was, and what they said, is nobody's business.
  await ctx.db.delete(positions).where(inArray(positions.userId, both));
  await ctx.db.delete(approximatePositions).where(inArray(approximatePositions.userId, both));
  await ctx.db.delete(liveRequests).where(inArray(liveRequests.userId, both));
  await ctx.db.delete(sosAlerts).where(inArray(sosAlerts.userId, both));
  await ctx.db
    .delete(silentSosLeftOut)
    .where(or(inArray(silentSosLeftOut.userId, both), inArray(silentSosLeftOut.otherId, both)));
  await ctx.db.delete(consents).where(and(inArray(consents.userId, both), eq(consents.kind, 'health')));
  const [kateUser = '', tomUser = ''] = both;
  const plain = { phone: null, photoId: null, suspendedAt: null };
  await ctx.db
    .update(users)
    .set({ ...plain, displayName: 'Kate' })
    .where(eq(users.id, kateUser));
  await ctx.db
    .update(users)
    .set({ ...plain, displayName: 'Tom' })
    .where(eq(users.id, tomUser));
}

async function writeTalk(ctx: Ctx, cast: Cast, now: Date): Promise<void> {
  const conversationId = cast.familyId;
  const lines = TALK.map(({ from, ago, text }, i) => ({
    id: cast.id(`message ${i}`),
    conversationId,
    fromId: from === 'Kate' ? cast.kateId : cast.tomId,
    kind: 'text' as const,
    body: text,
    sentAt: plus(now, `-${ago}`),
  }));
  const [latest, before] = lines.toReversed();
  if (!latest || !before) return;
  await ctx.db.insert(conversations).values({
    id: conversationId,
    familyId: cast.familyId,
    kind: 'family',
    createdAt: plus(now, `-${FOUNDED}`),
    lastMessageAt: latest.sentAt,
  });
  await ctx.db.insert(messages).values(lines);
  await ctx.db.insert(conversationMembers).values([
    { conversationId, memberId: cast.tomId, deliveredUpTo: latest.sentAt, readUpTo: latest.sentAt },
    { conversationId, memberId: cast.kateId, deliveredUpTo: before.sentAt, readUpTo: before.sentAt },
  ]);
}

const AT_ONCE = 200;

async function liveTwoDays(tom: Tom, now: Date, ctx: Ctx): Promise<void> {
  const points = pastDays(plus(now, `-${DAYS}`), now);
  for (let i = 0; i < points.length; i += AT_ONCE) {
    const answer = await tom.phone('/locations', { points: points.slice(i, i + AT_ONCE), battery: null });
    if (answer.message !== null) ctx.log.error({ status: answer.status }, 'the days of Tom were refused');
  }
}

/** One appointment and something to buy, both by Tom. */
async function plan(ctx: Ctx, cast: Cast, tom: Tom, now: Date): Promise<void> {
  const startsAt = momentOf(addDays(localDay(now, ZONE), 1), APPOINTMENT.at, ZONE);
  const { body: shopping } = await tom.app('GET', '/lists');
  const list = shopping.items?.find(({ kind }: { kind: string }) => kind === 'shopping');
  const answers = [
    await tom.app('POST', '/events', {
      id: cast.id('dinner'),
      title: APPOINTMENT.title,
      startsAt,
      endsAt: plus(startsAt, APPOINTMENT.lasts),
      timezone: ZONE,
      memberIds: [cast.kateId, cast.tomId],
      remindMin: APPOINTMENT.remindMin,
    }),
  ];
  for (const text of SHOPPING) {
    if (list) answers.push(await tom.app('POST', `/lists/${list.id}/items`, { id: cast.id(text), text }));
  }
  const refused = answers.find(({ message }) => message !== null);
  if (refused) ctx.log.error({ status: refused.status }, 'something of Tom was refused');
}

/** Somebody else is testing at this moment: only what the next one cannot do without. */
export async function repair(ctx: Ctx, cast: Cast): Promise<void> {
  const people = await ctx.access.family(cast.familyId);
  const [kate, tom] = [cast.kateId, cast.tomId].map((id) => people.find((one) => one.id === id));
  if (!kate || !tom) return;
  for (const [viewer, subject] of [
    [kate, tom],
    [tom, kate],
  ] as const) {
    const { view } = await ctx.shares.sight(viewer, subject);
    if (view !== 'precise') await ctx.shares.change(subject, [viewer], { mode: 'precise' });
  }
  await ctx.db
    .update(safetySettings)
    .set({ sirenAllow: 'family' })
    .where(eq(safetySettings.memberId, cast.kateId));
}
