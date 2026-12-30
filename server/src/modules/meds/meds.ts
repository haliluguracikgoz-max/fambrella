import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { localDay, localTime } from '../../core/time.ts';
import { feedEntries, meds, notifications, type MedRow, type MedStock } from '../../db/schema/index.ts';
import { askConsent, consents, hasAgreed } from '../health/consent.ts';
import { dropOpen, rewrite, setClock, writeAhead } from './doses.ts';
import { alone, maySee, peopleFor, viewersOf } from './people.ts';
import { activeMeds, tidy } from './rows.ts';
import { daysCovered } from './schedule.ts';
import type { Med, MedChange, NewMed, Refill } from './shapes.ts';
import { tellEdited, type Edit } from './tell.ts';

const toMed = (row: MedRow, agreed: boolean): Med => ({ ...row, waiting: !agreed });

/** Until the person agrees, what somebody entered for them exists only for that one. */
const isVisible = (row: MedRow, me: Member, agreed: boolean) => agreed || row.createdBy === me.id;

export async function medsOf(ctx: Ctx, me: Member, memberId?: string): Promise<Med[]> {
  if (memberId !== undefined) await ctx.access.member(me, memberId);
  const people = (await peopleFor(ctx, me)).filter(({ id }) => memberId === undefined || id === memberId);
  if (people.length === 0) return [];
  const users = await consents(ctx).has(
    people.map((person) => person.userId),
    'health',
  );
  const agreed = new Set(people.filter(({ userId }) => users.has(userId)).map(({ id }) => id));
  const rows = await ctx.db
    .select()
    .from(meds)
    .where(
      and(
        inArray(
          meds.memberId,
          people.map((person) => person.id),
        ),
        isNull(meds.deletedAt),
      ),
    )
    .orderBy(asc(meds.createdAt), asc(meds.name), asc(meds.id));
  return rows
    .filter((row) => isVisible(row, me, agreed.has(row.memberId)))
    .map((row) => toMed(row, agreed.has(row.memberId)));
}

export async function addMed(ctx: Ctx, me: Member, input: NewMed): Promise<Med> {
  const person = await ctx.access.member(me, input.memberId);
  ctx.access.require(me, 'meds.edit', person);
  return alone(ctx, person.id, async () => {
    if (person.id === me.id) await consents(ctx).require(person.userId, 'health');
    const agreed = await hasAgreed(ctx, person.userId);
    const now = ctx.clock.now();
    const { stock, ...plan } = input;
    const values = {
      ...plan,
      familyId: me.familyId,
      startDate: plan.startDate ?? localDay(now, person.timezone),
      stock: stock ? { ...stock, box: stock.left } : null,
      createdBy: me.id,
      createdAt: now,
      updatedAt: now,
    };
    checkDates(values);
    const [row] = await ctx.db.insert(meds).values(values).onConflictDoNothing().returning();
    if (!row) return addedBefore(ctx, me, input.id ?? '', agreed);
    if (agreed) await writeAhead(ctx, person);
    else await askConsent(ctx, person, me);
    await announce(ctx, me, person, row, agreed, 'added');
    return toMed(row, agreed);
  });
}

/** The answer to the first request got lost and the phone asks again. */
async function addedBefore(ctx: Ctx, me: Member, id: string, agreed: boolean): Promise<Med> {
  const [row] = await ctx.db.select().from(meds).where(eq(meds.id, id));
  if (row?.createdBy !== me.id || row.deletedAt) throw new AppError('conflict');
  return toMed(row, agreed);
}

export const changeMed = (ctx: Ctx, me: Member, id: string, change: MedChange): Promise<Med> =>
  edit(ctx, me, id, async ({ row, person, agreed }) => {
    const { stock: count, ...plan } = change;
    const next: MedRow = { ...row, ...given(plan) };
    if (count !== undefined) Object.assign(next, countedAgain(ctx, person, next, count));
    checkDates(next);
    const kind = kindOf(row, next);
    if (!kind && isDeepStrictEqual(next.stock, row.stock)) return toMed(row, agreed);
    next.updatedAt = ctx.clock.now();
    await ctx.db.update(meds).set(next).where(eq(meds.id, id));
    if (agreed && kind) await rewrite(ctx, person, row, next);
    await announce(ctx, me, person, next, agreed, kind);
    return toMed(next, agreed);
  });

export const removeMed = (ctx: Ctx, me: Member, id: string): Promise<void> =>
  edit(ctx, me, id, async ({ row, person, agreed }) => {
    // What was taken stays in the history, and nobody hears of a missed dose of something that is gone.
    await dropOpen(ctx, id);
    const now = ctx.clock.now();
    await ctx.db
      .update(meds)
      .set({ deletedAt: now, updatedAt: now, plannedUntil: null })
      .where(eq(meds.id, id));
    await announce(ctx, me, person, row, agreed, 'removed');
  });

/** "Kutu yenilendi". */
export const refillMed = (ctx: Ctx, me: Member, id: string, refill: Refill): Promise<Med> =>
  edit(ctx, me, id, async ({ row, person, agreed }) => {
    if (!row.stock) throw new AppError('conflict', { text: { key: 'meds.notCounted' } });
    if (refill.id !== undefined && refill.id === row.stockRefillId) return toMed(row, agreed);
    const next: MedRow = {
      ...row,
      stock: { ...row.stock, left: tidy(row.stock.left + refill.add), box: refill.add },
      stockRefillId: refill.id ?? null,
      stockWarnedAt: null,
      stockLastDayWarnedAt: null,
      updatedAt: ctx.clock.now(),
    };
    await ctx.db.update(meds).set(next).where(eq(meds.id, id));
    await announce(ctx, me, person, next, agreed, null);
    return toMed(next, agreed);
  });

