import { and, arrayContains, asc, desc, eq, exists, gt, inArray, isNull, or, type SQL } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { KnownSos } from '../../core/emergencies.ts';
import { AppError } from '../../core/errors.ts';
import { later, plus } from '../../core/time.ts';
import {
  checkinAsks,
  checkins,
  checkinTold,
  type CheckinKind,
  type CheckinRow,
  type CheckinToldRow,
} from '../../db/schema/index.ts';
import { blockedBy } from '../chat/blocks.ts';
import { settingsOf } from '../safety/settings.ts';
import type { Checkin } from './shapes.ts';
import { allSteps } from './steps.ts';

/** Somebody who waits for the answer. */
export interface Asker {
  memberId: string;
  /** When they asked first. */
  at: Date;
  note: string | null;
  noteAt: Date | null;
}

/** A question with everybody it concerns. */
export interface Question extends CheckinRow {
  /** In the order they asked. */
  askers: Asker[];
  /** In the order they were told. */
  told: CheckinToldRow[];
}

/** An open question lives this long. */
export const LIFE = '12h';
/** So long after its end "Yardım lazım" still raises the alarm. */
export const STILL_COUNTS = '24h';
/** The buttons work during both, and some more for a phone whose call comes late. */
export const BUTTONS_LIVE = '48h';

/** As long as somebody asks, only an answer counts, whatever made the server ask. */
export const kindOf = ({ askers, cause }: Question): CheckinKind =>
  askers.length > 0 ? 'ask' : (cause ?? 'ask');

export const askerIds = ({ askers }: Question) => askers.map((asker) => asker.memberId);
export const toldIds = ({ told }: Question) => told.map((one) => one.memberId);
/** Whoever asked or was told: everybody who waits for news. */
export const waitingIds = (question: Question) => [...new Set([...askerIds(question), ...toldIds(question)])];
/** Who may see it: also whoever follows the trip it is about, because the traveller chose them. */
export const viewerIds = (question: Question) => [
  ...new Set([question.toId, ...waitingIds(question), ...(question.followerIds ?? [])]),
];
export const maySee = (question: Question, memberId: string) => viewerIds(question).includes(memberId);

/** The notifications of one question. On every phone a newer one replaces the older with the same tag. */
export const tags = {
  ask: (id: string) => `checkin:${id}`,
  /** Nobody answers, and later how it ended. */
  news: (id: string) => `checkin:${id}:news`,
  /** Every call for help has its own, because who was reached is counted by tag. */
  help: ({ id, helps }: Pick<CheckinRow, 'id' | 'helps'>) => `checkin:${id}:help:${helps}`,
  /** What whoever waits for news was told last. After "Yardım lazım" only that alarm counts. */
  newest: (question: Pick<CheckinRow, 'id' | 'helps'>) =>
    question.helps > 0 ? tags.help(question) : tags.news(question.id),
  /** The question a tag belongs to. */
  read: (tag: string) => /^checkin:([0-9a-f-]{36})(?::|$)/.exec(tag)?.[1],
};
export const helpKey = ({ id, helps }: Pick<CheckinRow, 'id' | 'helps'>) => `${id}:${helps}`;

async function withPeople(ctx: Ctx, rows: CheckinRow[]): Promise<Question[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const asks = await ctx.db
    .select()
    .from(checkinAsks)
    .where(and(inArray(checkinAsks.checkinId, ids), isNull(checkinAsks.takenBackAt)))
    .orderBy(asc(checkinAsks.at), asc(checkinAsks.askerId));
  const told = await ctx.db
    .select()
    .from(checkinTold)
    .where(inArray(checkinTold.checkinId, ids))
    .orderBy(asc(checkinTold.at), asc(checkinTold.memberId));
  return rows.map((row) => {
    const askers = new Map<string, Asker>();
    for (const { askerId, checkinId, at, note } of asks) {
      if (checkinId !== row.id) continue;
      const asker = askers.get(askerId) ?? { memberId: askerId, at, note: null, noteAt: null };
      askers.set(askerId, note === null ? asker : { ...asker, note, noteAt: at });
    }
    return { ...row, askers: [...askers.values()], told: told.filter((one) => one.checkinId === row.id) };
  });
}

/**
 * Reads questions in order to change them. An answer and the next step wait for each other here, so that at the last
 * second only one of them happens.
 */
export const lock = async (ctx: Ctx, where: SQL | undefined): Promise<Question[]> =>
  withPeople(ctx, await ctx.db.select().from(checkins).where(where).orderBy(checkins.id).for('update'));

export const lockOne = async (ctx: Ctx, id: string): Promise<Question | null> =>
  (await lock(ctx, eq(checkins.id, id)))[0] ?? null;

