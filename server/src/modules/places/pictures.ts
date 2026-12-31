import { randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Member } from '../../core/access.ts';
import { askedElsewhere, byItself } from '../../core/asking.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import { isCutOff } from '../../core/emergencies.ts';
import { Id, Time, type LocPoint } from '../../core/shapes.ts';
import { later, plus } from '../../core/time.ts';
import {
  PACES,
  placeBeliefs,
  placeProgress,
  places,
  placeVisits,
  type PlaceRow,
} from '../../db/schema/index.ts';
import { settlesAt, type Stay } from './stay.ts';

/**
 * Where a member is: as it is, and as somebody believes who was left out of a silent SOS. For them the phone has lost
 * its connection. What they know stands still when it begins and goes on with what the phone says after the end, by
 * the same rules as the truth. So they hear of a departure with the first position, as from any phone that is back,
 * and of an arrival when it is certain to them too. Once they are right again their picture is thrown away.
 *
 * The person has such a picture of themselves then: it is what all their devices show but the one that called.
 */

/** Positions are not kept longer in every plan, and nothing older arrives from a phone either. */
export const MEMORY = '48h';

interface Visit {
  id: string;
  isNew: boolean;
  /** A job looks after it, in case nothing more is heard. */
  isAwaited: boolean;
  stay: Stay;
}

export interface Picture {
  /** Who sees it like this. Null: it is like this. */
  believer: Member | null;
  /** The believer hears nothing of the phone at the moment. */
  isLost: boolean;
  /** What the phone has recorded from `from` to before `to`, as far as the believer may see it. */
  trail: (from: Date, to?: Date) => Promise<LocPoint[]>;
  /** Whether the believer may know what the phone noticed at this time. */
  holds: (at: Date) => boolean;
  /** The newest visit at each place, open or not: what a late message needs to know. */
  visits: Map<string, Visit>;
  /** Not stored yet, by visit. */
  changed: Map<string, { place: PlaceRow; visit: Visit }>;
}

export const stayIn = ({ visits }: Picture, { id }: PlaceRow): Stay | null => visits.get(id)?.stay ?? null;
export const isUnsure = (stay: Stay) => stay.confirmedAt === null && stay.leftAt === null;
export const isThere = (stay: Stay | undefined) => Boolean(stay?.confirmedAt && !stay.leftAt);

/** What has become of the stay at this place, or the next one if that was over. */
export function put({ visits, changed }: Picture, place: PlaceRow, stay: Stay): void {
  const before = visits.get(place.id);
  const visit =
    !before || before.stay.leftAt
      ? { id: randomUUID(), isNew: true, isAwaited: before?.isAwaited ?? false, stay }
      : { ...before, stay };
  visits.set(place.id, visit);
  changed.set(visit.id, { place, visit });
}

/** Holds the member until the surrounding transaction is stored. Up to `seenAt` everything was looked at. */
export async function hold(
  ctx: Ctx,
  member: Member,
): Promise<{ seenAt: Date; truth: Picture; beliefs: Picture[] }> {
  const start = later(plus(ctx.clock.now(), `-${MEMORY}`), member.joinedAt);
  await ctx.db.insert(placeProgress).values({ memberId: member.id, seenAt: start }).onConflictDoNothing();
  const [row] = await ctx.db
    .select()
    .from(placeProgress)
    .where(eq(placeProgress.memberId, member.id))
    .for('update');
  return {
    seenAt: later(row?.seenAt ?? start, start),
    truth: await truthAbout(ctx, member),
    beliefs: await beliefsAbout(ctx, member),
  };
}

const stored = (id: string, stay: Stay): Visit => ({ id, isNew: false, isAwaited: isUnsure(stay), stay });

