import { and, asc, eq, gte } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { samePhone } from '../../core/silentChoices.ts';
import { later } from '../../core/time.ts';
import { sosResponses, sosTrack, type SosFamilyRow, type SosRow } from '../../db/schema/index.ts';
import { beganAt, openIn, pointOf, type Emergency } from './rows.ts';
import type { Sos } from './shapes.ts';

/** What a member may see of it. Null: for them there is none. */
export async function seenBy(
  ctx: Ctx,
  me: Member,
  { sos, families }: Emergency,
  { withTrack = false } = {},
): Promise<Sos | null> {
  const here = families.find((family) => family.familyId === me.familyId);
  const since = here && (await ctx.emergencies.since(me, sos.id));
  if (!since) return null;
  const isOwn = here.memberId === me.id;
  const view = await describe(ctx, sos, here, isOwn ? beganAt(sos) : since);
  return withTrack ? { ...view, track: await trackSince(ctx, sos.id, view.startedAt) } : view;
}

/** For the phone in danger: one for every family. */
export const ownView = (ctx: Ctx, { sos, families }: Emergency): Promise<Sos[]> =>
  Promise.all(families.map((here) => describe(ctx, sos, here, beganAt(sos))));

/** In which families to look for somebody: also in one they have left, as long as an SOS from there is still theirs. */
const everywhere = async (ctx: Ctx, userId: string): Promise<Member[]> => [
  ...(await ctx.access.memberships(userId)),
  ...(await ctx.emergencies.stillIn(userId)),
];

/**
 * The same for a person, in whichever of their families. One's own silent SOS never: somebody else may be looking at
 * this screen.
 */
export async function seenByPerson(
  ctx: Ctx,
  userId: string,
  emergency: Emergency,
  options?: { withTrack: boolean },
): Promise<Sos | null> {
  if (emergency.sos.userId === userId && emergency.sos.kind === 'silent') return null;
  const views: Sos[] = [];
  for (const me of await everywhere(ctx, userId)) {
    const view = await seenBy(ctx, me, emergency, options);
    if (view) views.push(view);
  }
  // An admin may have ended it in one family, while it goes on in the other.
  return views.find(({ endedAt }) => endedAt === null) ?? views[0] ?? null;
}

/** What is running now, as far as this person knows of it, the newest first. */
export async function running(ctx: Ctx, userId: string): Promise<Sos[]> {
  const families = (await everywhere(ctx, userId)).map(({ familyId }) => familyId);
  const views: Sos[] = [];
  for (const emergency of await openIn(ctx, families)) {
    const view = await seenByPerson(ctx, userId, emergency);
    if (view?.endedAt === null) views.push(view);
  }
  return views.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

/** Seen by somebody for whom it began at `since`: what happened before is not told, and nothing hints at it. */
async function describe(ctx: Ctx, sos: SosRow, here: SosFamilyRow, since: Date): Promise<Sos> {
  const everybody = await ctx.access.everybody(here.familyId);
  const person = everybody.find((member) => member.id === here.memberId);
  if (!person) throw new Error('Somebody in danger is missing in their family');
  const knewWhileSilent = !sos.loudAt || since < sos.loudAt;
  const numbers = knewWhileSilent
    ? sos.smsSentTo
    : sos.smsSentTo.filter((number) => !sos.smsWhileSilent.some((known) => samePhone(known, number)));
  const rows = await ctx.db.select().from(sosResponses).where(eq(sosResponses.sosId, sos.id));
  const isNew = (at: Date | null) => at !== null && at >= sos.alertedAt;
  const responses = everybody.flatMap(({ id, displayName, phone }) => {
    const row = rows.find(({ memberId }) => memberId === id);
    if (!row) return [];
    const { reachedAt, seenAt, comingAt } = row;
    return {
      memberId: id,
      name: displayName,
      reached: isNew(reachedAt) || seenAt !== null || comingAt !== null,
      sms: phone !== null && numbers.some((number) => samePhone(number, phone)),
      seenAt: seenAt && later(seenAt, since),
      comingAt: comingAt && later(comingAt, since),
    };
  });
  return {
    id: sos.id,
    familyId: here.familyId,
    memberId: person.id,
    person: {
      name: person.displayName,
      colorIndex: person.colorIndex,
      photoUrl: ctx.media.photoUrl(person.photoId),
      phone: sos.kind === 'silent' ? null : person.phone,
    },
    kind: sos.kind,
    startedAt: since,
    endedAt: here.endedAt,
    endedBy: here.endedBy,
    reason: here.reason,
    point: pointOf(sos),
    place: here.place,
    note: sos.note ?? (knewWhileSilent ? sos.noteWhileSilent : null),
    responses,
    track: [],
  };
}

async function trackSince(ctx: Ctx, sosId: string, since: Date): Promise<Sos['track']> {
  const rows = await ctx.db
    .select()
    .from(sosTrack)
    .where(and(eq(sosTrack.sosId, sosId), gte(sosTrack.at, since)))
    .orderBy(asc(sosTrack.at));
  return rows.map(({ at, lat, lng, accuracy }) => [Math.floor(at.getTime() / 1000), lat, lng, accuracy]);
}
