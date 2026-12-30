import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { DeviceOwner, Reminder as PhoneReminder } from '../../core/deviceConfig.ts';
import { AppError } from '../../core/errors.ts';
import { addDays, localDay, momentOf, plus } from '../../core/time.ts';
import { members, moodReminders, moods } from '../../db/schema/index.ts';
import { Mood, type NewMood, type Reminder } from './shapes.ts';

const LOW = 2;
/** The week on the screen can still be filled in. */
const DAYS_BACK = 6;
const REMINDER_DAYS = 7;
const DEFAULT_REMINDER: Reminder = { enabled: false, at: '20:00' };

export async function setMood(ctx: Ctx, me: Member, { day, level, note }: NewMood): Promise<Mood> {
  const today = localDay(ctx.clock.now(), me.timezone);
  if (day > today || day < addDays(today, -DAYS_BACK)) {
    throw new AppError('invalid_request', { text: { key: 'mood.dayNotOpen' } });
  }
  // Everything in here happens together or not at all; phones and screens hear about it afterwards.
  return ctx.db.transaction(async (tx) => {
    const values = { level, note: note ?? null, at: ctx.clock.now() };
    const [mood] = await tx
      .insert(moods)
      .values({ memberId: me.id, day, ...values })
      .onConflictDoUpdate({ target: [moods.memberId, moods.day], set: values })
      .returning();
    if (!mood) throw new Error('No mood was stored');

    const family = await ctx.access.family(me.familyId);
    const data = { memberId: me.id, day };
    ctx.ws.toMembers(
      family.map((member) => member.id),
      { type: 'mood.changed', familyId: me.familyId, data },
    );
    const once = `mood:${me.id}:${day}`;
    await ctx.feed.add({
      type: 'mood.set',
      familyId: me.familyId,
      actorId: me.id,
      data: { day, level, note: mood.note },
      visibleTo: 'family',
      once,
      update: true,
    });
    await ctx.bus.emit('mood.set', { familyId: me.familyId, memberId: me.id, day, level });
    if (level <= LOW && day === today) await tellCloseContacts(ctx, me, day, once);
    // The question on the phone is answered. Only then: every touch makes the phone fetch everything again.
    if ((await reminderOf(ctx, me.id)).enabled) await ctx.deviceConfig.touch([me.userId]);
    return mood;
  });
}

async function tellCloseContacts(ctx: Ctx, me: Member, day: string, once: string): Promise<void> {
  const contacts = await ctx.access.closeContacts(me);
  await ctx.notify({
    type: 'mood.low',
    familyId: me.familyId,
    to: contacts.map((contact) => contact.id),
    about: me.id,
    channel: 'mood',
    title: { key: 'mood.lowTitle', params: { name: me.displayName } },
    body: { key: 'mood.lowBody' },
    tag: once,
    link: `/member/${me.id}`,
    sound: 'soft',
    data: { memberId: me.id, day },
    pref: 'moods',
    once,
  });
}

export async function moodsOf(ctx: Ctx, me: Member, from: string, to: string): Promise<Mood[]> {
  const family = await ctx.access.family(me.familyId);
  return ctx.db
    .select()
    .from(moods)
    .where(
      and(
        inArray(
          moods.memberId,
          family.map((member) => member.id),
        ),
        gte(moods.day, from),
        lte(moods.day, to),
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
  for (const member of owner.members) {
    const { enabled, at } = await reminderOf(ctx, member.id);
    if (!enabled) continue;
    const [answered] = await ctx.db
      .select({ day: moods.day })
      .from(moods)
      .where(and(eq(moods.memberId, member.id), eq(moods.day, today)));
    for (let i = answered ? 1 : 0; i < REMINDER_DAYS; i += 1) {
      const day = addDays(today, i);
      const moment = momentOf(day, at, owner.timezone);
      const expiresAt = plus(moment, '3h');
      if (expiresAt <= now) continue;
      reminders.push({
        id: `mood:${member.id}:${day}`,
        at: moment,
        kind: 'mood',
        title: ctx.t(owner, 'mood.questionTitle'),
        body: ctx.t(owner, 'mood.questionBody'),
        channel: 'mood',
        link: '/mood',
        tag: `mood:${member.id}`,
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
  ctx.deviceConfig.contribute('reminders', (owner) => phoneReminders(ctx, owner));

  ctx.today.contribute('myMood', Mood.nullable(), async (me, day) => {
    const [mood] = await ctx.db
      .select()
      .from(moods)
      .where(and(eq(moods.memberId, me.id), eq(moods.day, day)));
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
