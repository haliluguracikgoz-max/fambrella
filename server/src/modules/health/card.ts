import { and, asc, eq } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceConfigParts, DeviceOwner } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import { localDay } from '../../core/time.ts';
import {
  emergencyContacts,
  healthCards,
  healthDrafts,
  users,
  type HealthCardRow,
  type HealthFacts,
} from '../../db/schema/index.ts';
import { medicinesOf } from '../meds/meds.ts';
import { askConsent, hasAgreed } from './consent.ts';
import { eachOnce, type HealthCard, type NewHealthCard } from './shapes.ts';
import { authorsFor } from './waiting.ts';

/**
 * Two things on one page: what is true about a person's health, which needs their consent, and two switches, which are
 * theirs alone. Without any health data the card on the lock screen still says who it is and whom to call.
 */

export const NOTHING: HealthFacts = {
  bloodType: null,
  allergies: [],
  conditions: [],
  notes: null,
  birthDate: null,
};
const SWITCHES = { includeMeds: true, showOnLockScreen: false };

const factsOf = ({ bloodType, allergies, conditions, notes, birthDate }: HealthFacts): HealthFacts => ({
  bloodType,
  allergies,
  conditions,
  notes: notes || null,
  birthDate,
});
const isEmpty = ({ bloodType, allergies, conditions, notes, birthDate }: HealthFacts) =>
  !bloodType && allergies.length === 0 && conditions.length === 0 && !notes && !birthDate;

const rowOf = async (ctx: Ctx, memberId: string): Promise<HealthCardRow | undefined> =>
  (await ctx.db.select().from(healthCards).where(eq(healthCards.memberId, memberId)))[0];

async function draftOf(ctx: Ctx, person: Member, author: Member): Promise<HealthFacts | null> {
  const mine = and(eq(healthDrafts.memberId, person.id), eq(healthDrafts.authorId, author.id));
  const [draft] = await ctx.db.select().from(healthDrafts).where(mine);
  return draft?.facts ?? null;
}

/** The person, admins and caregivers. */
async function subject(ctx: Ctx, me: Member, memberId: string): Promise<Member> {
  const person = await ctx.access.member(me, memberId);
  if (me.role !== 'caregiver') ctx.access.require(me, 'health.edit', person);
  return person;
}

export async function readCard(ctx: Ctx, me: Member, memberId: string): Promise<HealthCard> {
  const person = await subject(ctx, me, memberId);
  const row = await rowOf(ctx, person.id);
  const switches = row ?? SWITCHES;
  const { includeMeds, showOnLockScreen } = switches;
  const agreed = await hasAgreed(ctx, person.userId);
  const isMine = me.id === person.id;
  const draft = agreed || isMine ? null : await draftOf(ctx, person, me);
  return {
    ...factsOf(draft ?? row ?? NOTHING),
    includeMeds,
    showOnLockScreen,
    waiting: draft !== null,
    asked: isMine && !agreed ? await whoAsks(ctx, person) : null,
    medicines: agreed ? await medicinesToday(ctx, person) : [],
    contacts: maySeeContacts(ctx, me, person) ? await contactsOf(ctx, person) : null,
  };
}

async function whoAsks(ctx: Ctx, person: Member): Promise<HealthCard['asked']> {
  const {
    ofMeds: [byMedicine],
    ofCard: [byCard],
  } = await authorsFor(ctx, person);
  if (byMedicine) return { by: byMedicine, what: 'medicine' };
  return byCard ? { by: byCard, what: 'card' } : null;
}

const medicinesToday = (ctx: Ctx, person: Member) =>
  medicinesOf(ctx, person.id, localDay(ctx.clock.now(), person.timezone));

/** Others have a word in the safety of children and elders, and in nobody else's. */
const maySeeContacts = (ctx: Ctx, me: Member, person: Member) =>
  me.id === person.id ||
  ((person.role === 'child' || person.role === 'elder') && ctx.access.can(me, 'meds.edit', person));

/** Nobody here is younger than 13, and we keep nothing about children who are (docs/PLAY.md 6.16). */
function isAllowedAge(ctx: Ctx, person: Member, born: string): boolean {
  const today = localDay(ctx.clock.now(), person.timezone);
  const year = Number(today.slice(0, 4));
  return born <= `${year - 13}${today.slice(4)}` && born > `${year - 130}${today.slice(4)}`;
}

