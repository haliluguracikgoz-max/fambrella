import { and, gt, inArray, lt } from 'drizzle-orm';
import type { ActionAnswer, ActionCall } from '../../core/actions.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceConfigParts, DeviceOwner, Reminder } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import type { Words } from '../../core/notify.ts';
import { earlier, plus, type Duration } from '../../core/time.ts';
import { doses } from '../../db/schema/index.ts';
import { hasFallenAway, heard, ON_TIME } from './answers.ts';
import { outcomeOf } from './counted.ts';
import { answerDoses } from './doses.ts';
import { byTime, dosesWhere, type MedDose } from './rows.ts';
import { namesOf } from './tell.ts';

/** What the phone of the person knows about their doses, so that it reminds on time without internet. */

const REMINDER_DAYS: Duration = '7d';
/** After this nobody should take it any more, at the latest when the next one is due. */
const SHOWN_FOR: Duration = '12h';
const AGAIN_EVERY_MIN = 10;
const LATER_MIN = 10;
/** Pressed in time, but the phone was offline. */
const DELAY: Duration = '7d';

const write = (ctx: Ctx, owner: DeviceOwner, words: Words) =>
  typeof words === 'string' ? words : ctx.t(owner, words.key, words.params);

/** The right to answer all doses of one time, as long as they are shown and a while longer. */
function token(ctx: Ctx, group: MedDose[], state: 'taken' | 'skipped', until: Date): string {
  const ttl = plus(until, DELAY).getTime() - ctx.clock.now().getTime();
  const ids = group.map(({ dose }) => dose.id);
  return ctx.actions.token(
    group[0]?.dose.memberId ?? '',
    'meds.answer',
    { doseIds: ids, state },
    `${ttl / 1000}s`,
  );
}

/** The app makes it itself, see "In the app" in `docs/api/features.md`. */
const tagOf = (memberId: string, at: Date) => `dose:${memberId}:${at.getTime()}`;

/** One text for one medicine, otherwise a line for each. */
function details(ctx: Ctx, owner: DeviceOwner, group: MedDose[]): string {
  const lines = group.map(({ med }) => {
    const { name, dose, note } = med;
    const amount = note ? ctx.t(owner, 'meds.withNote', { dose, note }) : dose;
    return group.length === 1 ? amount : ctx.t(owner, 'meds.line', { med: name, dose: amount });
  });
  return lines.join('\n');
}

/** As the person knows them, also what they said during a silent SOS, but that only on the phone they said it on. */
async function ownDoses(ctx: Ctx, owner: DeviceOwner, ...where: Parameters<typeof and>): Promise<MedDose[]> {
  const ids = owner.members.map((member) => member.id);
  if (ids.length === 0) return [];
  const rows = await dosesWhere(ctx, inArray(doses.memberId, ids), ...where);
  if (await ctx.emergencies.isAway(owner.userId)) return rows;
  return rows.map(({ dose, med }) => ({ dose: heard(dose, ctx.clock.now()), med }));
}

export async function remindersFor(ctx: Ctx, owner: DeviceOwner): Promise<Reminder[]> {
  const now = ctx.clock.now();
  const rows = await ownDoses(ctx, owner, gt(doses.dueAt, plus(now, `-${SHOWN_FOR}`)));
  // What a journey has taken out of the day ends nothing: it is never asked for.
  const nextOf = ({ dose, med }: MedDose) =>
    rows.find((row) => row.med.id === med.id && row.dose.dueAt > dose.dueAt && !hasFallenAway(row.dose))?.dose
      .dueAt;
  const reminders: Reminder[] = [];
  for (const { id: memberId } of owner.members) {
    const open = rows.filter(
      ({ dose }) =>
        dose.memberId === memberId &&
        (dose.state === 'open' || dose.state === 'missed') &&
        dose.dueAt < plus(now, REMINDER_DAYS),
    );
    for (const group of byTime(open)) {
      const at = group[0]?.dose.dueAt ?? now;
      const expiresAt = group
        .map((row) => nextOf(row) ?? plus(at, SHOWN_FOR))
        .reduce(earlier, plus(at, SHOWN_FOR));
      if (expiresAt <= now) continue;
      // The same whatever was answered of it: a phone where "Aldım" was pressed without internet must not ring again
      // because somebody else has ticked off one of them.
      const id = tagOf(memberId, at);
      reminders.push({
        memberId,
        id,
        at,
        kind: 'dose',
        title: write(ctx, owner, namesOf(group.map(({ med }) => med))),
        body: details(ctx, owner, group),
        channel: 'meds',
        link: '/today',
        tag: id,
        sound: 'soft',
        repeatEveryMin: AGAIN_EVERY_MIN,
        repeatUntil: plus(at, ON_TIME),
        expiresAt,
        actions: [
          {
            id: 'taken',
            label: ctx.t(owner, 'meds.taken'),
            kind: 'server',
            token: token(ctx, group, 'taken', expiresAt),
          },
          {
            id: 'later',
            label: ctx.t(owner, 'meds.later', { minutes: LATER_MIN }),
            kind: 'snooze',
            minutes: LATER_MIN,
          },
          {
            id: 'skip',
            label: ctx.t(owner, 'meds.skip'),
            kind: 'server',
            token: token(ctx, group, 'skipped', expiresAt),
          },
        ],
      });
    }
  }
  return reminders;
}

/** For the widget and the watch: what is due, or comes within a day. */
export async function nextDoseFor(
  ctx: Ctx,
  owner: DeviceOwner,
): Promise<DeviceConfigParts['summaryNextDose']> {
  const now = ctx.clock.now();
  // Those that wait for an answer, and what comes until tomorrow.
  const near = and(gt(doses.dueAt, plus(now, `-${ON_TIME}`)), lt(doses.dueAt, plus(now, '1d')));
  const open = (await ownDoses(ctx, owner, near)).filter(({ dose }) => dose.state === 'open');
  const [first] = open;
  if (!first) return null;
  const { id, memberId, dueAt } = first.dose;
  const group = open.filter(
    ({ dose }) => dose.memberId === memberId && dose.dueAt.getTime() === dueAt.getTime(),
  );
  return {
    doseId: id,
    title: write(ctx, owner, namesOf(group.map(({ med }) => med))),
    at: dueAt,
    takenToken: token(ctx, group, 'taken', plus(dueAt, SHOWN_FOR)),
    tag: tagOf(memberId, dueAt),
  };
}

/** "Aldım" or "Atla" without opening the app. */
export async function onButton(
  ctx: Ctx,
  { me, payload, at }: ActionCall<'meds.answer'>,
): Promise<ActionAnswer> {
  try {
    const { doses: answered, left } = await answerDoses(ctx, me, payload.doseIds, {
      state: payload.state,
      at,
    });
    return await outcomeOf(ctx, me, answered.length, left);
  } catch (error) {
    // The medicine was deleted meanwhile. That is an answer, not a failure.
    if (!(error instanceof AppError)) throw error;
    return {
      message: error.text ?? { key: 'meds.notPlanned' },
      outcome: { counted: false, reason: 'gone' },
    };
  }
}