async function truthAbout(ctx: Ctx, member: Member): Promise<Picture> {
  const rows = await ctx.db
    .select()
    .from(placeVisits)
    .where(
      and(
        eq(placeVisits.memberId, member.id),
        or(isNull(placeVisits.leftAt), gt(placeVisits.leftAt, plus(ctx.clock.now(), `-${MEMORY}`))),
      ),
    )
    .orderBy(placeVisits.enteredAt);
  return {
    believer: null,
    isLost: false,
    // Whichever device of theirs has made us look.
    trail: (from, to) => byItself(() => ctx.positions.trail(member, member, from, to)),
    holds: () => true,
    visits: new Map(rows.map(({ id, placeId, memberId: _, ...stay }) => [placeId, stored(id, stay)])),
    changed: new Map(),
  };
}

/** By place. */
const Stays = z.record(
  Id,
  z.object({
    enteredAt: Time,
    confirmedAt: Time.nullable(),
    leftAt: Time.nullable(),
    awayAt: Time.nullable(),
    insideAt: Time,
    pace: z.enum(PACES),
    restAt: Time,
    outsideAt: Time.nullable(),
    outsideWeight: z.number(),
  }),
);

/** What others believe about these members. Nearly always nothing. */
export async function beliefsOf(
  ctx: Ctx,
  memberIds: string[],
): Promise<{ memberId: string; viewerId: string; stays: Map<string, Stay> }[]> {
  const rows = await ctx.db.select().from(placeBeliefs).where(inArray(placeBeliefs.memberId, memberIds));
  return rows.map(({ stays, ...who }) => ({
    ...who,
    stays: new Map(Object.entries(z.decode(Stays, stays as z.input<typeof Stays>))),
  }));
}

async function beliefsAbout(ctx: Ctx, member: Member): Promise<Picture[]> {
  const beliefs = await beliefsOf(ctx, [member.id]);
  if (beliefs.length === 0) return [];
  const silences = await ctx.emergencies.silences(member.userId);
  const family = await ctx.access.family(member.familyId);
  const pictures: Picture[] = [];
  for (const { viewerId, stays } of beliefs) {
    const believer = family.find(({ id }) => id === viewerId);
    if (!believer) continue;
    pictures.push({
      believer,
      isLost: isCutOff(silences, viewerId, ctx.clock.now()),
      trail: (from, to) => seenFrom(believer, member, () => ctx.positions.trail(believer, member, from, to)),
      holds: (at) => !isCutOff(silences, viewerId, at),
      visits: new Map([...stays].map(([placeId, stay]) => [placeId, stored(placeId, stay)])),
      changed: new Map(),
    });
  }
  return pictures;
}

/** Their own picture is the one of their other devices. */
const seenFrom = <T>(believer: Member, { id, userId }: Member, look: () => T): T =>
  believer.id === id ? askedElsewhere(userId, look) : look();

const isAbout = (member: Member, believer: Member) =>
  and(eq(placeBeliefs.memberId, member.id), eq(placeBeliefs.viewerId, believer.id));

/** Stores what has changed, and has somebody look again if nothing more is heard. */
export async function save(ctx: Ctx, member: Member, picture: Picture): Promise<void> {
  const { believer, visits, changed } = picture;
  if (changed.size === 0) return;
  if (believer) {
    const stays = z.encode(Stays, Object.fromEntries([...visits].map(([id, { stay }]) => [id, stay])));
    await ctx.db.update(placeBeliefs).set({ stays }).where(isAbout(member, believer));
  }
  for (const { place, visit } of changed.values()) {
    const { id, isNew, isAwaited, stay } = visit;
    if (!believer && isNew) {
      await ctx.db.insert(placeVisits).values({ id, placeId: place.id, memberId: member.id, ...stay });
    } else if (!believer) await ctx.db.update(placeVisits).set(stay).where(eq(placeVisits.id, id));

    const key = believer
      ? `place:${place.id}:believed:${member.id}:${believer.id}`
      : `place:${place.id}:settle:${member.id}`;
    if (isUnsure(stay)) {
      const runAt = settlesAt(place, stay, ctx.clock.now());
      const payload = { familyId: member.familyId, memberId: member.id, placeId: place.id };
      await ctx.jobs.schedule({ key, kind: 'place.settle', runAt, payload });
    } else if (isAwaited) await ctx.jobs.cancel(key);
  }
  changed.clear();
}

