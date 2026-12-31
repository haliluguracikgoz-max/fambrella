import { and, arrayOverlaps, asc, desc, eq, gt, gte, inArray, lt, not, or, sql } from 'drizzle-orm';
import { approximatePositions, members, positions as table, users } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { moveCircle, RADIUS_M, shownTime, type Circle } from './circle.ts';
import type { Ctx } from './ctx.ts';
import { isCutOff } from './emergencies.ts';
import { metresBetween } from './geo.ts';
import { isPart, onlyOn } from './readers.ts';
import type { LocPoint, Point } from './shapes.ts';
import { SILENT_AFTER } from './phones.ts';
import { phoneTime, plus } from './time.ts';

export interface Sighting {
  memberId: string;
  point: LocPoint;
  approximate: boolean;
  /** Of the circle around an approximate point. */
  radiusM: number | null;
}

export interface Positions {
  /**
   * Stores what a phone recorded, each point with the members who were allowed to see it then, and shows the newest
   * to them. Repeating the same points is harmless, and those of a device whose positions do not count are dropped, and
   * those of a person whose app is off, except in an SOS of theirs.
   */
  record(
    device: { id: string; userId: string },
    points: LocPoint[],
    how?: { ofCrossing: boolean },
  ): Promise<void>;
  /**
   * A phone at rest gave a sign of life. It says no position then, because nothing has changed, so its last one counts
   * once more: otherwise a night at home would look like a night without a phone. Only if somebody could see it all the
   * time since.
   */
  still(device: { id: string; userId: string }): Promise<void>;
  /** Where the others are now, as far as the viewer may know. */
  current(
    viewer: Member,
    subjects: Member[],
  ): Promise<{ items: Sighting[]; hidden: { memberId: string; reason: 'me' | 'them' | 'no_data' }[] }>;
  /**
   * Exact points from `from` to before `to` that the viewer may see, in order of time. For the person: all. Leave
   * `to` out for everything so far: the clock of a phone may run ahead of ours, see `phoneTime`.
   */
  trail(viewer: Member, subject: Member, from: Date, to?: Date): Promise<LocPoint[]>;
  /** When the first of these points was recorded, not earlier than `from`. */
  earliest(viewer: Member, subject: Member, from: Date): Promise<Date | null>;
  /** Everything that is stored of this person, for themselves and as far as the device may show it that asks. */
  all(userId: string): Promise<LocPoint[]>;
  /** Shows these members what was recorded since `from`, but not what a silent SOS keeps from them for good. */
  open(userId: string, viewerIds: string[], from: Date): Promise<void>;
  /** The view of these members ended at `from`: takes back what was recorded since, unless they may see it anyway. */
  close(subjectId: string, viewerIds: string[], from: Date): Promise<void>;
  /** The circle around this person that everybody with approximate access sees, or would see. Only for themselves. */
  ownCircle(userId: string): Promise<(Point & { radiusM: number }) | null>;
  /** For decisions only: which of the others are within so many metres of this person, as far as we know. */
  closeTo(userId: string, others: string[], withinM: number): Promise<Set<string>>;
}

type Row = typeof table.$inferSelect;

/** `restsSince`: nothing the phone has said, it was there at that time and has rested since. */
type Told = LocPoint & { restsSince?: Date };

const toPoint = (row: Pick<Row, keyof LocPoint>): LocPoint => ({
  at: row.at,
  lat: row.lat,
  lng: row.lng,
  accuracy: row.accuracy,
  speed: row.speed,
  heading: row.heading,
  altitude: row.altitude,
  motion: row.motion,
  source: row.source,
  mock: row.mock,
});

/** What a viewer with approximate access gets: the circle, and nothing that tells how the person moves. */
const circlePoint = (circle: Circle): LocPoint => ({
  at: shownTime(circle),
  lat: circle.lat,
  lng: circle.lng,
  accuracy: RADIUS_M,
  speed: null,
  heading: null,
  altitude: null,
  motion: 'unknown',
  source: 'moving',
  mock: false,
});