export const lockOpen = async (ctx: Ctx, memberId: string): Promise<Question | null> =>
  (await lock(ctx, and(eq(checkins.toId, memberId), eq(checkins.state, 'open'))))[0] ?? null;

/** Only to look at it. */
export async function openTo(ctx: Ctx, memberId: string): Promise<Question | null> {
  const here = and(eq(checkins.toId, memberId), eq(checkins.state, 'open'));
  return (await withPeople(ctx, await ctx.db.select().from(checkins).where(here)))[0] ?? null;
}

/** For somebody who wants to do something with it. Whoever may not see it finds nothing. */
export async function lockFor(ctx: Ctx, me: Member, id: string): Promise<Question> {
  const question = await lockOne(ctx, id);
  if (!question || question.familyId !== me.familyId || !maySee(question, me.id)) {
    throw new AppError('not_found');
  }
  return question;
}

const DAYS_BACK = '7d';
const AT_MOST = 100;

/** What this member asked, was asked, or was told about, newest first. */
export async function questionsOf(ctx: Ctx, me: Member, state: 'open' | 'recent'): Promise<Checkin[]> {
  const asked = ctx.db
    .select({ id: checkinAsks.checkinId })
    .from(checkinAsks)
    .where(
      and(
        eq(checkinAsks.checkinId, checkins.id),
        eq(checkinAsks.askerId, me.id),
        isNull(checkinAsks.takenBackAt),
      ),
    );
  const told = ctx.db
    .select({ id: checkinTold.checkinId })
    .from(checkinTold)
    .where(and(eq(checkinTold.checkinId, checkins.id), eq(checkinTold.memberId, me.id)));
  const rows = await ctx.db
    .select()
    .from(checkins)
    .where(
      and(
        eq(checkins.familyId, me.familyId),
        or(
          eq(checkins.toId, me.id),
          exists(asked),
          exists(told),
          arrayContains(checkins.followerIds, [me.id]),
        ),
        state === 'open'
          ? eq(checkins.state, 'open')
          : gt(checkins.askedAt, plus(ctx.clock.now(), `-${DAYS_BACK}`)),
      ),
    )
    .orderBy(desc(checkins.askedAt), desc(checkins.id))
    .limit(AT_MOST);
  const seen = await present(ctx, me, await withPeople(ctx, rows));
  // Whoever knows of a silent SOS sees that it has taken over, although the question goes on for the others.
  return state === 'open' ? seen.filter((question) => question.state === 'open') : seen;
}

export async function questionOf(ctx: Ctx, me: Member, id: string): Promise<Checkin> {
  const rows = await ctx.db
    .select()
    .from(checkins)
    .where(and(eq(checkins.id, id), eq(checkins.familyId, me.familyId)));
  const questions = (await withPeople(ctx, rows)).filter((question) => maySee(question, me.id));
  const [found] = await present(ctx, me, questions);
  if (!found) throw new AppError('not_found');
  return found;
}

/** The questions somebody asked with one request. */
export async function questionsByRequest(ctx: Ctx, me: Member, requestId: string): Promise<Question[]> {
  const rows = await ctx.db
    .select({ checkin: checkins })
    .from(checkinAsks)
    .innerJoin(checkins, eq(checkins.id, checkinAsks.checkinId))
    .where(and(eq(checkinAsks.askerId, me.id), eq(checkinAsks.requestId, requestId)));
  return withPeople(
    ctx,
    rows.map((row) => row.checkin),
  );
}

/** A connection that was lost a moment ago, in a lift or on the way from Wi-Fi to mobile data, says nothing yet. */
const JUST_HEARD = '2m';

/**
 * Whether a question gets through to this person now, as far as the viewer may know. Without a viewer: what may be
 * said in a message, because during a silent SOS only those who are left out of it get one. To them it looks like any
 * lost connection from the first moment on, or from the last thing on that the person did and they could see, so for
 * these two minutes nothing is said yet.
 */
export async function isReachable(ctx: Ctx, person: Member, viewer?: Member): Promise<boolean> {
  const since = plus(ctx.clock.now(), `-${JUST_HEARD}`);
  const silence = (await ctx.emergencies.silences(person.userId)).find(({ until }) => until === null);
  const isSelf = viewer?.userId === person.userId && !(await ctx.emergencies.isAway(person.userId));
  // Without anybody who was left out the person themselves is among those who know: then it is a day like any other.
  const isLeftOut = silence && !isSelf && !silence.knowers.has((viewer ?? person).id);
  if (isLeftOut && !(await ctx.emergencies.isReplaced(person.userId))) {
    const lastWord = new Date(silence.from.getTime() - 1);
    return lastWord > since || (silence.actedAt !== null && silence.actedAt > since);
  }
  const { now, lastSeenAt } = await ctx.link.reachable(person.userId);
  return now || (lastSeenAt !== null && lastSeenAt > since);
}

