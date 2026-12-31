import { and, asc, eq, gt, gte, inArray, isNotNull, lte, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { addDays, daysBetween, earlier, later, localDay, momentOf, plus } from '../../core/time.ts';
import { doses, meds, type DoseRow, type MedRow } from '../../db/schema/index.ts';
import { hasAgreed } from '../health/consent.ts';
import { afterAnswer, hasFallenAway, heard, isTaken, ON_TIME, whyNot, type Answered } from './answers.ts';
import type { Left } from './counted.ts';
import { activeMember, alone, maySee, peopleFor, viewersOf } from './people.ts';
import { activeMeds, dosesWhere, tidy, type MedDose } from './rows.ts';
import { afterJourney, dosesBetween, replan, type Earlier, type PlannedDose } from './schedule.ts';
import type { Answer, Dose, DoseQuery } from './shapes.ts';
import { checkStock } from './stock.ts';
import { tellMissed, tellTaken, writeFeed } from './tell.ts';

/** The phone holds the reminders of seven days. One more covers the time until the next daily round. */
const AHEAD_DAYS = 8;
/** On the person's clock: new days are written, and a box that runs low is mentioned. */
const ROUND = '10:00';
/** After a restart the phones first hand in what was answered while nobody was there to hear it. */
const HEAR_FIRST = '5m';
const MAX_DAYS = 62;

const toDose = ({ dose, med }: MedDose, now: Date): Dose => ({
  id: dose.id,
  medId: med.id,
  memberId: dose.memberId,
  name: med.name,
  dose: med.dose,
  note: med.note,
  day: dose.day,
  time: dose.time,
  dueAt: dose.dueAt,
  state: dose.state === 'open' ? (dose.dueAt <= now ? 'due' : 'upcoming') : dose.state,
  at: dose.at,
  by: dose.byId,
});

export async function dosesOf(ctx: Ctx, me: Member, { memberId, ...days }: DoseQuery): Promise<Dose[]> {
  if (memberId !== undefined) await ctx.access.member(me, memberId);
  const people = (await peopleFor(ctx, me)).filter(({ id }) => memberId === undefined || id === memberId);
  if (people.length === 0) return [];
  const now = ctx.clock.now();
  const wanted = people.map(({ id, timezone }) => {
    const today = localDay(now, timezone);
    const { from = addDays(today, -6), to = addDays(today, 7) } = days;
    if (daysBetween(from, to) >= MAX_DAYS) throw new AppError('invalid_request');
    return and(eq(doses.memberId, id), gte(doses.day, from), lte(doses.day, to));
  });
  return (await asKnownTo(ctx, me, await dosesWhere(ctx, or(...wanted)))).map((row) => toDose(row, now));
}

/** Whoever a silent SOS leaves out must not see that the phone of the person still answers, nor must their tablet. */
async function asKnownTo(ctx: Ctx, me: Member, rows: MedDose[]): Promise<MedDose[]> {
  const now = ctx.clock.now();
  const people = new Set(rows.filter(({ dose }) => dose.held).map(({ dose }) => dose.memberId));
  const known = new Set<string>();
  for (const id of people) if ((await ctx.emergencies.mayHear(id, [me.id])).length > 0) known.add(id);
  if (known.has(me.id) && (await ctx.emergencies.isAway(me.userId))) known.delete(me.id);
  return rows.map((row) => (known.has(row.dose.memberId) ? { ...row, dose: heard(row.dose, now) } : row));
}

/* Writing ahead */

const insertDoses = async (ctx: Ctx, med: MedRow, planned: PlannedDose[]) => {
  if (planned.length === 0) return;
  const rows = planned.map((dose) => ({
    ...dose,
    medId: med.id,
    memberId: med.memberId,
    state: 'open' as const,
  }));
  await ctx.db.insert(doses).values(rows).onConflictDoNothing();
};

const plannedUntil = (ctx: Ctx, med: MedRow, day: string | null) =>
  ctx.db.update(meds).set({ plannedUntil: day }).where(eq(meds.id, med.id));

/** Writes the doses of the next days that are not there yet. Nobody is asked for a time that has passed. */
export async function writeAhead(ctx: Ctx, person: Member): Promise<void> {
  const now = ctx.clock.now();
  const today = localDay(now, person.timezone);
  const until = addDays(today, AHEAD_DAYS);
  for (const med of await activeMeds(ctx, person.id)) {
    const next = med.plannedUntil === null ? today : addDays(med.plannedUntil, 1);
    if (next > until) continue;
    const planned = dosesBetween(med, next > today ? next : today, until, person.timezone);
    await insertDoses(
      ctx,
      med,
      planned.filter((dose) => dose.dueAt > now),
    );
    await plannedUntil(ctx, med, until);
  }
}

/** Whether anything would still ring for this person, today or later. */
export async function isReminded(ctx: Ctx, person: Member): Promise<boolean> {
  if (!(await hasAgreed(ctx, person.userId))) return false;
  const now = ctx.clock.now();
  const today = localDay(now, person.timezone);
  return (await activeMeds(ctx, person.id)).some(
    (med) =>
      med.endDate === null ||
      dosesBetween(med, today, med.endDate, person.timezone).some(({ dueAt }) => dueAt > now),
  );
}

export const dropOpen = (ctx: Ctx, medId: string) =>
  ctx.db.delete(doses).where(and(eq(doses.medId, medId), eq(doses.state, 'open')));

/** The plan of a medicine changed from `before` to `after`. */
export async function rewrite(ctx: Ctx, person: Member, before: MedRow, after: MedRow): Promise<void> {
  if (!after.active || !before.active) {
    await dropOpen(ctx, after.id);
    await plannedUntil(ctx, after, null);
    return writeAhead(ctx, person);
  }
  const now = ctx.clock.now();
  const today = localDay(now, person.timezone);
  const until = addDays(today, AHEAD_DAYS);
  // Since yesterday, because at midnight the last dose of the day may still wait for its answer.
  const from = addDays(today, -1);
  const written = await ctx.db
    .select()
    .from(doses)
    .where(and(eq(doses.medId, after.id), gte(doses.day, from)))
    .orderBy(asc(doses.dueAt));
  const range = { from, to: until, timezone: person.timezone, now };
  const { moved, dropped, added } = replan(before, after, written, range);
  if (dropped.length > 0) {
    await ctx.db.delete(doses).where(
      inArray(
        doses.id,
        dropped.map((dose) => dose.id),
      ),
    );
  }
  for (const { dose, to } of moved) {
    await ctx.db.update(doses).set({ time: to.time, dueAt: to.dueAt }).where(eq(doses.id, dose.id));
  }
  await insertDoses(ctx, after, added);
  await plannedUntil(ctx, after, until);
}

/* The clock */

const clockKey = (memberId: string) => `meds:${memberId}:clock`;

/** When time does something to this person's medicines next. */
export async function setClock(ctx: Ctx, person: Member, notBefore = ctx.clock.now()): Promise<void> {
  if ((await activeMeds(ctx, person.id)).length === 0) return ctx.jobs.cancel(clockKey(person.id));
  const now = ctx.clock.now();
  const [open] = await ctx.db
    .select({ dueAt: doses.dueAt })
    .from(doses)
    .where(and(eq(doses.memberId, person.id), eq(doses.state, 'open')))
    .orderBy(asc(doses.dueAt))
    .limit(1);
  const today = localDay(now, person.timezone);
  const rounds = [today, addDays(today, 1)].map((day) => momentOf(day, ROUND, person.timezone));
  const round = rounds.find((at) => at > now) ?? plus(now, '1d');
  await ctx.jobs.schedule({
    key: clockKey(person.id),
    kind: 'meds.clock',
    runAt: later(notBefore, open ? earlier(plus(open.dueAt, ON_TIME), round) : round),
    payload: { memberId: person.id },
  });
}

export async function onClock(ctx: Ctx, memberId: string): Promise<void> {
  const person = await activeMember(ctx, memberId);
  if (!person || !(await hasAgreed(ctx, person.userId))) return;
  await alone(ctx, memberId, async () => {
    const moved = await followTimezone(ctx, person);
    const hearing = plus(ctx.phones.openSince(), HEAR_FIRST);
    if (ctx.clock.now() >= hearing) await markMissed(ctx, person);
    await writeAhead(ctx, person);
    await checkStock(ctx, person);
    await setClock(ctx, person, hearing);
    // Every day, so that a phone that stays quiet for a while always knows the next seven days.
    await ctx.deviceConfig.touch([person.userId], { quiet: !moved });
  });
}

/** What a journey has taken out of the day. Nobody has answered it, so it has no `at`. */
const FELL_AWAY = { state: 'skipped', at: null, byId: null } as const;

/** Nine o'clock is where the person is. */
async function followTimezone(ctx: Ctx, person: Member): Promise<boolean> {
  const now = ctx.clock.now();
  const written = await ctx.db
    .select()
    .from(doses)
    .where(and(eq(doses.memberId, person.id), gt(doses.dueAt, plus(now, '-8d'))))
    .orderBy(asc(doses.dueAt));
  const planned = (dose: DoseRow) => momentOf(dose.day, dose.time, person.timezone);
  // Whoever flies back, or a phone that was wrong about the clock for a minute, gets back what had fallen away.
  const isComing = (dose: DoseRow) =>
    dose.state === 'open'
      ? later(dose.dueAt, planned(dose)) > now
      : hasFallenAway(dose) && planned(dose) > now;
  const coming = written.filter(isComing);
  const isWrong = (dose: DoseRow) => planned(dose).getTime() !== dose.dueAt.getTime();
  const medIds = new Set(coming.filter(isWrong).map((dose) => dose.medId));
  if (medIds.size === 0) return false;
  for (const medId of medIds) {
    const ofMed = coming.filter((dose) => dose.medId === medId);
    const before = written.filter((dose) => dose.medId === medId && !ofMed.includes(dose));
    const { moved, dropped } = afterJourney(ofMed, earlierOf(before), person.timezone, now);
    const changes = [
      ...moved.map(({ dose, dueAt }) => ({ id: dose.id, to: { dueAt, state: 'open' as const } })),
      ...dropped.map(({ dose, dueAt }) => ({ id: dose.id, to: { dueAt, ...FELL_AWAY } })),
    ];
    for (const { id, to } of changes) await ctx.db.update(doses).set(to).where(eq(doses.id, id));
  }
  await tellScreens(ctx, person, medIds);
  return true;
}

/**
 * The dose before a journey went on. One without an answer may have been taken all the same: its answer is often still
 * on its way from a phone that was on the plane, and the phone goes on asking for it.
 */
function earlierOf(before: DoseRow[]): Earlier | null {
  const slot = before.at(-1);
  if (!slot) return null;
  const taken = before.filter((dose) => dose.state !== 'skipped').map((dose) => dose.at ?? dose.dueAt);
  return { slot, takenAt: taken.length > 0 ? taken.reduce(later) : null };
}

async function markMissed(ctx: Ctx, person: Member): Promise<void> {
  const now = ctx.clock.now();
  const overdue = await ctx.db
    .update(doses)
    .set({ state: 'missed' })
    .where(
      and(eq(doses.memberId, person.id), eq(doses.state, 'open'), lte(doses.dueAt, plus(now, `-${ON_TIME}`))),
    )
    .returning({ id: doses.id });
  if (overdue.length === 0) return;
  const missed = await dosesWhere(
    ctx,
    inArray(
      doses.id,
      overdue.map((dose) => dose.id),
    ),
  );
  // An app that is off has not reminded them, so nobody can say that they forgot it.
  if (!person.offSince) await tellMissed(ctx, person, missed);
  for (const { dose, med } of person.offSince ? [] : missed) {
    await writeFeed(ctx, person, { dose, med });
    if (dose.held) continue;
    await ctx.bus.emit('med.missed', {
      doseId: dose.id,
      medId: med.id,
      familyId: person.familyId,
      memberId: person.id,
      medName: med.name,
      dueAt: dose.dueAt,
    });
  }
  await tellScreens(ctx, person, new Set(missed.map(({ med }) => med.id)));
}

async function tellScreens(ctx: Ctx, person: Member, medIds: Set<string>, held = false): Promise<void> {
  const everybody = await viewersOf(ctx, person);
  const viewers = held ? await ctx.emergencies.readers(person.id, everybody) : everybody;
  for (const id of medIds) {
    const data = { id, memberId: person.id };
    ctx.ws.toMembers(viewers, { type: 'med.changed', familyId: person.familyId, data });
  }
}

/* Answers */

/**
 * Answers doses of one person, each for itself: one of them may have been taken before or have another time by now. Those
 * that are no longer in the plan are left out. `left` are those for which the answer does not count.
 */
export async function answerDoses(
  ctx: Ctx,
  me: Member,
  ids: string[],
  answer: Answer,
): Promise<{ doses: Dose[]; left: Left[] }> {
  const [first] = await dosesWhere(ctx, inArray(doses.id, ids), eq(meds.familyId, me.familyId));
  if (!first) throw new AppError('not_found');
  const person = await ctx.access.member(me, first.dose.memberId);
  if (!(await maySee(ctx, me, person))) throw new AppError('not_found');
  ctx.access.require(me, 'meds.edit', person);
  return alone(ctx, person.id, async () => {
    const now = ctx.clock.now();
    const rows = await dosesWhere(ctx, inArray(doses.id, ids), eq(doses.memberId, person.id));
    // What anybody else says needs no phone of the person, and neither does what they say on another one.
    const isHeld = me.id === person.id && (await ctx.emergencies.heldFrom(person.userId)).size > 0;
    const known = await asKnownTo(ctx, me, structuredClone(rows));
    const left: Left[] = [];
    const changed = new Set<string>();
    for (const [i, row] of rows.entries()) {
      const next = afterAnswer(isHeld ? heard(row.dose, now) : row.dose, answer, now);
      const why = whyNot(known[i]?.dose ?? row.dose, answer, next, me.id);
      if (why) left.push({ med: row.med, why });
      if (typeof next === 'string') continue;
      if (isHeld) await hold(ctx, row.dose, answer.state, next.at ?? answer.at);
      else await settle(ctx, me, person, row, next);
      changed.add(row.med.id);
    }
    if (changed.size > 0) {
      await tellScreens(ctx, person, changed, isHeld);
      await setClock(ctx, person);
      await ctx.deviceConfig.touch([person.userId]);
    }
    return { doses: (await asKnownTo(ctx, me, rows)).map((row) => toDose(row, now)), left };
  });
}

/** Changes `dose` as well. */
async function hold(ctx: Ctx, dose: DoseRow, state: Answer['state'], at: Date): Promise<void> {
  dose.held = { state, at: at.toISOString() };
  await ctx.db.update(doses).set({ held: dose.held }).where(eq(doses.id, dose.id));
  await lookAgain(ctx, dose.memberId);
}

const lookAgain = (ctx: Ctx, memberId: string) =>
  ctx.jobs.schedule({
    key: `meds:${memberId}:held`,
    kind: 'meds.held',
    runAt: plus(ctx.clock.now(), '5m'),
    payload: { memberId },
  });

/** Once nobody is left out any more, it is as if the phone had come back and brought its answers. */
export async function onHeld(ctx: Ctx, memberId: string): Promise<void> {
  const person = await activeMember(ctx, memberId);
  if (!person) return;
  if ((await ctx.emergencies.cutOff(person.userId)).size > 0) return lookAgain(ctx, memberId);
  for (const { dose } of await dosesWhere(ctx, eq(doses.memberId, memberId), isNotNull(doses.held))) {
    if (!dose.held) continue;
    const { state, at } = dose.held;
    await ctx.db.update(doses).set({ held: null }).where(eq(doses.id, dose.id));
    await answerDoses(ctx, person, [dose.id], { state, at: new Date(at) });
  }
}

/** Changes `row` as well. */
async function settle(
  ctx: Ctx,
  me: Member,
  person: Member,
  row: MedDose,
  next: Omit<Answered, 'dueAt'>,
): Promise<void> {
  const { dose, med } = row;
  const now = ctx.clock.now();
  const before = { ...dose };
  Object.assign(dose, next, { byId: next.at ? me.id : null });
  if (isTaken(dose.state) !== isTaken(before.state)) await takeFromBox(ctx, dose, med);
  await ctx.db.update(doses).set(dose).where(eq(doses.id, dose.id));
  await writeFeed(ctx, person, row);
  if (!isTaken(dose.state)) return;

  if (!isTaken(before.state)) {
    await ctx.bus.emit('med.taken', {
      doseId: dose.id,
      medId: med.id,
      familyId: person.familyId,
      memberId: person.id,
      medName: med.name,
      wasMissed: before.missedToldTo.length > 0,
      at: dose.at ?? now,
    });
  }
  // Both a minute later: several medicines are answered one after the other, and one message is enough.
  const soon = plus(now, '1m');
  if (med.stock) {
    await ctx.jobs.schedule({
      key: `meds:${person.id}:stock`,
      kind: 'meds.stock',
      runAt: soon,
      payload: { memberId: person.id },
    });
  }
  if (dose.missedToldTo.length > 0) {
    await ctx.jobs.schedule({
      key: `meds:${person.id}:taken:${dose.dueAt.getTime()}`,
      kind: 'meds.taken',
      runAt: soon,
      payload: { memberId: person.id, dueAt: dose.dueAt.getTime() },
    });
  }
}

/** Taking a dose lowers the stock, taking the answer back puts exactly that back into the box. */
async function takeFromBox(ctx: Ctx, dose: DoseRow, med: MedRow): Promise<void> {
  const used = isTaken(dose.state) && med.stock ? Math.min(med.stock.left, med.stock.perDose) : 0;
  if (med.stock) {
    med.stock = { ...med.stock, left: tidy(med.stock.left + dose.stockUsed - used) };
    await ctx.db.update(meds).set({ stock: med.stock }).where(eq(meds.id, med.id));
  }
  dose.stockUsed = used;
}

/** Somebody was told that it was missed, and now it was taken after all. */
export async function onTaken(ctx: Ctx, memberId: string, dueAt: Date): Promise<void> {
  const person = await activeMember(ctx, memberId);
  if (!person) return;
  await alone(ctx, memberId, async () => {
    const rows = await dosesWhere(ctx, eq(doses.memberId, memberId), eq(doses.dueAt, dueAt));
    const taken = rows.filter(({ dose }) => dose.missedToldTo.length > 0 && isTaken(dose.state));
    if (taken.length === 0) return;
    await tellTaken(ctx, person, taken);
    await ctx.db
      .update(doses)
      .set({ missedToldTo: [] })
      .where(
        inArray(
          doses.id,
          taken.map(({ dose }) => dose.id),
        ),
      );
  });
}
