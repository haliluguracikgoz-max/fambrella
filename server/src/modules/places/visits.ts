import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { BusEvents } from '../../core/bus.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { LocPoint } from '../../core/shapes.ts';
import { later, plus } from '../../core/time.ts';
import { placeProgress, places, placeVisits, type PlaceRow } from '../../db/schema/index.ts';
import { tell, type Turn } from './news.ts';
import {
  beliefsOf,
  hold,
  isThere,
  isUnsure,
  MEMORY,
  put,
  save,
  stayIn,
  throwAway,
  type Picture,
} from './pictures.ts';
import { cross, follow, isComing, lastAway, lookBack, settle, settlesAt, type Stay } from './stay.ts';

/** One picture of a member at the places of a family, while nobody else looks at them. */
interface Scene extends Pick<Picture, 'isLost' | 'trail' | 'holds'> {
  places: PlaceRow[];
  /** Up to here everything was looked at already. */
  seenAt: Date;
  stayAt: (place: PlaceRow) => Stay | null;
  /** Notes what became of the stay at this place, and when we knew. */
  note: (place: PlaceRow, stay: Stay | null, knownAt: Date) => void;
}

const justAfter = (at: Date) => new Date(at.getTime() + 1);
/** Since when the circle is where it is. */
const placedAt = ({ movedAt, createdAt }: PlaceRow) => movedAt ?? createdAt;

const placesOf = (ctx: Ctx, { familyId }: Member) =>
  ctx.db.select().from(places).where(eq(places.familyId, familyId));

/** Looks at a member once more, in every picture there is of them. What comes out of it is stored and told together. */
async function observe(ctx: Ctx, member: Member, look: (scene: Scene) => Promise<void>): Promise<void> {
  const here = await placesOf(ctx, member);
  if (here.length === 0) return;

  /** For whom they are somewhere else now. */
  const moved = new Set<string | null>();
  await ctx.db.transaction(async () => {
    const { seenAt, truth, beliefs } = await hold(ctx, member);
    const believers = new Set(beliefs.map(({ believer }) => believer?.id));
    for (const picture of [truth, ...beliefs]) {
      const { believer, isLost, trail, holds } = picture;
      const turns: Turn[] = [];
      await look({
        places: here,
        seenAt,
        isLost,
        trail,
        holds,
        stayAt: (place) => stayIn(picture, place),
        note(place, stay, knownAt) {
          const before = stayIn(picture, place);
          if (!stay || stay === before) return;
          put(picture, place, stay);

          const { enteredAt, confirmedAt, awayAt, insideAt, leftAt } = stay;
          if (!confirmedAt) return;
          if (!before?.confirmedAt || before.leftAt) {
            moved.add(believer?.id ?? null);
            if (awayAt && awayAt >= placedAt(place)) {
              turns.push({ place, kind: 'arrive', at: enteredAt, from: awayAt, knownAt: confirmedAt });
            }
          }
          if (leftAt) {
            moved.add(believer?.id ?? null);
            turns.push({ place, kind: 'leave', at: leftAt, from: insideAt, knownAt });
          }
        },
      });
      await save(ctx, member, picture);
      await tell(ctx, member, turns, {
        believer,
        isMeant: (id) => (believer ? id === believer.id : !believers.has(id)),
        isInDoubt: (place) => Boolean(stayIn(picture, place)?.outsideAt),
      });
    }
    await throwAway(ctx, member, { truth, beliefs }, here);
  });

  if (moved.delete(null)) await ctx.presence.changed(member.userId);
  const misled = new Set([...moved].filter((id) => id !== null));
  if (misled.size > 0) await ctx.presence.changed(member.userId, misled);
}

/** Everything the phone has recorded since we looked last. */
export const lookAtPositions = (ctx: Ctx, member: Member): Promise<void> =>
  observe(ctx, member, (scene) => catchUp(ctx, member, scene));

async function catchUp(
  ctx: Ctx,
  member: Member,
  { places: here, seenAt, isLost, trail, stayAt, note }: Scene,
): Promise<void> {
  // Without an end: the clock of the phone may run ahead.
  const fixes = isLost ? [] : await trail(justAfter(seenAt));
  const [first] = fixes;
  const last = fixes.at(-1);
  if (!first || !last) return;
  let before: LocPoint[] | undefined;
  for (const [i, fix] of fixes.entries()) {
    for (const place of here) {
      if (fix.at < placedAt(place)) continue;
      const stay = stayAt(place);
      let earlierOnes: LocPoint[] = [];
      if (isComing(place, stay, fix)) {
        before ??= await trail(plus(first.at, `-${MEMORY}`), first.at);
        earlierOnes = [...before, ...fixes.slice(0, i)];
      }
      note(place, follow(place, stay, fix, earlierOnes), fix.at);
    }
  }
  await ctx.db
    .update(placeProgress)
    .set({ seenAt: sql`greatest(${placeProgress.seenAt}, ${last.at})` })
    .where(eq(placeProgress.memberId, member.id));
}

