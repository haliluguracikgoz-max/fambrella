import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { doses, meds, type DoseRow, type MedRow } from '../../db/schema/index.ts';

/** A dose and its medicine. */
export interface MedDose {
  dose: DoseRow;
  med: MedRow;
}

export const activeMeds = (ctx: Ctx, memberId: string): Promise<MedRow[]> =>
  ctx.db
    .select()
    .from(meds)
    .where(and(eq(meds.memberId, memberId), eq(meds.active, true), isNull(meds.deletedAt)))
    .orderBy(asc(meds.createdAt), asc(meds.name), asc(meds.id));

export const dosesWhere = (ctx: Ctx, ...where: Parameters<typeof and>): Promise<MedDose[]> =>
  ctx.db
    .select({ dose: doses, med: meds })
    .from(doses)
    .innerJoin(meds, eq(meds.id, doses.medId))
    .where(and(...where))
    .orderBy(asc(doses.dueAt), asc(meds.createdAt), asc(meds.name), asc(meds.id));

/** Medicines of the same time belong together: one row, one reminder, one message. */
export function byTime(rows: MedDose[]): MedDose[][] {
  const times = new Map<number, MedDose[]>();
  for (const row of rows) {
    const at = row.dose.dueAt.getTime();
    times.set(at, [...(times.get(at) ?? []), row]);
  }
  return [...times.values()];
}

/** Halves and thirds of a tablet, without the dust of floating point. */
export const tidy = (count: number) => Math.round(count * 1000) / 1000;
