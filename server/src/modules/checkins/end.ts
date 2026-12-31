import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { later } from '../../core/time.ts';
import { checkins, type CheckinEnd, type CheckinRow } from '../../db/schema/index.ts';
import { changed, helpKey, tags, type Question } from './questions.ts';

interface End {
  state: Exclude<CheckinRow['state'], 'open'>;
  /** Null when it only expired. */
  endedBy: CheckinEnd | null;
  /** The press on a button may be older than its arrival. */
  at?: Date;
  note?: string | null;
  closedBy?: string;
}

/** Ends a question, or ends it differently: "İyiyim" also counts after "Yardım lazım". Whom to tell is for the caller. */
export async function finish(ctx: Ctx, question: Question, end: End): Promise<Question> {
  const { id, toId, familyId } = question;
  const now = ctx.clock.now();
  const values = {
    state: end.state,
    endedBy: end.endedBy,
    endedAt: later(end.at ?? now, question.askedAt),
    answerNote: end.note ?? null,
    closedBy: end.closedBy ?? null,
    nextStepAt: null,
    // "Yardım lazım" is an alarm of its own every time.
    helps: question.helps + (end.state === 'help' && end.endedBy === 'answer' ? 1 : 0),
  };
  await ctx.db.update(checkins).set(values).where(eq(checkins.id, id));
  await ctx.jobs.cancel(`checkin:${id}`);
  await ctx.alarms.stop('checkin.unanswered', id);
  await ctx.alarms.stop('checkin.last', id);
  if (question.helps > 0) await ctx.alarms.stop('checkin.help', helpKey(question));

  const ended = { ...question, ...values };
  if (question.state === 'open') {
    await ctx.link.withdraw([toId], tags.ask(id));
    const person = (await ctx.access.everybody(familyId)).find((member) => member.id === toId);
    if (person) await ctx.deviceConfig.touch([person.userId]);
    await ctx.bus.emit('checkin.over', { checkinId: id, familyId, memberId: toId });
  }
  changed(ctx, ended);
  return ended;
}
