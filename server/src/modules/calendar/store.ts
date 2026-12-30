import { and, eq, inArray, type SQL } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { eventChanges, eventMembers, events, type OwnFields } from '../../db/schema/index.ts';
import type { EventView } from './shapes.ts';
import { allDay, at, type Exception, type Series, type When } from './repeat.ts';

/** What every occurrence has from the event, unless it has its own. */
export type Content = Pick<
  EventView,
  'title' | 'kind' | 'place' | 'notes' | 'memberIds' | 'remindMin' | 'tellClose'
>;

/** What is different about one occurrence. */
export interface Own extends Exception {
  content: Partial<Content>;
}

export interface CalendarEvent {
  id: string;
  familyId: string;
  createdBy: string | null;
  createdAt: Date;
  plannedAt: Date;
  lastChangeId: string | null;
  deleted: boolean;
  content: Content;
  series: Series;
  own: ReadonlyMap<string, Own>;
}

/** The events of one family. Whoever is no longer in it is not in them either. */
export async function load(ctx: Ctx, familyId: string, where?: SQL): Promise<CalendarEvent[]> {
  const rows = await ctx.db
    .select()
    .from(events)
    .where(and(eq(events.familyId, familyId), where));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const people = await ctx.db.select().from(eventMembers).where(inArray(eventMembers.eventId, ids));
  const changes = await ctx.db.select().from(eventChanges).where(inArray(eventChanges.eventId, ids));
  const family = (await ctx.access.family(familyId)).map((member) => member.id);
  const present = (memberIds: string[]) => family.filter((id) => memberIds.includes(id));

  return rows.map((row): CalendarEvent => {
    const { id, createdBy, createdAt, plannedAt, lastChangeId, timezone, deletedAt } = row;
    const { title, kind, place, notes, remindMin, tellClose } = row;
    const memberIds = present(people.filter((one) => one.eventId === id).map((one) => one.memberId));
    const { allDay: whole, startsAt, endsAt, startDay, endDay } = row;
    const own = changes
      .filter((change) => change.eventId === id)
      .map(({ day, cancelled, own: { when, ...content } }): [string, Own] => {
        const mine = content.memberIds ? { ...content, memberIds: present(content.memberIds) } : content;
        return [day, { cancelled, when: when ? readWhen(when) : null, content: mine }];
      });
    return {
      id,
      familyId,
      createdBy: createdBy !== null && family.includes(createdBy) ? createdBy : null,
      createdAt,
      plannedAt,
      lastChangeId,
      deleted: deletedAt !== null,
      content: { title, kind, place, notes, memberIds, remindMin, tellClose },
      series: {
        anchor: { allDay: whole, startsAt, endsAt, startDay, endDay },
        every: row.repeatEvery,
        since: row.repeatSince,
        until: row.repeatUntil,
        timezone,
      },
      own: new Map(own),
    };
  });
}

const readWhen = (when: NonNullable<OwnFields['when']>): When => ({
  ...when,
  startsAt: new Date(when.startsAt),
  endsAt: when.endsAt === null ? null : new Date(when.endsAt),
});
const writeWhen = ({ startsAt, endsAt, ...rest }: When): NonNullable<OwnFields['when']> => ({
  ...rest,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt?.toISOString() ?? null,
});

/** The same moments or days, seen from another time zone. */
export const inZone = (when: When, timezone: string): When =>
  when.allDay ? allDay(when.startDay, when.endDay, timezone) : at(when.startsAt, when.endsAt, timezone);

const rowOf = ({ content, series, plannedAt, lastChangeId }: CalendarEvent) => {
  const { memberIds: _, ...fields } = content;
  return {
    ...fields,
    ...series.anchor,
    timezone: series.timezone,
    repeatEvery: series.every,
    repeatSince: series.since,
    repeatUntil: series.until,
    plannedAt,
    lastChangeId,
  };
};

async function writeDetails(ctx: Ctx, { id, content, own }: CalendarEvent): Promise<void> {
  await ctx.db.delete(eventMembers).where(eq(eventMembers.eventId, id));
  if (content.memberIds.length > 0) {
    await ctx.db
      .insert(eventMembers)
      .values(content.memberIds.map((memberId) => ({ eventId: id, memberId })));
  }
  await ctx.db.delete(eventChanges).where(eq(eventChanges.eventId, id));
  if (own.size > 0) {
    await ctx.db.insert(eventChanges).values(
      [...own].map(([day, { cancelled, when, content: mine }]) => ({
        eventId: id,
        day,
        cancelled,
        own: { ...mine, ...(when && { when: writeWhen(when) }) },
      })),
    );
  }
}

/** False when there already is something with this id, in whatever family. Then nothing is stored. */
export async function insert(ctx: Ctx, event: CalendarEvent): Promise<boolean> {
  const { id, familyId, createdBy, createdAt } = event;
  const [made] = await ctx.db
    .insert(events)
    .values({ id, familyId, createdBy, createdAt, ...rowOf(event) })
    .onConflictDoNothing()
    .returning({ id: events.id });
  if (made) await writeDetails(ctx, event);
  return made !== undefined;
}

export async function update(ctx: Ctx, event: CalendarEvent): Promise<void> {
  await ctx.db.update(events).set(rowOf(event)).where(eq(events.id, event.id));
  await writeDetails(ctx, event);
}

export async function bury(ctx: Ctx, eventId: string): Promise<void> {
  await ctx.db.update(events).set({ deletedAt: ctx.clock.now() }).where(eq(events.id, eventId));
}
