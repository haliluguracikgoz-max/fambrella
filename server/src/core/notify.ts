import { eq, inArray } from 'drizzle-orm';
import { notificationPrefs, notifications, type Priority } from '../db/schema/index.ts';
import type { ActionName, ActionPayloads } from './actions.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Text } from './i18n.ts';
import type { Action, Channel, Sound } from './link/protocol.ts';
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
type ServerButton = {
  [A in ActionName]: AnyButton & {
    action: A;
    payload: ActionPayloads[A];
    input?: 'text';
    /** How long a press counts, by the time it was made. As long as the notification when left out. */
    validFor?: Duration;
  };
}[ActionName];
/** `action` is handled by `ctx.actions` without opening the app, `link` opens a screen, `call` dials a number. */
export type Button = ServerButton | (AnyButton & { link: string }) | (AnyButton & { call: string });

export interface Notification<T extends NotificationType = NotificationType> {
  type: T;
  familyId: string;
  /** The members who receive it. Those who left or were only invited are skipped. */
  to: string[];
  /** The member it is about; their face is shown. Whoever a silent SOS of theirs cuts off does not get it. */
  about?: string;
  /** Also for them, because it says nothing new or its absence would tell them something. */
  evenFrozen?: boolean;
  /** `critical` sounds on a silent phone and ignores the person's switches. Emergencies only. */
  priority?: Priority;
  channel: Channel;
  title: Words;
  body: Words;
  /** The same tag replaces the earlier notification on the phone, for example `checkin:<id>`. */
  tag: string;
  /** Where a tap leads, see "Links" in `docs/api/device.md`. */
  link?: string;
  sound?: Sound;
  /** Cannot be swiped away. */
  ongoing?: boolean;
  buttons?: Button[];
  /** For the native code. A function when it differs per receiver, for example because of `ctx.actions.token`. */
  data: NotificationTypes[T] | ((receiver: Member) => NotificationTypes[T]);
  /** How long it is worth delivering to a phone that was offline. A day when left out. */
  ttl?: Duration;
  /** The switch that turns it off. */
  pref?: NotificationPref;
  /** False: not in the list of notifications in the app, for example chat messages. */
  listed?: boolean;
  /** The same key reaches the same member only once, however often this is called. Only for listed ones. */
  once?: string;
}

export type Notify = <T extends NotificationType>(notification: Notification<T>) => Promise<void>;

const SOUND: Record<Priority, Sound> = {
  low: 'none',
  normal: 'default',
  high: 'default',
  critical: 'urgent',
};

/** Everybody gets it in their own language and time zone. Stored with the surrounding transaction, sent after it. */
export function createNotify(ctx: Ctx): Notify {
  const wants = async (receivers: Member[], pref: NotificationPref): Promise<Member[]> => {
    const ids = receivers.map((receiver) => receiver.id);
    const rows = await ctx.db
      .select()
      .from(notificationPrefs)
      .where(inArray(notificationPrefs.memberId, ids));
    return receivers.filter((receiver) => rows.find((row) => row.memberId === receiver.id)?.[pref] !== false);
  };

  const list = async (receiver: Member, n: Omit<Notification, 'data'>, title: string, body: string) => {
    const [row] = await ctx.db
      .insert(notifications)
      .values({
        userId: receiver.userId,
        memberId: receiver.id,
        familyId: n.familyId,
        subjectId: n.about ?? null,
        type: n.type,
        title,
        body,
        link: n.link ?? null,
        onceKey: n.once ?? null,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: notifications.id });
    if (!row) return false;
    ctx.ws.toMembers([receiver.id], {
      type: 'notification.added',
      familyId: n.familyId,
      data: { id: row.id },
    });
    return true;
  };

  return (n) =>
    ctx.db.transaction(async () => {
      const { priority = 'normal', ttl = '24h', listed = true } = n;
      if (n.once !== undefined && !listed)
        throw new Error(`${n.type}: only a listed notification can be sent once`);
      const everybody = await ctx.access.everybody(n.familyId);
      const subject = everybody.find((member) => member.id === n.about);
      const to = subject && !n.evenFrozen ? await ctx.emergencies.mayHear(subject.id, n.to) : n.to;
      let receivers = everybody.filter((member) => !member.hasLeft && to.includes(member.id));
      if (n.pref && priority !== 'critical' && receivers.length > 0)
        receivers = await wants(receivers, n.pref);

      for (const receiver of receivers) {
        const write = (words: Words) =>
          typeof words === 'string' ? words : ctx.t(receiver, words.key, words.params);
        const title = write(n.title);
        const body = write(n.body);
        if (listed && !(await list(receiver, n, title, body))) continue;
        const actions = (n.buttons ?? []).map((button): Action => {
          const { id } = button;
          const label = write(button.label);
          if ('link' in button) return { id, label, kind: 'link', link: button.link };
          if ('call' in button) return { id, label, kind: 'dial', phone: button.call };
          const { action, payload, input, validFor = ttl } = button;
          const token = ctx.actions.token(receiver.id, action, payload, validFor);
          return { id, label, kind: 'server', token, ...(input && { input }) };
        });
        await ctx.link.send([receiver.userId], {
          type: n.type,
          familyId: n.familyId,
          memberId: receiver.id,
          ...(n.about !== undefined && { subjectId: n.about }),
          priority,
          expiresAt: plus(ctx.clock.now(), ttl),
          notify: {
            channel: n.channel,
            title,
            body,
            tag: n.tag,
            link: n.link ?? null,
            sound: n.sound ?? SOUND[priority],
            face: subject
              ? {
                  name: subject.displayName,
                  colorIndex: subject.colorIndex,
                  photoUrl: ctx.media.photoUrl(subject.photoId),
                }
              : null,
            ...(n.ongoing && { ongoing: true }),
            actions,
          },
          data: typeof n.data === 'function' ? n.data(receiver) : n.data,
        });
      }
    });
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
