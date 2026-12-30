import { and, asc, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { approximatePositions, positions as table, users } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { moveCircle, RADIUS_M, shownTime, type Circle } from './circle.ts';
import type { Ctx } from './ctx.ts';
import type { LocPoint } from './shapes.ts';
import type { Sight } from './sight.ts';
import { earlier, plus } from './time.ts';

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
   * to them. Repeating the same points is harmless.
   */
  record(device: { id: string; userId: string }, points: LocPoint[]): Promise<void>;
  /** Where the others are now, as far as the viewer may know. */
  current(
    viewer: Member,
    subjects: Member[],
  ): Promise<{ items: Sighting[]; hidden: { memberId: string; reason: 'me' | 'them' | 'no_data' }[] }>;
  /** Exact points from `from` to before `to` that the viewer may see, in order of time. For the person: all. */
  trail(viewer: Member, subject: Member, from: Date, to: Date): Promise<LocPoint[]>;
  /** When the first of these points was recorded, not earlier than `from`. */
  earliest(viewer: Member, subject: Member, from: Date): Promise<Date | null>;
}

type Row = typeof table.$inferSelect;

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
  source: 'still',
  mock: false,
});

/** Older points are not worth keeping: the free history ends there. */
const oldest = (now: Date) => plus(now, '-48h');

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

  const exact = async (viewer: Member, subject: Member, sight: Sight): Promise<LocPoint | null> => {
    const own = viewer.id === subject.id;
    const [row] = await ctx.db
      .select()
      .from(table)
      .where(
        and(
          eq(table.userId, subject.userId),
          own ? undefined : gte(table.at, sight.since),
          own ? undefined : sql`${table.visibleTo} @> array[${viewer.id}]::uuid[]`,
        ),
      )
      .orderBy(desc(table.at))
      .limit(1);
    return row ? toPoint(row) : null;
  };

  return {
    async record(device, points) {
      const now = ctx.clock.now();
      if (points.length === 0 || !(await ctx.phones.isCarried(device))) return;

      const watchers = await ctx.shares.audience(device.userId);
      const watched = (at: Date) => watchers.some((watcher) => watcher.sightAt(at).view !== 'none');
      const live = (await ctx.live.current(device.userId)) !== null;

      // Nobody may see it and nothing is going on: then it is nobody's business, not even the database's.
      const byTime = new Map<number, LocPoint>();
      for (const point of points) {
        const at = earlier(point.at, now);
        if (at > oldest(now) && (live || watched(at))) byTime.set(at.getTime(), { ...point, at });
      }
      const kept = [...byTime.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
      if (kept.length === 0) return;

      const [before] = await ctx.db
        .select({ at: table.at })
        .from(table)
        .where(eq(table.userId, device.userId))
        .orderBy(desc(table.at))
        .limit(1);
      const rows = await ctx.db
        .insert(table)
        .values(
          kept.map((point) => ({
            ...point,
            userId: device.userId,
            deviceId: device.id,
            receivedAt: now,
            visibleTo: watchers.filter((w) => w.sightAt(point.at).view === 'precise').map((w) => w.viewer.id),
          })),
        )
        .onConflictDoNothing({ target: [table.deviceId, table.at] })
        .returning();
      const stored = rows
        .map((row) => ({ ...toPoint(row), visibleTo: row.visibleTo }))
        .sort((a, b) => a.at.getTime() - b.at.getTime());
      const latest = stored.at(-1);
      if (!latest) return;

      const current = !before || latest.at > before.at;
      if (current) {
        const sights = watchers.map((watcher) => ({ ...watcher, view: watcher.sightAt(now).view }));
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
      const members = await ctx.access.memberships(device.userId);
      await ctx.bus.emit('location.received', {
        userId: device.userId,
        deviceId: device.id,
        members,
        points: stored,
        current,
      });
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
          const point = await exact(viewer, subject, sight);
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
      const own = viewer.id === subject.id;
      const rows = await ctx.db
        .select()
        .from(table)
        .where(
          and(
            eq(table.userId, subject.userId),
            gte(table.at, from),
            lt(table.at, to),
            own ? undefined : sql`${table.visibleTo} @> array[${viewer.id}]::uuid[]`,
          ),
        )
        .orderBy(asc(table.at));
      return rows.map(toPoint);
    },

    async earliest(viewer, subject, from) {
      const own = viewer.id === subject.id;
      const [row] = await ctx.db
        .select({ at: table.at })
        .from(table)
        .where(
          and(
            eq(table.userId, subject.userId),
            gte(table.at, from),
            own ? undefined : sql`${table.visibleTo} @> array[${viewer.id}]::uuid[]`,
          ),
        )
        .orderBy(asc(table.at))
        .limit(1);
      return row?.at ?? null;
    },
  };
}
