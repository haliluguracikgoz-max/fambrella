import { and, asc, eq, gte, inArray, lte, or } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner, Reminder as PhoneReminder } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import { addDays, earlier, localDay, momentOf, plus, startOfDay } from '../../core/time.ts';
import { members, moodReminders, moods } from '../../db/schema/index.ts';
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
const oneOf = (memberId: string, day: string) => and(eq(moods.memberId, memberId), eq(moods.day, day));

export async function setMood(ctx: Ctx, me: Member, wish: NewMood): Promise<Mood> {
  const { day, level } = wish;
  const now = ctx.clock.now();
  const today = localDay(now, me.timezone);
  if (day > localDay(plus(now, '1h'), me.timezone) || day < addDays(today, -DAYS_BACK)) {
    throw new AppError('invalid_request', { text: { key: 'mood.dayNotOpen' } });
  }
  const chosenAt = wish.at && wish.at < plus(now, `-${SLOW_CLOCK}`) ? wish.at : now;

  // Everything in here happens together or not at all; phones and screens hear about it afterwards.
  return ctx.db.transaction(async (tx) => {
    const [old] = await tx.select().from(moods).where(oneOf(me.id, day)).for('update');
    // Another device was faster: what waited on this one is older.
    if (old && old.at > chosenAt) return old;

    const values = { level, note: wish.note || null, at: chosenAt };
    const [mood] = await tx
      .insert(moods)
      .values({ memberId: me.id, day, ...values })
      .onConflictDoUpdate({ target: [moods.memberId, moods.day], set: values })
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
    } else if (old && old.level <= LOW) await takeBack(ctx, me, day);
    await changed(ctx, me, day);
    return mood;
  });
}

/** Tapped by mistake, or thought better of it. */
export async function removeMood(ctx: Ctx, me: Member, day: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const [gone] = await tx.delete(moods).where(oneOf(me.id, day)).returning();
    if (!gone) return;
    await ctx.feed.remove(me.familyId, keyOf(me.id, day));
    if (gone.level <= LOW) await takeBack(ctx, me, day);
    await changed(ctx, me, day);
  });
}

async function changed(ctx: Ctx, me: Member, day: string): Promise<void> {
  const family = await ctx.access.family(me.familyId);
  ctx.ws.toMembers(
    family.map((member) => member.id),
    { type: 'mood.changed', familyId: me.familyId, data: { memberId: me.id, day } },
  );
  // The question on the phone has an answer now. Only then: every touch makes the phone fetch everything again.
  if ((await reminderOf(ctx, me.id)).enabled) await ctx.deviceConfig.touch([me.userId]);
}

/** The day has turned out better: nobody is told, or the message disappears again. */
async function takeBack(ctx: Ctx, me: Member, day: string): Promise<void> {
  await ctx.jobs.cancel(keyOf(me.id, day));
  const family = await ctx.access.family(me.familyId);
  await ctx.link.withdraw(
    family.map((member) => member.id),
    keyOf(me.id, day),
  );
}

/** Kindly, and once a day at most: `once` remembers it even if the mood goes up and down again. */
async function tellCloseContacts(ctx: Ctx, me: Member, mood: Mood): Promise<void> {
  const contacts = await ctx.access.closeContacts(me);
  const key = keyOf(me.id, mood.day);
  await ctx.notify({
    type: 'mood.low',
    familyId: me.familyId,
    to: contacts.map((contact) => contact.id),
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

/** Of everybody who is in the family, but nothing from before `me` joined. */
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
        or(eq(moods.memberId, me.id), gte(moods.at, me.joinedAt)),
      ),
    )
    .orderBy(asc(moods.day), asc(moods.at));
}

export async function reminderOf(ctx: Ctx, memberId: string): Promise<Reminder> {
  const [row] = await ctx.db.select().from(moodReminders).where(eq(moodReminders.memberId, memberId));
  return row ?? DEFAULT_REMINDER;
}

export async function setReminder(ctx: Ctx, me: Member, reminder: Reminder): Promise<Reminder> {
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
  for (const { id: memberId } of owner.members) {
    const { enabled, at } = await reminderOf(ctx, memberId);
    if (!enabled) continue;
    const [answered] = await ctx.db.select().from(moods).where(oneOf(memberId, today));
    for (let i = answered ? 1 : 0; i < REMINDER_DAYS; i += 1) {
      const day = addDays(today, i);
      const moment = momentOf(day, at, owner.timezone);
      // After midnight the answer would belong to the next day.
      const expiresAt = earlier(plus(moment, '3h'), startOfDay(addDays(day, 1), owner.timezone));
      if (expiresAt <= now) continue;
      reminders.push({
        id: keyOf(memberId, day),
        at: moment,
        kind: 'mood',
        title: ctx.t(owner, 'mood.questionTitle'),
        body: ctx.t(owner, 'mood.questionBody'),
        channel: 'mood',
        link: '/mood',
        tag: 'mood',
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

export function register(ctx: Ctx): void {
  ctx.jobs.handle('mood.low', async ({ familyId, memberId, day }) => {
    const me = (await ctx.access.family(familyId)).find((member) => member.id === memberId);
    const [mood] = await ctx.db.select().from(moods).where(oneOf(memberId, day));
    if (me && mood && mood.level <= LOW) await tellCloseContacts(ctx, me, mood);
  });

  // How somebody felt is nothing for a family they are no longer in.
  ctx.bus.on('member.left', ({ familyId, memberId }) =>
    ctx.db.transaction(async (tx) => {
      await tx.delete(moods).where(eq(moods.memberId, memberId));
      await tx.delete(moodReminders).where(eq(moodReminders.memberId, memberId));
      await ctx.feed.remove(familyId, `mood:${memberId}`);
      await ctx.jobs.cancel(`mood:${memberId}`);
    }),
  );

  ctx.deviceConfig.contribute('reminders', (owner) => phoneReminders(ctx, owner));

  ctx.today.contribute('myMood', Mood.nullable(), async (me, day) => {
    const [mood] = await ctx.db.select().from(moods).where(oneOf(me.id, day));
    return mood ?? null;
  });

  ctx.privacy.onExport('moods', (userId) =>
    ctx.db
      .select({ day: moods.day, level: moods.level, note: moods.note })
      .from(moods)
      .innerJoin(members, eq(members.id, moods.memberId))
      .where(eq(members.userId, userId))
      .orderBy(asc(moods.day)),
  );
}