const byTime = (a: { at: Date }, b: { at: Date }) => a.at.getTime() - b.at.getTime();
const isSameSpot = (a: Point, b: Point | undefined) => a.lat === b?.lat && a.lng === b.lng;

/** Older points are not worth keeping: the free history ends there. */
const oldest = (now: Date) => plus(now, '-48h');
/** How wrong a position may be before it stops making two people "close". */
const TRUSTED_M = 100;
/** A phone at rest gives signs of life without a position, so as long as it is heard it is still where it was. */
const STILL_THERE = '30m';
/** Closer together its positions would say nothing new. */
const STILL_EVERY = '10m';

export function createPositions(ctx: Ctx): Positions {
  const circleOf = async (userId: string): Promise<Circle | null> => {
    const [circle] = await ctx.db
      .select()
      .from(approximatePositions)
      .where(eq(approximatePositions.userId, userId));
    return circle ?? null;
  };

  /** Returns the circle only when it moved, because only then do viewers get to know anything. */
  const updateCircle = async (userId: string, point: LocPoint): Promise<Circle | null> => {
    const [person] = await ctx.db
      .select({ secret: users.gridSecret })
      .from(users)
      .where(eq(users.id, userId));
    if (!person) return null;
    const before = await circleOf(userId);
    const circle = moveCircle(person.secret, before, point);
    await ctx.db
      .insert(approximatePositions)
      .values({ userId, ...circle })
      .onConflictDoUpdate({ target: approximatePositions.userId, set: { ...circle } });
    return before && before.row === circle.row && before.column === circle.column ? null : circle;
  };

  /** The exact points of a person which they may see themselves, on the device that asks. */
  const own = async (userId: string) => {
    const secret = await ctx.emergencies.notHere(userId);
    return and(
      eq(table.userId, userId),
      secret.length > 0 ? not(arrayOverlaps(table.visibleTo, secret)) : undefined,
    );
  };
  /** The exact points of a person which this viewer may see. */
  const visible = async (viewer: Member, subject: Member) =>
    viewer.id === subject.id
      ? own(subject.userId)
      : and(eq(table.userId, subject.userId), sql`${table.visibleTo} @> array[${viewer.id}]::uuid[]`);

  /** Also from before somebody was hidden for a while: when a phone falls silent just then, it is all there is. */
  const exact = async (viewer: Member, subject: Member): Promise<LocPoint | null> => {
    const [row] = await ctx.db
      .select()
      .from(table)
      .where(await visible(viewer, subject))
      .orderBy(desc(table.at))
      .limit(1);
    return row ? toPoint(row) : null;
  };

  /**
   * A phone that could not be reached looked like one at rest. Now it says where it was meanwhile: what `still` had
   * counted once more in that time comes again with the place where it really rested, or not at all.
   */
  const recount = async (deviceId: string, points: LocPoint[]): Promise<Told[]> => {
    const [first] = points;
    if (!first) return points;
    const own = eq(table.deviceId, deviceId);
    const [any] = await ctx.db
      .select({ id: table.id })
      .from(table)
      .where(and(own, eq(table.source, 'still'), gt(table.at, first.at)))
      .limit(1);
    if (!any) return points;
    const rows = await ctx.db
      .select()
      .from(table)
      .where(and(own, gte(table.at, plus(first.at, `-${SILENT_AFTER}`))))
      .orderBy(asc(table.at));
    // A phone may say the same spot twice by itself, but then its message has taken a moment.
    const isCounted = ({ source, at, receivedAt, ...spot }: Row, i: number) =>
      source === 'still' && at >= receivedAt && isSameSpot(spot, rows[i - 1]);
    const told = [...points, ...rows.filter((row, i) => !isCounted(row, i))].sort(byTime);
    const wrong: number[] = [];
    const right: Told[] = [];
    for (const row of rows.filter(isCounted)) {
      const last = told.findLast(({ at }) => at < row.at);
      if (!last || isSameSpot(row, last)) continue;
      wrong.push(row.id);
      const { lat, lng, accuracy, altitude, motion } = last;
      const isMoving = motion === 'walking' || motion === 'vehicle';
      if (!isMoving) right.push({ ...toPoint(row), lat, lng, accuracy, altitude, restsSince: last.at });
    }
    if (wrong.length > 0) await ctx.db.delete(table).where(inArray(table.id, wrong));
    return [...points, ...right].sort(byTime);
  };

  /** `copied`: the person is still where that point was, so nobody has to think about it. */
  const take = async (
    device: { id: string; userId: string },
    points: LocPoint[],
    { copied = null, ofCrossing = false }: { copied?: Row | null; ofCrossing?: boolean } = {},
  ) => {
    const now = ctx.clock.now();
    if (points.length === 0 || (await ctx.phones.locating(device.userId)) !== device.id) return;
    if ((await ctx.licence.isOff(device.userId)) && !(await ctx.emergencies.running(device.userId))) return;

    const watchers = await ctx.shares.audience(device.userId);
    // While nobody could see it the phone was silent and may have moved. And whoever sees it only now must not learn
    // where it was before.
    const sightsNow = watchers.map(({ sightAt }) => sightAt(now));
    const wasSeenSince = (at: Date) => sightsNow.some(({ view, since }) => view !== 'none' && since <= at);
    if (copied && !wasSeenSince(copied.at)) return;
    const silences = await ctx.emergencies.silences(device.userId);
    // A stopped phone says where it is only during an SOS. It may take a moment to hear that a silent one is over.
    const isStopped = silences.length > 0 && (await ctx.phones.state(device))?.paused;
    const wordsUntil = isStopped ? await ctx.emergencies.justEnded(device.userId) : null;
    // Neither what was recorded meanwhile nor what arrives meanwhile: their connection to the phone is gone.
    const isKept = (viewerId: string, at: Date) =>
      !isCutOff(silences, viewerId, at) && !isCutOff(silences, viewerId, now);
    /**
     * A gap for them is a gap on the other devices of the person too: those must not show these points. Not even after
     * somebody has taken the person out of the family meanwhile.
     */
    const themselves =
      silences.length > 0
        ? await ctx.db.select({ id: members.id }).from(members).where(eq(members.userId, device.userId))
        : [];
    const secretParts = (moments: (Date | undefined)[]) =>
      themselves.flatMap(({ id }) => {
        const silence = silences.find((one) => moments.some((at) => at && isCutOff([one], id, at)));
        return silence ? [onlyOn(id, silence.deviceId)] : [];
      });
    const watched = (at: Date) => watchers.some((watcher) => watcher.sightAt(at).view !== 'none');
    const live = (await ctx.live.current(device.userId)) !== null;

    // Nobody may see it and nothing is going on: then it is nobody's business, not even the database's.
    const worthKeeping = new Map<number, LocPoint>();
    for (const point of points) {
      const at = phoneTime(point.at, now);
      if (wordsUntil && at > wordsUntil) continue;
      // `sos` would tell whoever sees the point anyway that there is one.
      const source = point.source === 'sos' ? 'live' : point.source;
      if (at > oldest(now) && (live || watched(at))) worthKeeping.set(at.getTime(), { ...point, at, source });
    }
    const recorded = [...worthKeeping.values()].sort(byTime);
    const kept: Told[] = copied ? recorded : await recount(device.id, recorded);
    if (kept.length === 0) return;
    // A copy is for those who have seen the original. After a silent SOS the others would see their first point marked
    // as one at which the phone had rested, and know that we had kept the way there from them.
    const sawOriginal = ({ viewer, sightAt }: (typeof watchers)[number], restsSince?: Date) =>
      copied
        ? copied.visibleTo.includes(viewer.id) || sightAt(copied.at).view !== 'precise'
        : !restsSince || isKept(viewer.id, restsSince);

    const [before] = await ctx.db
      .select({ at: table.at })
      .from(table)
      .where(eq(table.userId, device.userId))
      .orderBy(desc(table.at))
      .limit(1);
    const rows = await ctx.db
      .insert(table)
      .values(
        kept.map(({ restsSince, ...point }) => ({
          ...point,
          userId: device.userId,
          deviceId: device.id,
          receivedAt: now,
          visibleTo: watchers
            .filter((one) => one.sightAt(point.at).view === 'precise' && sawOriginal(one, restsSince))
            .map(({ viewer }) => viewer.id)
            .filter((id) => isKept(id, point.at))
            .concat(secretParts([point.at, now, restsSince]), copied?.visibleTo.filter(isPart) ?? []),
        })),
      )
      .onConflictDoNothing({ target: [table.deviceId, table.at] })
      .returning();
    const stored = rows
      .map((row) => ({ ...toPoint(row), visibleTo: row.visibleTo.filter((id) => !isPart(id)) }))
      .sort(byTime);
    const latest = stored.at(-1);
    if (!latest) return;

    const current = !before || latest.at > before.at;
    if (current) {
      const sights = watchers
        .filter(({ viewer }) => isKept(viewer.id, latest.at))
        .map((watcher) => ({ ...watcher, view: watcher.sightAt(now).view }));
      const rough = sights.some((s) => s.view === 'approximate')
        ? await updateCircle(device.userId, latest)
        : null;
      for (const { view, viewer, subjectId, familyId } of sights) {
        const mayHave = view === 'precise' && latest.visibleTo.includes(viewer.id);
        const { visibleTo: _, ...point } = latest;
        const sighting: Sighting | null = mayHave
          ? { memberId: subjectId, point, approximate: false, radiusM: null }
          : view === 'approximate' && rough
            ? { memberId: subjectId, point: circlePoint(rough), approximate: true, radiusM: RADIUS_M }
            : null;
        if (sighting) ctx.ws.toMembers([viewer.id], { type: 'location.updated', familyId, data: sighting });
      }
    }
    if (copied) return;
    await ctx.bus.emit('location.received', {
      userId: device.userId,
      deviceId: device.id,
      members: await ctx.access.memberships(device.userId),
      points: stored,
      current,
      ofCrossing,
    });
  };

  return {
    record: take,

    async still(device) {
      const now = ctx.clock.now();
      const guards = (await ctx.phones.state(device))?.protection ?? {};
      // A phone that may not look does not know either that it has not moved.
      const isBlind = [guards.location, guards.backgroundLocation].some((guard) => guard && guard !== 'ok');
      const [last] = await ctx.db
        .select()
        .from(table)
        .where(eq(table.deviceId, device.id))
        .orderBy(desc(table.at))
        .limit(1);
      if (isBlind || !last || last.motion === 'walking' || last.motion === 'vehicle') return;
      if (last.at > plus(now, `-${STILL_EVERY}`) || last.at < plus(now, `-${SILENT_AFTER}`)) return;
      const rest = { speed: null, heading: null, motion: 'still', source: 'still' } as const;
      await take(device, [{ ...toPoint(last), at: now, ...rest }], { copied: last });
    },

    async current(viewer, subjects) {
      const sights = await ctx.shares.sights(viewer, subjects);
      const items: Sighting[] = [];
      const hidden: { memberId: string; reason: 'me' | 'them' | 'no_data' }[] = [];
      for (const subject of subjects) {
        const memberId = subject.id;
        const sight = sights.get(memberId);
        if (!sight || sight.view === 'none') {
          hidden.push({ memberId, reason: sight?.blockedBy ?? 'them' });
          continue;
        }
        if (sight.view === 'precise') {
          const point = await exact(viewer, subject);
          if (point) items.push({ memberId, point, approximate: false, radiusM: null });
          else hidden.push({ memberId, reason: 'no_data' });
          continue;
        }
        const circle = await circleOf(subject.userId);
        if (circle && circle.pointAt >= sight.since) {
          items.push({ memberId, point: circlePoint(circle), approximate: true, radiusM: RADIUS_M });
        } else hidden.push({ memberId, reason: 'no_data' });
      }
      return { items, hidden };
    },

    async trail(viewer, subject, from, to) {
      const rows = await ctx.db
        .select()
        .from(table)
        .where(and(await visible(viewer, subject), gte(table.at, from), to && lt(table.at, to)))
        .orderBy(asc(table.at));
      return rows.map(toPoint);
    },

    async earliest(viewer, subject, from) {
      const [row] = await ctx.db
        .select({ at: table.at })
        .from(table)
        .where(and(await visible(viewer, subject), gte(table.at, from)))
        .orderBy(asc(table.at))
        .limit(1);
      return row?.at ?? null;
    },

    all: async (userId) =>
      (
        await ctx.db
          .select()
          .from(table)
          .where(await own(userId))
          .orderBy(asc(table.at))
      ).map(toPoint),

    async open(userId, viewerIds, from) {
      const silences = await ctx.emergencies.silences(userId);
      for (const viewerId of new Set(viewerIds)) {
        const kept = silences
          .filter(({ knowers }) => !knowers.has(viewerId))
          .map((silence) =>
            or(lt(table.at, silence.from), silence.until ? gte(table.at, silence.until) : undefined),
          );
        const viewer = sql`array[${viewerId}]::uuid[]`;
        await ctx.db
          .update(table)
          .set({ visibleTo: sql`${table.visibleTo} || ${viewer}` })
          .where(
            and(
              eq(table.userId, userId),
              gte(table.at, from),
              sql`not ${table.visibleTo} @> ${viewer}`,
              ...kept,
            ),
          );
      }
    },

    async close(subjectId, viewerIds, from) {
      const [subject] = await ctx.db
        .select({ userId: members.userId })
        .from(members)
        .where(eq(members.id, subjectId));
      if (!subject?.userId) return;
      const { userId } = subject;
      const watchers = (await ctx.shares.audience(userId)).filter(({ viewer }) =>
        viewerIds.includes(viewer.id),
      );
      const rows = await ctx.db
        .select({ id: table.id, at: table.at, visibleTo: table.visibleTo })
        .from(table)
        .where(and(eq(table.userId, userId), gte(table.at, from), arrayOverlaps(table.visibleTo, viewerIds)));
      for (const { id, at, visibleTo } of rows) {
        const lost = viewerIds.filter(
          (viewerId) =>
            !watchers.some(({ viewer, sightAt }) => viewer.id === viewerId && sightAt(at).view === 'precise'),
        );
        const left = visibleTo.filter((viewerId) => !lost.includes(viewerId));
        if (left.length < visibleTo.length) {
          await ctx.db.update(table).set({ visibleTo: left }).where(eq(table.id, id));
        }
      }
    },

    async ownCircle(userId) {
      const [last] = await ctx.db
        .select({ at: table.at, lat: table.lat, lng: table.lng, secret: users.gridSecret })
        .from(table)
        .innerJoin(users, eq(users.id, table.userId))
        .where(await own(userId))
        .orderBy(desc(table.at))
        .limit(1);
      if (!last) return null;
      const { lat, lng } = moveCircle(last.secret, await circleOf(userId), last);
      return { lat, lng, radiusM: RADIUS_M };
    },

    async closeTo(userId, others, withinM) {
      const heardSince = plus(ctx.clock.now(), `-${STILL_THERE}`);
      const heard = [...(await ctx.phones.main(others))]
        .filter(([, { state }]) => state && state.lastSeenAt >= heardSince)
        .map(([id]) => id);
      const rows = await ctx.db
        .selectDistinctOn([table.userId])
        .from(table)
        .where(inArray(table.userId, [userId, ...heard]))
        .orderBy(table.userId, desc(table.at));
      const person = rows.find((row) => row.userId === userId);
      if (!person) return new Set();
      const close = rows.filter((row) => {
        const doubt = Math.min(row.accuracy, TRUSTED_M) + Math.min(person.accuracy, TRUSTED_M);
        return row !== person && metresBetween(row, person) - doubt <= withinM;
      });
      return new Set(close.map((row) => row.userId));
    },
  };
}
