import { and, arrayOverlaps, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner, Reminder as PhoneReminder } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import { addDays, earlier, localDay, momentOf, plus, startOfDay } from '../../core/time.ts';
import { members, moodReminders, moods, type MoodRow } from '../../db/schema/index.ts';
import { Mood, type NewMood, type Period, type Reminder } from './shapes.ts';

const LOW = 2;
/** So long a slip of the finger can be put right before anybody hears of it. There is time for a note, too. */
const PAUSE = '2m';
/** A face that was chosen without internet still counts when it arrives days later. */
const DAYS_BACK = 6;
/** A phone's clock may be a little slow. Only what waited longer than this counts as old. */
const SLOW_CLOCK = '10m';
const REMINDER_DAYS = 7;
const DEFAULT_REMINDER: Reminder = { enabled: false, at: '20:00' };

/** Names the job, the notification and the entry in the feed. `mood:<member>` stands for all days. */
const keyOf = (memberId: string, day: string) => `mood:${memberId}:${day}`;

/** The mood of this day as the person knows it, on the device that asks. */
async function ownMood(ctx: Ctx, me: Member, day: string): Promise<MoodRow | undefined> {
  const isMine = arrayOverlaps(moods.visibleTo, await ctx.emergencies.eyes(me));
  const [mood] = await ctx.db
    .select()
    .from(moods)
    .where(and(eq(moods.memberId, me.id), eq(moods.day, day), isMine));
  return mood;
}

export async function setMood(ctx: Ctx, me: Member, wish: NewMood): Promise<Mood> {
  await ctx.consents.require(me.userId, 'health');
  const { day, level } = wish;
  const now = ctx.clock.now();
  const today = localDay(now, me.timezone);
  if (day > localDay(plus(now, '1h'), me.timezone) || day < addDays(today, -DAYS_BACK)) {
    throw new AppError('invalid_request', { text: { key: 'mood.dayNotOpen' } });
  }
  const chosenAt = wish.at && wish.at < plus(now, `-${SLOW_CLOCK}`) ? wish.at : now;

  // Everything in here happens together or not at all; phones and screens hear about it afterwards.
  return ctx.db.transaction(async (tx) => {
    await oneByOne(ctx, me);
    const old = await ownMood(ctx, me, day);
    // Another device was faster: what waited on this one is older.
    if (old && old.at > chosenAt) return old;
    // Everybody may say how they are, but the family reads the sentence.
    if (wish.note && wish.note !== old?.note) ctx.access.requireNotSuspended(me);

    const readers = await readersOf(ctx, me, chosenAt);
    const { wasLow } = await takeFrom(ctx, me, day, readers);
    const [mood] = await tx
      .insert(moods)
      .values({ memberId: me.id, day, level, note: wish.note || null, at: chosenAt, visibleTo: readers })
      .returning();
    if (!mood) throw new Error('No mood was stored');

    await ctx.feed.add({
      type: 'mood.set',
      familyId: me.familyId,
      actorId: me.id,
      subjectId: me.id,
      data: { day, level, note: mood.note },
      at: chosenAt,
      visibleTo: 'family',
      once: keyOf(me.id, day),
      update: true,
    });
    await ctx.bus.emit('mood.set', { familyId: me.familyId, memberId: me.id, day, level });
    if (level <= LOW && day >= today) {
      const payload = { familyId: me.familyId, memberId: me.id, day };
      await ctx.jobs.ensure({ key: keyOf(me.id, day), kind: 'mood.low', runAt: plus(now, PAUSE), payload });
    } else if (wasLow) await tellNobody(ctx, me, day, readers);
    await changed(ctx, me, day, readers);
    return mood;
  });
}

/** Tapped by mistake, or thought better of it. */
export async function removeMood(ctx: Ctx, me: Member, day: string): Promise<void> {
  await ctx.db.transaction(async () => {
    await oneByOne(ctx, me);
    const { lost, wasLow } = await takeFrom(ctx, me, day, await readersOf(ctx, me));
    if (lost.length === 0) return;
    await ctx.feed.remove(me.familyId, keyOf(me.id, day));
    if (wasLow) await tellNobody(ctx, me, day, lost);
    await changed(ctx, me, day, lost);
  });
}

/** Two devices of one person may write at the same moment. */
const oneByOne = (ctx: Ctx, me: Member) =>
  ctx.db.select({ id: members.id }).from(members).where(eq(members.id, me.id)).for('no key update');

