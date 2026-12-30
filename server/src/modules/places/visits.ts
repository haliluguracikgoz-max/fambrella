import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { later, plus } from '../../core/time.ts';
import { placeProgress, places, placeVisits, type PlaceRow } from '../../db/schema/index.ts';
import { tell, type Turn } from './news.ts';
import { cross, follow, isComing, lastAway, lookBack, settle, settlesAt, type Stay } from './stay.ts';

/** Positions are not kept longer in every plan, and nothing older arrives from a phone either. */
const MEMORY = '48h';

interface Visit {
  id: string;
  isNew: boolean;
  /** A job looks after it, in case nothing more is heard. */
  isAwaited: boolean;
  stay: Stay;
}

/** One member at the places of a family, while nobody else looks at them. */
interface Scene {
  places: PlaceRow[];
  /** Up to here everything was looked at already. */
  seenAt: Date;
  /** What the phone recorded from `from` to before `to`. */
  trail: (from: Date, to: Date) => Promise<LocPoint[]>;
  stayAt: (place: PlaceRow) => Stay | null;
  /** Notes what became of the stay at this place, and when we knew. */
  note: (place: PlaceRow, stay: Stay | null, knownAt: Date) => void;
}

const justAfter = (at: Date) => new Date(at.getTime() + 1);
/** Since when the circle is where it is. */
const placedAt = ({ movedAt, createdAt }: PlaceRow) => movedAt ?? createdAt;
const isUnsure = (stay: Stay) => stay.confirmedAt === null && stay.leftAt === null;

/** The newest visit at each place, open or not: what a late message needs to know. */
async function visitsOf(ctx: Ctx, memberId: string): Promise<Map<string, Visit>> {
  const rows = await ctx.db
    .select()
    .from(placeVisits)
    .where(
      and(
        eq(placeVisits.memberId, memberId),
        or(isNull(placeVisits.leftAt), gt(placeVisits.leftAt, plus(ctx.clock.now(), `-${MEMORY}`))),
      ),
    )
    .orderBy(placeVisits.enteredAt);
  return new Map(
    rows.map(({ id, placeId, memberId: _, ...stay }) => {
      const visit: Visit = { id, isNew: false, isAwaited: isUnsure(stay), stay };
      return [placeId, visit];
    }),
  );
}

async function store(ctx: Ctx, member: Member, place: PlaceRow, visit: Visit): Promise<void> {
  const { id, isNew, isAwaited, stay } = visit;
  if (isNew) {
    await ctx.db.insert(placeVisits).values({ id, placeId: place.id, memberId: member.id, ...stay });
  } else await ctx.db.update(placeVisits).set(stay).where(eq(placeVisits.id, id));

  const key = `place:${place.id}:settle:${member.id}`;
  if (isUnsure(stay)) {
    const payload = { familyId: member.familyId, memberId: member.id, placeId: place.id };
    await ctx.jobs.schedule({ key, kind: 'place.settle', runAt: settlesAt(place, stay), payload });
  } else if (isAwaited) await ctx.jobs.cancel(key);
}

/** Holds the member until the surrounding transaction is stored, and says up to when everything was looked at. */
async function hold(ctx: Ctx, member: Member): Promise<Date> {
  const start = later(plus(ctx.clock.now(), `-${MEMORY}`), member.joinedAt);
  await ctx.db.insert(placeProgress).values({ memberId: member.id, seenAt: start }).onConflictDoNothing();
  const [row] = await ctx.db
    .select()
    .from(placeProgress)
    .where(eq(placeProgress.memberId, member.id))
    .for('update');
  return later(row?.seenAt ?? start, start);
}

/** Looks at a member once more. What comes out of it is stored and told together. */
async function observe(ctx: Ctx, member: Member, look: (scene: Scene) => Promise<void>): Promise<void> {
  const here = await ctx.db.select().from(places).where(eq(places.familyId, member.familyId));
  if (here.length === 0) return;

  const isElsewhere = await ctx.db.transaction(async () => {
    const seenAt = await hold(ctx, member);
    const visits = await visitsOf(ctx, member.id);
    const touched = new Map<string, { place: PlaceRow; visit: Visit }>();
    const turns: Turn[] = [];
    let differs = false;

    await look({
      places: here,
      seenAt,
      trail: (from, to) => ctx.positions.trail(member, member, from, to),
      stayAt: (place) => visits.get(place.id)?.stay ?? null,
      note(place, stay, knownAt) {
        const before = visits.get(place.id);
        if (!stay || stay === before?.stay) return;
        const isNext = !before || before.stay.leftAt !== null;
        const visit = isNext
          ? { id: randomUUID(), isNew: true, isAwaited: before?.isAwaited ?? false, stay }
          : { ...before, stay };
        visits.set(place.id, visit);
        touched.set(visit.id, { place, visit });

        const { enteredAt, confirmedAt, awayAt, insideAt, leftAt } = stay;
        if (!confirmedAt) return;
        if (isNext || !before.stay.confirmedAt) {
          differs = true;
          if (awayAt && awayAt >= placedAt(place)) {
            turns.push({ place, kind: 'arrive', at: enteredAt, from: awayAt, knownAt: confirmedAt });
          }
        }
        if (leftAt) {
          differs = true;
          turns.push({ place, kind: 'leave', at: leftAt, from: insideAt, knownAt });
        }
      },
    });

    for (const { place, visit } of touched.values()) await store(ctx, member, place, visit);
    await tell(ctx, member, turns);
    return differs;
  });
  if (isElsewhere) await ctx.presence.changed(member.userId);
}