/**
 * "Nasılsın?" must not become a siren by the back door: asked louder it rings like an alarm only when the server asks
 * by itself, or somebody who may sound a siren on this phone.
 */
export async function mayRing(ctx: Ctx, question: Question, person: Member): Promise<boolean> {
  if (question.cause) return true;
  const { siren } = await settingsOf(ctx, person.id);
  if (siren.allow === 'nobody') return false;
  const circle =
    siren.allow === 'close'
      ? await ctx.access.closeContacts(person)
      : await ctx.access.family(person.familyId);
  const ids = askerIds(question);
  return circle.some((member) => ids.includes(member.id) && ctx.access.can(member, 'siren.send', person));
}

/** Questions as this member may see them. Of a silent SOS only those get to know who were meant to. */
export async function present(ctx: Ctx, me: Member, questions: Question[]): Promise<Checkin[]> {
  const family = await ctx.access.family(me.familyId);
  const isHere = ({ memberId }: { memberId: string }) => family.some((member) => member.id === memberId);
  const people = family.filter((member) => questions.some((question) => question.toId === member.id));
  const known = await ctx.emergencies.known(me, people);

  const result: Checkin[] = [];
  for (const person of people) {
    const { escalation } = await settingsOf(ctx, person.id);
    const reachable = await isReachable(ctx, person, me);
    const close = (await ctx.access.alarmContacts(person)).map((contact) => contact.id);
    for (const question of questions.filter((one) => one.toId === person.id)) {
      const { id, toId, askedAt, louderAt, closeAt, familyAt, followerIds, told } = question;
      const { state, endedBy, endedAt, nextStepAt, answerNote } = asKnown(question, known.get(toId), me);
      const taken = [askedAt, louderAt, closeAt, familyAt].filter((at) => at !== null);
      // Who follows a trip is a matter of the traveller and the followers.
      const mayKnowTrip = me.id === toId || followerIds?.includes(me.id);
      const words = await lastWords(ctx, question, me.id);
      result.push({
        id,
        kind: kindOf(question),
        fromIds: askerIds(question),
        toId,
        note: words?.note ?? null,
        noteFromId: words?.memberId ?? null,
        askedAt,
        quietSince: question.quietSince,
        shownAt: question.shownAt,
        reachable,
        step: question.step,
        loud: louderAt ? question.loud : await mayRing(ctx, question, person),
        steps: allSteps(taken, nextStepAt, escalation),
        nextStepAt,
        firstIds: followerIds ? (mayKnowTrip ? followerIds : []) : close,
        told: told.filter(isHere).map(({ memberId, at, reachedAt }) => ({ memberId, at, reachedAt })),
        state,
        endedBy,
        endedAt,
        answeredAt: endedBy === 'answer' ? endedAt : null,
        answerNote,
        closedBy: question.closedBy,
      });
    }
  }
  return result.sort((a, b) => Number(b.askedAt) - Number(a.askedAt));
}

/**
 * The SOS is the louder one and has taken over. Until it is over nobody who knows of it reads an all-clear here:
 * somebody else may be holding the phone.
 */
function asKnown(question: Question, sos: KnownSos | undefined, me: Member) {
  const { askedAt, endedAt } = question;
  if (!sos || question.toId === me.id || (endedAt && endedAt < sos.startedAt)) return question;
  return {
    state: 'help',
    endedBy: 'sos',
    endedAt: later(sos.startedAt, askedAt),
    nextStepAt: null,
    answerNote: null,
  } as const;
}

/** The latest words of somebody who asks. Never of somebody the reader has blocked. */
export async function lastWords(ctx: Ctx, { askers }: Question, readerId: string): Promise<Asker | null> {
  const wrote = askers.filter((asker) => asker.note !== null);
  const blocked = await blockedBy(
    ctx,
    readerId,
    wrote.map((asker) => asker.memberId),
  );
  const [last] = wrote
    .filter((asker) => !blocked.has(asker.memberId))
    .sort((a, b) => Number(b.noteAt) - Number(a.noteAt));
  return last ?? null;
}

/** The open screens of these people fetch it again. */
export function changed(ctx: Ctx, question: Question, memberIds = viewerIds(question)): void {
  ctx.ws.toMembers([...new Set(memberIds)], {
    type: 'checkin.changed',
    familyId: question.familyId,
    data: { id: question.id, memberId: question.toId },
  });
}
