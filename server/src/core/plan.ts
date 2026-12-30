import { eq } from 'drizzle-orm';
import { families, type Plan } from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';

export interface FamilyPlan {
  plan: Plan;
  until: Date | null;
  limits: { historyDays: number };
}

/** What a family has paid for. The server alone enforces it. */
export interface Plans {
  of(familyId: string): Promise<FamilyPlan>;
}

const LIMITS: Record<Plan, FamilyPlan['limits']> = { free: { historyDays: 2 }, plus: { historyDays: 30 } };

export function createPlans(ctx: Ctx): Plans {
  return {
    async of(familyId) {
      const [family] = await ctx.db
        .select({ plan: families.plan, until: families.planUntil })
        .from(families)
        .where(eq(families.id, familyId));
      if (!family) throw new AppError('not_found');
      const paid = family.plan !== 'free' && (family.until === null || family.until > ctx.clock.now());
      const plan = paid ? family.plan : 'free';
      return { plan, until: paid ? family.until : null, limits: LIMITS[plan] };
    },
  };
}