/** For the health card: what the person takes these days. */
export async function medicinesOf(ctx: Ctx, memberId: string, day: string) {
  return (await activeMeds(ctx, memberId))
    .filter(({ startDate, endDate }) => startDate <= day && (endDate === null || endDate >= day))
    .map(({ name, dose }) => ({ name, dose }));
}

/** The person said yes: what others entered for them starts now. */
export const startWaiting = (ctx: Ctx, person: Member): Promise<void> =>
  alone(ctx, person.id, async () => {
    const waiting = await activeMeds(ctx, person.id);
    if (waiting.length === 0) return;
    await writeAhead(ctx, person);
    await setClock(ctx, person);
    const viewers = await viewersOf(ctx, person);
    for (const { id } of waiting) {
      const data = { id, memberId: person.id };
      ctx.ws.toMembers(viewers, { type: 'med.changed', familyId: person.familyId, data });
    }
  });

/** The person does not want us to know: nothing is left, neither in "Akış" nor in what others were told. */
export async function forgetMeds(ctx: Ctx, person: { id: string; familyId: string }): Promise<void> {
  const viewers = (await ctx.access.family(person.familyId)).map((member) => member.id);
  await ctx.jobs.cancel(`meds:${person.id}`);
  const gone = await ctx.db.delete(meds).where(eq(meds.memberId, person.id)).returning({ id: meds.id });
  for (const { id } of gone) {
    const data = { id, memberId: person.id };
    ctx.ws.toMembers(viewers, { type: 'med.changed', familyId: person.familyId, data });
  }
  await ctx.db
    .delete(feedEntries)
    .where(
      and(
        eq(feedEntries.subjectId, person.id),
        inArray(feedEntries.type, ['dose.missed', 'dose.late', 'med.low']),
      ),
    );
  await ctx.db
    .delete(notifications)
    .where(
      and(
        inArray(notifications.type, ['dose.missed', 'dose.taken', 'med.low', 'med.changed']),
        or(eq(notifications.subjectId, person.id), eq(notifications.memberId, person.id)),
      ),
    );
}

interface Editable {
  row: MedRow;
  person: Member;
  agreed: boolean;
}

async function edit<T>(ctx: Ctx, me: Member, id: string, work: (med: Editable) => Promise<T>): Promise<T> {
  const find = async () => {
    const [row] = await ctx.db.select().from(meds).where(eq(meds.id, id));
    if (!row || row.familyId !== me.familyId || row.deletedAt) throw new AppError('not_found');
    return row;
  };
  const { memberId } = await find();
  const person = await ctx.access.member(me, memberId);
  return alone(ctx, person.id, async () => {
    const row = await find();
    const agreed = await hasAgreed(ctx, person.userId);
    if (!isVisible(row, me, agreed) || !(await maySee(ctx, me, person))) throw new AppError('not_found');
    ctx.access.require(me, 'meds.edit', person);
    return work({ row, person, agreed });
  });
}

/** Without what was not mentioned. */
const given = <T extends object>(values: T) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

function checkDates({ startDate, endDate }: { startDate: string; endDate?: string | null | undefined }) {
  if (endDate && endDate < startDate) {
    throw new AppError('invalid_request', { text: { key: 'meds.endsBeforeStart' } });
  }
}

/** Somebody counted what is in the box. That is no new box: a warning comes again only after there was enough. */
function countedAgain(
  ctx: Ctx,
  person: Member,
  med: MedRow,
  count: Omit<MedStock, 'box'> | null,
): Pick<MedRow, 'stock' | 'stockWarnedAt' | 'stockLastDayWarnedAt'> {
  if (!count) return { stock: null, stockWarnedAt: null, stockLastDayWarnedAt: null };
  const now = ctx.clock.now();
  const slot = { day: localDay(now, person.timezone), time: localTime(now, person.timezone) };
  const days = daysCovered(med, count, slot) ?? Infinity;
  return {
    stock: { ...count, box: Math.max(count.left, med.stock?.box ?? 0) },
    stockWarnedAt: days > count.warnDays ? null : med.stockWarnedAt,
    stockLastDayWarnedAt: days > 1 ? null : med.stockLastDayWarnedAt,
  };
}

/** Null when only the count of the box is another one. */
function kindOf(before: MedRow, after: MedRow): Edit | null {
  if (before.active !== after.active) return after.active ? 'resumed' : 'stopped';
  const plan = ({ name, dose, times, days, startDate, endDate, note }: MedRow) => ({
    name,
    dose,
    times,
    days,
    startDate,
    endDate,
    note,
  });
  return isDeepStrictEqual(plan(before), plan(after)) ? null : 'changed';
}

/** After every change: the clock, the person's phone, open screens, and a word to the person if it was not them. */
async function announce(
  ctx: Ctx,
  me: Member,
  person: Member,
  row: MedRow,
  agreed: boolean,
  what: Edit | null,
): Promise<void> {
  ctx.ws.toMembers(agreed ? await viewersOf(ctx, person) : [me.id], {
    type: 'med.changed',
    familyId: person.familyId,
    data: { id: row.id, memberId: person.id },
  });
  if (!agreed || !what) return;
  await setClock(ctx, person);
  await ctx.deviceConfig.touch([person.userId]);
  if (me.id !== person.id) await tellEdited(ctx, me, person, row, what);
}