const openOne = (stay: Stay | null) => (stay?.leftAt ? null : stay);
const isCertain = (stay: Stay) => stay.confirmedAt !== null && stay.outsideAt === null;

/** Whoever is right again about these places, or may not know where the member is, needs no picture of their own. */
export async function throwAway(
  ctx: Ctx,
  member: Member,
  { truth, beliefs }: { truth: Picture; beliefs: Picture[] },
  here: PlaceRow[],
): Promise<void> {
  for (const belief of beliefs) {
    const { believer, isLost } = belief;
    if (!believer || isLost) continue;
    const isRight = here.every((place) => {
      const [a, b] = [openOne(stayIn(belief, place)), openOne(stayIn(truth, place))];
      if (!a || !b) return a === b;
      return isCertain(a) && isCertain(b) && a.enteredAt.getTime() === b.enteredAt.getTime();
    });
    if (isRight || (await ctx.shares.sight(believer, member)).view !== 'precise') {
      await ctx.db.delete(placeBeliefs).where(isAbout(member, believer));
    }
  }
}

/** A silent SOS begins, or somebody comes into the family during one. From now on these members only believe. */
export async function standStill(
  ctx: Ctx,
  { userId, memberIds, at }: BusEvents['silence.began'],
): Promise<void> {
  for (const member of await ctx.access.memberships(userId)) {
    const believers = (await ctx.access.family(member.familyId)).filter(({ id }) => memberIds.includes(id));
    if (believers.length === 0) continue;
    const here = await ctx.db.select().from(places).where(eq(places.familyId, member.familyId));
    await ctx.db.transaction(async (tx) => {
      const { truth } = await hold(ctx, member);
      for (const believer of believers) {
        const [isNew] = await tx
          .insert(placeBeliefs)
          .values({ memberId: member.id, viewerId: believer.id, stays: {} })
          .onConflictDoNothing()
          .returning({ viewerId: placeBeliefs.viewerId });
        // They still have one when the phone has not said a word since the last time.
        if (!isNew) continue;
        const belief: Picture = {
          believer,
          isLost: true,
          trail: async () => [],
          holds: () => false,
          visits: new Map(),
          changed: new Map(),
        };
        const isLater = believer.joinedAt > at || (believer.id === member.id && ctx.clock.now() > at);
        const shown = isLater ? await shownTo(ctx, believer, member, at) : null;
        for (const place of here) {
          const stay = shown ? shown.get(place.id) : stayIn(truth, place);
          if (stay) put(belief, place, stay);
        }
        await save(ctx, member, belief);
      }
    });
  }
}

/** Somebody who has only just joined knows no more than what the others are shown, who hear nothing since `at`. */
async function shownTo(ctx: Ctx, viewer: Member, member: Member, at: Date): Promise<Map<string, Stay>> {
  const snapshots = await seenFrom(viewer, member, () => ctx.emergencies.snapshots(viewer, [member]));
  const place = snapshots.get(member.id)?.presence.place;
  if (!place) return new Map();
  const { id, since } = place;
  const lastFix = (await ctx.positions.trail(member, member, since, at)).at(-1);
  const stay: Stay = {
    enteredAt: since,
    confirmedAt: since,
    leftAt: null,
    awayAt: null,
    insideAt: lastFix?.at ?? since,
    pace: 'unknown',
    restAt: since,
    outsideAt: null,
    outsideWeight: 0,
  };
  return new Map([[id, stay]]);
}

/** These people may be somewhere else now, or the place where they are has another name. */
export async function showPresence(ctx: Ctx, people: Member[]): Promise<void> {
  if (people.length === 0) return;
  const beliefs = await beliefsOf(
    ctx,
    people.map(({ id }) => id),
  );
  for (const { id, userId } of people) {
    await ctx.presence.changed(userId);
    const believers = beliefs.filter(({ memberId }) => memberId === id).map(({ viewerId }) => viewerId);
    if (believers.length > 0) await ctx.presence.changed(userId, new Set(believers));
  }
}
