import { and, asc, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Ctx } from '../../core/ctx.ts';
import { plus } from '../../core/time.ts';
import { families, members, messages, reports, users, type ReportReason } from '../../db/schema/index.ts';
import { heirOf } from '../families/roles.ts';

/** What `scripts/reports.ts` can do, for whoever reads the reports. Works beside the running server. */
export type Desk = Pick<Ctx, 'db' | 'clock' | 'jobs'>;

/** How soon we act, as `docs/PLAY.md` promises. */
export const hoursFor = (reason: ReportReason) => (reason === 'child' ? 24 : 72);
export const dueAt = ({ reason, createdAt }: { reason: ReportReason; createdAt: Date }) =>
  plus(createdAt, `${hoursFor(reason)}h`);

const light = {
  columns: { file: false },
  extras: { fileSize: sql<number | null>`octet_length(${reports.file})`.as('file_size') },
} as const;

/** What nobody has decided yet. Harm to a child and danger come first, then whoever has waited longest. */
export const openReports = ({ db }: Desk) =>
  db.query.reports.findMany({
    ...light,
    where: isNull(reports.closedAt),
    orderBy: [sql`${reports.reason} not in ('child', 'danger')`, asc(reports.createdAt)],
  });

export async function readReport({ db }: Desk, id: string) {
  const report = await db.query.reports.findFirst({ ...light, where: eq(reports.id, id) });
  if (!report) return null;
  const { reporterId, userId } = report;
  const [others] = userId
    ? await db
        .select({ count: count() })
        .from(reports)
        .where(and(eq(reports.userId, userId), ne(reports.id, id)))
    : [];
  return {
    ...report,
    /** Other reports about the same account. */
    others: others?.count ?? 0,
    together: reporterId && userId ? await familiesOf({ db }, reporterId, userId) : [],
  };
}
export type OpenedReport = NonNullable<Awaited<ReturnType<typeof readReport>>>;

/** The families both are in now, and how many people live there: the fewer, the easier to guess who reported. */
async function familiesOf({ db }: Pick<Desk, 'db'>, one: string, other: string) {
  const [first, second] = [alias(members, 'first'), alias(members, 'second')];
  return db
    .select({
      name: families.name,
      people: db.$count(members, and(eq(members.familyId, families.id), eq(members.status, 'active'))),
    })
    .from(families)
    .innerJoin(first, and(eq(first.familyId, families.id), eq(first.userId, one)))
    .innerJoin(second, and(eq(second.familyId, families.id), eq(second.userId, other)))
    .where(and(eq(first.status, 'active'), eq(second.status, 'active')));
}

export async function readFile({ db }: Desk, id: string) {
  const [row] = await db
    .select({ bytes: reports.file, type: reports.fileType })
    .from(reports)
    .where(eq(reports.id, id));
  return row?.bytes && row.type ? { bytes: row.bytes, type: row.type } : null;
}

/** Whether there is still something to take away. Its author, or the person in the photo, may have been faster. */
export async function isStillThere({ db }: Desk, { userId, content }: OpenedReport): Promise<boolean> {
  const { message, photoId } = content;
  if (message) {
    return (await db.$count(messages, and(eq(messages.id, message.id), isNull(messages.deletedAt)))) > 0;
  }
  if (!photoId || !userId) return false;
  return (await db.$count(users, and(eq(users.id, userId), eq(users.photoId, photoId)))) > 0;
}

/** What becomes of the families that only this person can look after, when the account is closed. */
export async function familiesLeftBy({ db }: Desk, userId: string) {
  const isActive = eq(members.status, 'active');
  const theirs = db
    .select({ id: members.familyId })
    .from(members)
    .where(and(eq(members.userId, userId), eq(members.role, 'owner'), isActive));
  const others = await db
    .select({
      familyId: families.id,
      family: families.name,
      name: members.displayName,
      role: members.role,
      joinedAt: sql<Date>`${members.joinedAt}`.mapWith(members.joinedAt),
    })
    .from(members)
    .innerJoin(families, eq(families.id, members.familyId))
    .where(and(inArray(families.id, theirs), isActive, ne(members.userId, userId)));
  return [...Map.groupBy(others, ({ familyId }) => familyId).values()].map((people) => ({
    name: people[0]?.family ?? '',
    others: people.length,
    heir: heirOf(people)?.name ?? null,
  }));
}

/** Where we can write to them. */
export async function addressOf({ db }: Desk, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return user?.email ?? null;
}

/** Nothing has to be done. False when it was already decided. */
export async function closeReport({ db, clock }: Desk, id: string): Promise<boolean> {
  const closed = await db
    .update(reports)
    .set({ closedAt: clock.now(), outcome: 'nothing' })
    .where(and(eq(reports.id, id), isNull(reports.closedAt)))
    .returning({ id: reports.id });
  return closed.length > 0;
}

/**
 * - `suspend`: the account can no longer write, ask, ring or invite. SOS, position, reminders and all alerts go on: a
 *   report must never take away somebody's protection. `restore` takes it back.
 * - `remove`: the message, the recording or the photo is gone for everybody.
 * - `closeAccount`: as if the person had deleted it.
 *
 * The running server does it, because it also tells the open apps.
 */
export const decide = (
  { jobs, clock }: Desk,
  id: string,
  what: 'suspend' | 'restore' | 'remove' | 'closeAccount',
): Promise<void> =>
  jobs.schedule({
    key: decisionOn(id),
    kind: `reports.${what}`,
    runAt: clock.now(),
    payload: { reportId: id },
  });

/**
 * Takes a suspension back. One that the server has not come to yet does not happen any more. False when the account is
 * not suspended because of this report, so that nothing is left to do.
 */
export async function takeBack(desk: Desk, id: string): Promise<boolean> {
  await desk.jobs.cancel(decisionOn(id));
  const report = await readReport(desk, id);
  if (report?.outcome !== 'suspended' || !report.userId) return false;
  await decide(desk, id, 'restore');
  return true;
}

const decisionOn = (id: string) => `report:${id}:decide`;