/** The phone's own system saw the member cross the edge of a place, perhaps a while ago. */
export async function lookAtCrossing(ctx: Ctx, crossing: BusEvents['device.geofence']): Promise<void> {
  const { userId, placeId, kind, at, point } = crossing;
  const [place] = await ctx.db.select().from(places).where(eq(places.id, placeId));
  const member = (await ctx.access.memberships(userId)).find((one) => one.familyId === place?.familyId);
  if (!place || !member || at < placedAt(place)) return;
  await observe(ctx, member, async (scene) => {
    const { isLost, holds, trail, stayAt, note } = scene;
    // The phone sends its position at the same moment, and it may be stored without anybody having looked at it. What
    // came before the crossing has to be known first.
    await catchUp(ctx, member, scene);
    if (isLost || !holds(at)) return;
    // They have been seen elsewhere since: then it is too late to come in.
    if (kind === 'enter' && lastAway(place, await trail(justAfter(at)))) return;
    const before = await trail(plus(at, `-${MEMORY}`), at);
    note(place, cross(place, stayAt(place), { kind, at, point }, before), later(at, ctx.clock.now()));
  });
}

/** Nothing more was heard since they came in. */
export async function settleVisit(
  ctx: Ctx,
  { familyId, memberId, placeId }: { familyId: string; memberId: string; placeId: string },
): Promise<void> {
  const member = (await ctx.access.family(familyId)).find((one) => one.id === memberId);
  if (!member) return;
  await observe(ctx, member, async ({ places: here, isLost, stayAt, note }) => {
    const place = here.find((one) => one.id === placeId);
    const stay = place && stayAt(place);
    if (!place || !stay || !isUnsure(stay)) return;
    const { now: isConnected, lastSeenAt } = await ctx.link.reachable(member.userId);
    const wasHeard = lastSeenAt !== null && lastSeenAt >= settlesAt(place, stay);
    const now = ctx.clock.now();
    note(place, settle(place, stay, now, !isLost && (isConnected || wasHeard)), now);
  });
}

/** Who counts as being there, also if only somebody believes it. */
export async function peopleAt(ctx: Ctx, place: PlaceRow): Promise<Member[]> {
  const family = await ctx.access.family(place.familyId);
  const rows = await ctx.db
    .select({ memberId: placeVisits.memberId })
    .from(placeVisits)
    .where(
      and(eq(placeVisits.placeId, place.id), isNull(placeVisits.leftAt), isNotNull(placeVisits.confirmedAt)),
    );
  const beliefs = await beliefsOf(
    ctx,
    family.map(({ id }) => id),
  );
  const there = new Set(
    [...rows, ...beliefs.filter(({ stays }) => isThere(stays.get(place.id)))].map(({ memberId }) => memberId),
  );
  return family.filter(({ id }) => there.has(id));
}

/**
 * A place is new or was moved: who is there now, and since when? Nobody is told about it, because nobody arrived or
 * left.
 */
export async function survey(ctx: Ctx, place: PlaceRow): Promise<void> {
  const now = ctx.clock.now();
  for (const member of await ctx.access.family(place.familyId)) {
    const { truth, beliefs } = await hold(ctx, member);
    for (const picture of [truth, ...beliefs]) {
      const fixes = await picture.trail(plus(now, `-${MEMORY}`));
      if (fixes.length === 0) continue;
      const old = stayIn(picture, place);
      const stay = lookBack(place, fixes);
      if (old && !old.leftAt) {
        if (stay && old.confirmedAt) continue;
        put(picture, place, ended(old, now));
      }
      if (stay) put(picture, place, stay);
      await save(ctx, member, picture);
    }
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
  const here = await placesOf(ctx, member);
  await ctx.db.transaction(async () => {
    const { truth, beliefs } = await hold(ctx, member);
    for (const picture of [truth, ...beliefs]) {
      for (const place of here) {
        const stay = stayIn(picture, place);
        if (stay && !stay.leftAt) put(picture, place, ended(stay, now));
      }
      await save(ctx, member, picture);
    }
  });
}
