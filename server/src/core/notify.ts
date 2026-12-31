import { eq, inArray } from 'drizzle-orm';
import { notificationPrefs, notifications, users, type Priority } from '../db/schema/index.ts';
import type { ActionPayloads, PersonActionPayloads } from './actions.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Reader, Text } from './i18n.ts';
import type { Action, Channel, Sound } from './link/protocol.ts';
import { linkInFamily } from './links.ts';
import { plus, type Duration } from './time.ts';

/**
 * The messages phones receive, by type, with the `data` they carry. A module adds its own in its folder:
 *
 *   declare module '../../core/notify.ts' {
 *     interface NotificationTypes { 'place.event': { placeId: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface NotificationTypes {}
export type NotificationType = keyof NotificationTypes;

/** The switches in the settings. */
export type NotificationPref = Exclude<keyof typeof notificationPrefs.$inferSelect, 'memberId'>;

/** A sentence of ours, or words a person typed, which stay as they are. */
export type Words = Text | string;

interface AnyButton {
  id: string;
  label: Text;
}
type ServerButton<Payloads> = {
  [A in keyof Payloads]: AnyButton & {
    action: A;
    payload: Payloads[A];
    input?: 'text';
    /** How long a press counts, by the time it was made. As long as the notification when left out. */
    validFor?: Duration;
  };
}[keyof Payloads];
type PhoneButton = (AnyButton & { link: string }) | (AnyButton & { call: string });
/** `action` is handled by `ctx.actions` without opening the app, `link` opens a screen, `call` dials a number. */
export type Button = ServerButton<ActionPayloads> | PhoneButton;
export type PersonalButton = ServerButton<PersonActionPayloads> | PhoneButton;

interface Message<T extends NotificationType> {
  type: T;
  /** `critical` sounds on a silent phone and ignores the person's switches. Emergencies only. */
  priority?: Priority;
  channel: Channel;
  title: Words;
  body: Words;
  /** A small line beside it that the notification can do without. */
  note?: Words;
  /** The same tag replaces the earlier notification on the phone, for example `checkin:<id>`. */
  tag: string;
  /** Where a tap leads, see "Links" in `docs/api/device.md`. The family is added here. */
  link?: string;
  sound?: Sound;
  /** Cannot be swiped away. */
  ongoing?: boolean;
  /** How long it is worth delivering to a phone that was offline. A day when left out. */
  ttl?: Duration;
  /** False: not in the list of notifications in the app, for example chat messages. */
  listed?: boolean;
  /** The same key reaches the same receiver only once, however often this is called. Only for listed ones. */
  once?: string;
}

export interface Notification<T extends NotificationType = NotificationType> extends Message<T> {
  familyId: string;
  /**
   * The members who receive it. Those who left or were only invited are skipped, see `evenLeft`, but a type that begins
   * with `sos.` also reaches whoever left while that SOS was open. Whose app is off, because their licence has ended, gets only
   * emergencies: `sos.`, `siren.`, and whatever belongs to an alarm that has told them.
   */
  to: string[];
  /** The member it is about; their face is shown. Whoever a silent SOS of theirs cuts off does not get it. */
  about?: string;
  /** Also for them, because it says nothing new or its absence would tell them something. */
  evenFrozen?: boolean;
  /** Also for whoever has left meanwhile: it is about something that goes on or ends for them all the same. */
  evenLeft?: boolean;
  buttons?: Button[];
  /** For the native code. A function when it differs per receiver, for example because of `ctx.actions.token`. */
  data: NotificationTypes[T] | ((receiver: Member) => NotificationTypes[T]);
  /** The switch that turns it off. */
  pref?: NotificationPref;
  /** Not to these devices, for example because one of them has called for help in silence. */
  exceptDevices?: string[];
  /** To this device alone. */
  onlyDevice?: string | undefined;
}
/** Everybody gets it in their own language and time zone. Stored with the surrounding transaction, sent after it. */
export type Notify = <T extends NotificationType>(notification: Notification<T>) => Promise<void>;

/** What concerns a person and not one of their families, for example a new sign-in. */
export interface PersonalNotification<T extends NotificationType = NotificationType> extends Message<T> {
  buttons?: PersonalButton[];
  data: NotificationTypes[T];
  /** Not to this device, for example because it is the new one. */
  exceptDevice?: string;
}
export type TellPerson = <T extends NotificationType>(
  userId: string,
  notification: PersonalNotification<T>,
) => Promise<void>;

const SOUND: Record<Priority, Sound> = {
  low: 'none',
  normal: 'default',
  high: 'default',
  critical: 'urgent',
};

/** Where one message goes: to a member of a family, or to a person. */
interface Address extends Reader {
  userId: string;
  member: Member | null;
}