export async function writeCard(
  ctx: Ctx,
  me: Member,
  memberId: string,
  card: NewHealthCard,
): Promise<HealthCard> {
  const person = await subject(ctx, me, memberId);
  ctx.access.require(me, 'health.edit', person);
  const isMine = me.id === person.id;
  const facts = factsOf(card);
  if (facts.birthDate && !isAllowedAge(ctx, person, facts.birthDate)) throw new AppError('invalid_request');
  if (isMine && !isEmpty(facts)) await ctx.consents.require(person.userId, 'health');
  const agreed = await hasAgreed(ctx, person.userId);

  await ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    if (!agreed && !isMine) {
      await tx
        .insert(healthDrafts)
        .values({ memberId: person.id, authorId: me.id, facts, updatedAt: now })
        .onConflictDoUpdate({
          target: [healthDrafts.memberId, healthDrafts.authorId],
          set: { facts, updatedAt: now },
        });
      return askConsent(ctx, person, me);
    }
    const { includeMeds, showOnLockScreen } = card;
    const values = {
      ...facts,
      // Nobody else decides what a stranger may read on this phone.
      ...(isMine && { includeMeds, showOnLockScreen }),
      updatedAt: now,
      updatedBy: me.id,
    };
    await tx
      .insert(healthCards)
      .values({ memberId: person.id, ...values })
      .onConflictDoUpdate({ target: healthCards.memberId, set: values });
    await ctx.deviceConfig.touch([person.userId]);
    if (!isMine) {
      await ctx.notify({
        type: 'health.changed',
        familyId: person.familyId,
        to: [person.id],
        about: me.id,
        channel: 'family',
        title: { key: 'health.changedTitle', params: { name: me.displayName } },
        body: { key: 'health.changedBody' },
        tag: `health:${person.id}`,
        link: '/health',
        data: { memberId: person.id },
      });
    }
    await tellScreens(ctx, person, me);
  });
  return readCard(ctx, me, memberId);
}

/**
 * Every open page with this card fetches it again. What the person changes during a silent SOS gives them away, what
 * `by` somebody else does not, and there a page that stays as it was would.
 */
export async function tellScreens(ctx: Ctx, person: Member, by = person): Promise<void> {
  const readers = (await ctx.access.family(person.familyId)).filter(
    (one) => one.role === 'caregiver' || ctx.access.can(one, 'health.edit', person),
  );
  const all = [person.id, ...readers.map((one) => one.id)];
  const ids = by.id === person.id ? await ctx.emergencies.mayHear(person.id, all) : all;
  const data = { id: person.id, memberId: person.id };
  ctx.ws.toMembers(ids, { type: 'health.changed', familyId: person.familyId, data });
}

/** The person said yes: what others entered becomes their card. Nothing gets lost when two had the same idea. */
export async function acceptDrafts(ctx: Ctx, person: Member): Promise<void> {
  const drafts = await ctx.db
    .select()
    .from(healthDrafts)
    .where(eq(healthDrafts.memberId, person.id))
    .orderBy(asc(healthDrafts.updatedAt));
  const last = drafts.at(-1);
  if (!last) return;
  const all = [factsOf((await rowOf(ctx, person.id)) ?? NOTHING), ...drafts.map((draft) => draft.facts)];
  const together = (key: 'allergies' | 'conditions') => eachOnce(all.flatMap((facts) => facts[key]));
  const latest = <K extends keyof HealthFacts>(key: K) =>
    all.map((facts) => facts[key]).findLast((value) => value !== null) ?? null;
  const notes = [...new Set(all.flatMap(({ notes }) => notes ?? []))];
  const values = {
    bloodType: latest('bloodType'),
    birthDate: latest('birthDate'),
    allergies: together('allergies'),
    conditions: together('conditions'),
    notes: notes.length > 0 ? notes.join('\n') : null,
    updatedAt: ctx.clock.now(),
    updatedBy: last.authorId,
  };
  await ctx.db
    .insert(healthCards)
    .values({ memberId: person.id, ...values })
    .onConflictDoUpdate({ target: healthCards.memberId, set: values });
  await ctx.db.delete(healthDrafts).where(eq(healthDrafts.memberId, person.id));
}

/** What somebody reads who finds the locked phone. Null when the person does not want that. */
export async function lockScreenCard(ctx: Ctx, owner: DeviceOwner): Promise<DeviceConfigParts['healthCard']> {
  let latest: { member: Member; card: HealthCardRow } | null = null;
  for (const member of owner.members) {
    const card = await rowOf(ctx, member.id);
    if (card?.showOnLockScreen && (!latest || card.updatedAt > latest.card.updatedAt))
      latest = { member, card };
  }
  if (!latest) return null;
  const { member, card } = latest;
  const [user] = await ctx.db
    .select({ name: users.displayName })
    .from(users)
    .where(eq(users.id, owner.userId));
  const agreed = await hasAgreed(ctx, owner.userId);
  const contacts = await contactsOf(ctx, member);
  return {
    name: user?.name ?? member.displayName,
    ...(agreed ? factsOf(card) : NOTHING),
    medicines: agreed && card.includeMeds ? await medicinesToday(ctx, member) : [],
    contacts: contacts.map(({ name, phone, relation }) => ({ name, phone, relation })),
  };
}

/** Buttons on the locked phone. */
const PLACES = 3;

/**
 * Whom to call: the people chosen for it, and in the free places whoever the family would tell first. So nobody
 * disappears from the card because somebody was added to it.
 */
async function contactsOf(ctx: Ctx, member: Member) {
  const chosen = await ctx.db
    .select({
      id: emergencyContacts.id,
      name: emergencyContacts.name,
      phone: emergencyContacts.phone,
      relation: emergencyContacts.relation,
    })
    .from(emergencyContacts)
    .where(eq(emergencyContacts.memberId, member.id))
    .orderBy(asc(emergencyContacts.position));
  const others = (await ctx.access.closeContacts(member)).flatMap(({ displayName, phone }) =>
    phone && !chosen.some((one) => one.phone === phone)
      ? [{ id: null, name: displayName, phone, relation: null }]
      : [],
  );
  return [...chosen, ...others.slice(0, Math.max(0, PLACES - chosen.length))];
}
