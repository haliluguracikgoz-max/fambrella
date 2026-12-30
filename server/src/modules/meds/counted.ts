import type { Member } from '../../core/access.ts';
import type { Outcome } from '../../core/actions.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { Text } from '../../core/i18n.ts';
import type { MedRow } from '../../db/schema/index.ts';
import type { NotCounted } from './answers.ts';
import { answerDoses } from './doses.ts';
import type { Answer, AnsweredDose } from './shapes.ts';
import { namesOf } from './tell.ts';

/** A dose for which an answer does not count. */
export interface Left {
  med: MedRow;
  why: NotCounted;
}

/** From the app, which shows one dose at a time and hears a refusal as an error. */
export async function answerDose(ctx: Ctx, me: Member, id: string, answer: Answer): Promise<AnsweredDose> {
  const { doses, left } = await answerDoses(ctx, me, [id], answer);
  const [dose] = doses;
  if (!dose) throw new Error('An answered dose is always there');
  const { message, outcome } = await outcomeOf(ctx, me, 1, left);
  const { counted, reason, dueAt } = outcome;
  const text = message ?? undefined;
  if (reason === 'tooEarly') throw new AppError('conflict', { text, details: { dueAt } });
  if (reason === 'tooLate' || reason === 'gone') throw new AppError('gone', { text });
  // It may have waited for hours on a phone without internet, so it says which medicine.
  const said = text && ctx.t(me, 'meds.line', { med: dose.name, dose: text });
  return { ...dose, counted, reason, message: said };
}

/** Says to `me` what became of an answer to `count` doses. */
export async function outcomeOf(
  ctx: Ctx,
  me: Member,
  count: number,
  left: Left[],
): Promise<{ message: Text | null; outcome: Outcome }> {
  const [first] = left;
  if (!first) return { message: null, outcome: { counted: true } };
  const { why } = first;
  const words = await sentence(ctx, me, why);
  const alike = left.filter((one) => isAlike(one.why, why)).map(({ med }) => med);
  return {
    // Two medicines were asked for, and one of them had been taken before: that is said, although the press counts.
    message:
      alike.length === count ? words : { key: 'meds.line', params: { med: namesOf(alike), dose: words } },
    outcome: left.length < count ? { counted: true } : { counted: false, ...why },
  };
}

const isAlike = (one: NotCounted, other: NotCounted) => JSON.stringify(one) === JSON.stringify(other);

async function sentence(ctx: Ctx, me: Member, why: NotCounted): Promise<Text> {
  switch (why.reason) {
    case 'tooEarly':
      return { key: 'meds.tooEarly', params: { time: { time: why.dueAt } } };
    case 'tooLate':
      return { key: 'meds.tooOld' };
    case 'alreadySkipped':
      return { key: 'meds.alreadySkipped', params: { time: { time: why.at } } };
    case 'alreadyTaken': {
      const time = { time: why.at };
      if (why.by === me.id) return { key: 'meds.alreadyTakenByYou', params: { time } };
      const by = (await ctx.access.everybody(me.familyId)).find(({ id }) => id === why.by);
      return by
        ? { key: 'meds.alreadyTakenBy', params: { name: by.displayName, time } }
        : { key: 'meds.alreadyTaken', params: { time } };
    }
  }
}