export function createNotify(ctx: Ctx): { notify: Notify; tellPerson: TellPerson } {
  const wants = async (receivers: Member[], pref: NotificationPref): Promise<Member[]> => {
    const ids = receivers.map((receiver) => receiver.id);
    const rows = await ctx.db
      .select()
      .from(notificationPrefs)
      .where(inArray(notificationPrefs.memberId, ids));
    return receivers.filter((receiver) => rows.find((row) => row.memberId === receiver.id)?.[pref] !== false);
  };

  const evenOff = async (
    receivers: Member[],
    { type, tag }: Message<NotificationType>,
  ): Promise<Member[]> => {
    const isEmergency = type.startsWith('sos.') || type.startsWith('siren.');
    const told = isEmergency ? null : await ctx.alarms.told(tag);
    return receivers.filter(
      (one) => !one.offSince || (ctx.licence.hearsAlarms(one) && (told?.has(one.id) ?? true)),
    );
  };

  /** False when they have had it before. */
  const list = async (
    { userId, member }: Address,
    entry: {
      type: string;
      subjectId: string | null;
      title: string;
      body: string;
      link: string | null;
      once?: string;
    },
  ): Promise<boolean> => {
    const { once, ...rest } = entry;
    const [row] = await ctx.db
      .insert(notifications)
      .values({
        ...rest,
        userId,
        memberId: member?.id ?? null,
        familyId: member?.familyId ?? null,
        onceKey: once ?? null,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: notifications.id });
    if (!row) return false;
    const event = { type: 'notification.added', data: { id: row.id } } as const;
    if (member) ctx.ws.toMembers([member.id], { ...event, familyId: member.familyId });
    else ctx.ws.toPerson(userId, event);
    return true;
  };

  /** Whoever has left gets some things all the same, and has no such family any more. */
  const linkFor = ({ member }: Address, link: string): string =>
    member && !member.hasLeft ? linkInFamily(link, member.familyId) : link;

  const actionsOf = (address: Address, buttons: (Button | PersonalButton)[], ttl: Duration): Action[] => {
    const { member, userId } = address;
    return buttons.map((button): Action => {
      const { id } = button;
      const label = ctx.t(address, button.label.key, button.label.params);
      if ('link' in button) return { id, label, kind: 'link', link: linkFor(address, button.link) };
      if ('call' in button) return { id, label, kind: 'dial', phone: button.call };
      const { action, payload, input, validFor = ttl } = button;
      // `Notification` and `PersonalNotification` see to it that each has its own kind of button.
      const token = member
        ? ctx.actions.token(member.id, action as never, payload as never, validFor)
        : ctx.actions.personToken(userId, action as never, payload as never, validFor);
      return { id, label, kind: 'server', token, ...(input && { input }) };
    });
  };

  const deliver = async (
    address: Address,
    message: Message<NotificationType>,
    more: {
      about?: Member | undefined;
      buttons?: (Button | PersonalButton)[] | undefined;
      data: Record<string, unknown>;
      exceptDevice?: string | string[] | undefined;
      onlyDevice?: string | undefined;
    },
  ): Promise<void> => {
    const { type, channel, tag, once, ongoing, priority = 'normal', ttl = '24h', listed = true } = message;
    if (once !== undefined && !listed)
      throw new Error(`${type}: only a listed notification can be sent once`);
    const { userId, member } = address;
    const link = message.link === undefined ? null : linkFor(address, message.link);
    const { about, buttons = [], data, exceptDevice, onlyDevice } = more;
    const write = (words: Words) =>
      typeof words === 'string' ? words : ctx.t(address, words.key, words.params);
    const title = write(message.title);
    const body = write(message.body);
    const entry = {
      type,
      subjectId: about?.id ?? null,
      title,
      body,
      link,
      ...(once && { once }),
    };
    // The list is the same on all devices, so what only one of them may know is not in it.
    if (listed && !onlyDevice && !(await list(address, entry))) return;
    await ctx.link.send([userId], {
      type,
      ...(member && { familyId: member.familyId, memberId: member.id }),
      ...(about && { subjectId: about.id }),
      exceptDevice,
      onlyDevice,
      priority,
      expiresAt: plus(ctx.clock.now(), ttl),
      notify: {
        channel,
        title,
        body,
        ...(message.note && { note: write(message.note) }),
        tag,
        link,
        sound: message.sound ?? SOUND[priority],
        face: about
          ? {
              name: about.displayName,
              colorIndex: about.colorIndex,
              photoUrl: ctx.media.photoUrl(about.photoId),
            }
          : null,
        ...(ongoing && { ongoing: true }),
        actions: actionsOf(address, buttons, ttl),
      },
      data,
    });
  };

  return {
    notify: ({
      familyId,
      to,
      about,
      evenFrozen,
      evenLeft,
      buttons,
      data,
      pref,
      exceptDevices,
      onlyDevice,
      ...message
    }) =>
      ctx.db.transaction(async () => {
        const everybody = await ctx.access.everybody(familyId);
        const subject = everybody.find((member) => member.id === about);
        const ids = subject && !evenFrozen ? await ctx.emergencies.mayHear(subject.id, to) : to;
        const isStillTold = ({ hasLeft }: Member) => !hasLeft || evenLeft || message.type.startsWith('sos.');
        let receivers = everybody.filter((member) => ids.includes(member.id) && isStillTold(member));
        if (receivers.some((member) => member.offSince)) receivers = await evenOff(receivers, message);
        if (pref && message.priority !== 'critical' && receivers.length > 0)
          receivers = await wants(receivers, pref);
        for (const member of receivers) {
          const { userId, lang, timezone } = member;
          await deliver({ userId, lang, timezone, member }, message, {
            about: subject,
            buttons,
            data: typeof data === 'function' ? data(member) : data,
            exceptDevice: exceptDevices,
            onlyDevice,
          });
        }
      }),

    tellPerson: (userId, { buttons, data, exceptDevice, ...message }) =>
      ctx.db.transaction(async (tx) => {
        const [reader] = await tx
          .select({ lang: users.lang, timezone: users.timezone })
          .from(users)
          .where(eq(users.id, userId));
        if (!reader) return;
        await deliver({ userId, ...reader, member: null }, message, { buttons, data, exceptDevice });
      }),
  };
}

const ALL_ON: Record<NotificationPref, boolean> = {
  arrivals: true,
  battery: true,
  moods: true,
  chat: true,
  calendar: true,
  lists: true,
  meds: true,
  family: true,
};

export async function readPrefs(ctx: Ctx, memberId: string): Promise<Record<NotificationPref, boolean>> {
  const [row] = await ctx.db.select().from(notificationPrefs).where(eq(notificationPrefs.memberId, memberId));
  if (!row) return ALL_ON;
  const { memberId: _, ...prefs } = row;
  return prefs;
}