/**
 * Everybody who was in the family when the face was chosen, but nobody who is left out of a silent SOS, and no other
 * device of the person than the one that called: for them this phone has lost its connection.
 */
async function readersOf(ctx: Ctx, me: Member, chosenAt?: Date): Promise<string[]> {
  const family = await ctx.access.family(me.familyId);
  const there = family.filter((one) => !chosenAt || one.id === me.id || one.joinedAt <= chosenAt);
  return ctx.emergencies.readers(
    me.id,
    there.map((member) => member.id),
    chosenAt,
  );
}

/** Whoever hears of a change no longer has what was before. The others keep it and notice nothing. */
async function takeFrom(ctx: Ctx, me: Member, day: string, readers: string[]) {
  const ofThisDay = and(eq(moods.memberId, me.id), eq(moods.day, day));
  const lost: string[] = [];
  let wasLow = false;
  for (const { id, level, visibleTo } of await ctx.db.select().from(moods).where(ofThisDay)) {
    const { left, lost: gone } = await ctx.emergencies.replace(me.id, visibleTo, readers);
    if (gone.length === 0) continue;
    await (left.length === 0
      ? ctx.db.delete(moods).where(eq(moods.id, id))
      : ctx.db.update(moods).set({ visibleTo: left }).where(eq(moods.id, id)));
    lost.push(...gone);
    wasLow ||= level <= LOW;
  }
  return { lost, wasLow };
}

async function changed(ctx: Ctx, me: Member, day: string, readers: string[]): Promise<void> {
  const data = { id: day, memberId: me.id };
  ctx.ws.toMembers(readers, { type: 'mood.changed', familyId: me.familyId, data });
  // The question on the phone has an answer now. Only then: every touch makes the phone fetch everything again.
  if ((await reminderOf(ctx, me.id)).enabled) await ctx.deviceConfig.touch([me.userId]);
}

/** The day has turned out better: the message is not sent, or disappears again. */
async function tellNobody(ctx: Ctx, me: Member, day: string, readers: string[]): Promise<void> {
  await ctx.jobs.cancel(keyOf(me.id, day));
  await ctx.link.withdraw(readers, keyOf(me.id, day));
}

/** Kindly, and once a day at most: `once` remembers it even if the mood goes up and down again. */
async function tellCloseContacts(ctx: Ctx, me: Member, mood: MoodRow): Promise<void> {
  const contacts = await ctx.access.closeContacts(me);
  const to = contacts.map((contact) => contact.id).filter((id) => mood.visibleTo.includes(id));
  const key = keyOf(me.id, mood.day);
  await ctx.notify({
    type: 'mood.low',
    familyId: me.familyId,
    to,
    about: me.id,
    channel: 'mood',
    title: { key: 'mood.lowTitle', params: { name: me.displayName } },
    // Their own words say more than any of ours.
    body: mood.note ?? { key: 'mood.lowBody' },
    tag: key,
    link: `/member/${me.id}`,
    sound: 'soft',
    buttons: me.phone === null ? [] : [{ id: 'call', label: { key: 'mood.lowCall' }, call: me.phone }],
    data: { memberId: me.id, day: mood.day },
    pref: 'moods',
    once: key,
  });
}

/** Of everybody who is in the family. Who may know a mood was decided when it was chosen. */
export async function moodsOf(ctx: Ctx, me: Member, { from, to }: Period): Promise<Mood[]> {
  const family = await ctx.access.family(me.familyId);
  const ids = family.map((member) => member.id);
  return ctx.db
    .select()
    .from(moods)
    .where(
      and(
        inArray(moods.memberId, ids),
        gte(moods.day, from),
        lte(moods.day, to),
        arrayOverlaps(moods.visibleTo, await ctx.emergencies.eyes(me)),
      ),
    )
    .orderBy(asc(moods.day), asc(moods.at));
}

export async function reminderOf(ctx: Ctx, memberId: string): Promise<Reminder> {
  const [row] = await ctx.db.select().from(moodReminders).where(eq(moodReminders.memberId, memberId));
  return row ?? DEFAULT_REMINDER;
}

export async function setReminder(ctx: Ctx, me: Member, reminder: Reminder): Promise<Reminder> {
  // Nobody is asked for an answer that we may not keep.
  if (reminder.enabled) await ctx.consents.require(me.userId, 'health');
  await ctx.db.transaction(async (tx) => {
    await tx
      .insert(moodReminders)
      .values({ memberId: me.id, ...reminder })
      .onConflictDoUpdate({ target: moodReminders.memberId, set: reminder });
    await ctx.deviceConfig.touch([me.userId]);
  });
  return reminder;
}