/** Everything the phone has recorded since we looked last. */
export const lookAtPositions = (ctx: Ctx, member: Member): Promise<void> =>
  observe(ctx, member, async ({ places: here, seenAt, trail, stayAt, note }) => {
    const fixes = await trail(justAfter(seenAt), justAfter(ctx.clock.now()));
    const [first] = fixes;
    const last = fixes.at(-1);
    if (!first || !last) return;
    let before: LocPoint[] | undefined;
    for (const [i, fix] of fixes.entries()) {
      for (const place of here) {
        if (fix.at < placedAt(place)) continue;
        const stay = stayAt(place);
        let known: LocPoint[] = [];
        if (isComing(place, stay, fix)) {
          before ??= await trail(plus(first.at, `-${MEMORY}`), first.at);
          known = [...before, ...fixes.slice(0, i)];
        }
        note(place, follow(place, stay, fix, known), fix.at);
      }
    }
    await ctx.db.update(placeProgress).set({ seenAt: last.at }).where(eq(placeProgress.memberId, member.id));
  });

/** The phone's own system saw the member cross the edge of a place, perhaps a while ago. */
export async function lookAtCrossing(ctx: Ctx, crossing: BusEvents['device.geofence']): Promise<void> {
  const { userId, placeId, kind, at, point } = crossing;
  const [place] = await ctx.db.select().from(places).where(eq(places.id, placeId));
  const member = (await ctx.access.memberships(userId)).find((one) => one.familyId === place?.familyId);
  if (!place || !member || at < placedAt(place)) return;
  await observe(ctx, member, async ({ trail, stayAt, note }) => {
    const now = ctx.clock.now();
    // They have been seen elsewhere since: then it is too late to come in.
    if (kind === 'enter' && lastAway(place, await trail(justAfter(at), justAfter(now)))) return;
    const before = await trail(plus(at, `-${MEMORY}`), at);
    note(place, cross(place, stayAt(place), { kind, at, point }, before), now);
  });
}

/** Nothing more was heard since they came in. */
export async function settleVisit(
  ctx: Ctx,
  { familyId, memberId, placeId }: { familyId: string; memberId: string; placeId: string },
): Promise<void> {
  const member = (await ctx.access.family(familyId)).find((one) => one.id === memberId);
  if (!member) return;
  await observe(ctx, member, async ({ places: here, stayAt, note }) => {
    const place = here.find((one) => one.id === placeId);
    const stay = place && stayAt(place);
    if (!place || !stay || !isUnsure(stay)) return;
    const { now: isConnected, lastSeenAt } = await ctx.link.reachable(member.userId);
    const wasHeard = lastSeenAt !== null && lastSeenAt >= settlesAt(place, stay);
    const now = ctx.clock.now();
    note(place, settle(place, stay, now, isConnected || wasHeard), now);
  });
}

/** Who counts as being there. */
export async function peopleAt(ctx: Ctx, place: PlaceRow): Promise<Member[]> {
  const rows = await ctx.db
    .select({ memberId: placeVisits.memberId })
    .from(placeVisits)
    .where(
      and(eq(placeVisits.placeId, place.id), isNull(placeVisits.leftAt), isNotNull(placeVisits.confirmedAt)),
    );
  const there = new Set(rows.map(({ memberId }) => memberId));
  return (await ctx.access.family(place.familyId)).filter((member) => there.has(member.id));
}

/**
 * A place is new or was moved: who is there now, and since when? Nobody is told about it, because nobody arrived or
 * left.
 */
export async function survey(ctx: Ctx, place: PlaceRow): Promise<void> {
  const now = ctx.clock.now();
  for (const member of await ctx.access.family(place.familyId)) {
    await hold(ctx, member);
    const fixes = await ctx.positions.trail(member, member, plus(now, `-${MEMORY}`), justAfter(now));
    if (fixes.length === 0) continue;
    const old = (await visitsOf(ctx, member.id)).get(place.id);
    const stay = lookBack(place, fixes);
    if (old && !old.stay.leftAt) {
      if (stay && old.stay.confirmedAt) continue;
      await store(ctx, member, place, { ...old, stay: ended(old.stay, now) });
    }
    if (stay) await store(ctx, member, place, { id: randomUUID(), isNew: true, isAwaited: false, stay });
  }
}

/** Ended without a word: not because the person left, but because we do not know any more. */
const ended = (stay: Stay, now: Date): Stay => ({ ...stay, leftAt: now, outsideAt: null, outsideWeight: 0 });

/** Nobody can see this person any more, so nothing is recorded either. Where they were is not where they are. */
export async function loseSight(ctx: Ctx, member: Member): Promise<void> {
  const now = ctx.clock.now();
  const watchers = await ctx.shares.audience(member.userId);
  if (watchers.some((watcher) => watcher.sightAt(now).view !== 'none')) return;
  if (await ctx.live.current(member.userId)) return;
  const here = await ctx.db.select().from(places).where(eq(places.familyId, member.familyId));
  await ctx.db.transaction(async () => {
    await hold(ctx, member);
    const visits = await visitsOf(ctx, member.id);
    for (const place of here) {
      const visit = visits.get(place.id);
      if (visit && !visit.stay.leftAt) {
        await store(ctx, member, place, { ...visit, stay: ended(visit.stay, now) });
      }
    }
  });
}