/**
 * The phone asks by itself, also without internet, on every day that has no face yet. A reminder stays in the list
 * until it is answered or expired; one that disappears is taken back on the phone.
 */
async function phoneReminders(ctx: Ctx, owner: DeviceOwner): Promise<PhoneReminder[]> {
  const now = ctx.clock.now();
  const today = localDay(now, owner.timezone);
  const reminders: PhoneReminder[] = [];
  for (const me of owner.members) {
    const memberId = me.id;
    const { enabled, at } = await reminderOf(ctx, memberId);
    if (!enabled) continue;
    const answered = await ownMood(ctx, me, today);
    for (let i = answered ? 1 : 0; i < REMINDER_DAYS; i += 1) {
      const day = addDays(today, i);
      const moment = momentOf(day, at, owner.timezone);
      // After midnight the answer would belong to the next day.
      const expiresAt = earlier(plus(moment, '3h'), startOfDay(addDays(day, 1), owner.timezone));
      if (expiresAt <= now) continue;
      const id = keyOf(memberId, day);
      reminders.push({
        memberId,
        id,
        at: moment,
        kind: 'mood',
        title: ctx.t(owner, 'mood.questionTitle'),
        body: ctx.t(owner, 'mood.questionBody'),
        channel: 'mood',
        link: '/mood',
        tag: id,
        sound: 'soft',
        repeatEveryMin: null,
        repeatUntil: null,
        expiresAt,
        actions: [],
      });
    }
  }
  return reminders;
}

/**
 * Everything about how this person felt, wherever it stands: they have left, or do not want us to keep it. Says whether
 * there was anything.
 */
const forget = (ctx: Ctx, familyId: string, memberId: string): Promise<boolean> =>
  ctx.db.transaction(async (tx) => {
    const gone = await tx.delete(moods).where(eq(moods.memberId, memberId)).returning();
    await tx.delete(moodReminders).where(eq(moodReminders.memberId, memberId));
    await ctx.feed.remove(familyId, `mood:${memberId}`, { evenFrozen: true });
    await ctx.jobs.cancel(`mood:${memberId}`);
    const recently = plus(ctx.clock.now(), '-2d');
    for (const { day, level, at, visibleTo } of gone) {
      if (level <= LOW && at > recently) await ctx.link.withdraw(visibleTo, keyOf(memberId, day));
    }
    return gone.length > 0;
  });

export function register(ctx: Ctx): void {
  ctx.jobs.handle('mood.low', async ({ familyId, memberId, day }) => {
    const me = (await ctx.access.family(familyId)).find((member) => member.id === memberId);
    const mood = me && (await ownMood(ctx, me, day));
    if (me && mood && mood.level <= LOW) await tellCloseContacts(ctx, me, mood);
  });

  // How somebody felt is nothing for a family they are no longer in.
  ctx.bus.on('member.left', async ({ familyId, memberId }) => {
    await forget(ctx, familyId, memberId);
  });

  ctx.consents.onChange('health', async (userId, given) => {
    if (given) return;
    for (const me of await ctx.access.memberships(userId)) {
      if (!(await forget(ctx, me.familyId, me.id))) continue;
      await changed(ctx, me, localDay(ctx.clock.now(), me.timezone), await readersOf(ctx, me));
    }
    await ctx.deviceConfig.touch([userId]);
  });

  ctx.deviceConfig.contribute('reminders', (owner) => phoneReminders(ctx, owner));

  ctx.today.contribute('myMood', Mood.nullable(), async (me, day) => (await ownMood(ctx, me, day)) ?? null);

  ctx.privacy.onExport('moods', async (userId) => {
    const mine = await ctx.access.memberships(userId);
    const eyes = await Promise.all(mine.map((me) => ctx.emergencies.eyes(me)));
    const ids = mine.map((me) => me.id);
    if (ids.length === 0) return [];
    return ctx.db
      .select({ day: moods.day, level: moods.level, note: moods.note })
      .from(moods)
      .where(and(inArray(moods.memberId, ids), arrayOverlaps(moods.visibleTo, eyes.flat())))
      .orderBy(asc(moods.day));
  });
  ctx.privacy.onExport('moodReminders', (userId) =>
    ctx.db
      .select({ enabled: moodReminders.enabled, at: moodReminders.at })
      .from(moodReminders)
      .innerJoin(members, eq(members.id, moodReminders.memberId))
      .where(eq(members.userId, userId)),
  );
}
