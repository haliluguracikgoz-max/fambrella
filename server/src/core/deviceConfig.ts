import { and, asc, eq, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { families, ROLES, SOS_KINDS, users } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { DeviceCaller } from './identity.ts';
import { Action, CHANNELS } from './link/protocol.ts';
import { linkInFamily } from './links.ts';
import { PRESENCE_STATES } from './presence.ts';
import { Battery, Day, Id, Time } from './shapes.ts';
import { plus } from './time.ts';

/** Everything a phone needs to do its job while the app is closed and the internet is gone. */

const Geofence = z.object({ placeId: Id, lat: z.number(), lng: z.number(), radiusM: z.number() });

export const Reminder = z.object({
  /** The same id and time again replaces the earlier one. */
  id: z.string(),
  at: Time,
  kind: z.enum(['dose', 'event', 'mood', 'timer']),
  title: z.string(),
  body: z.string(),
  channel: z.enum(CHANNELS),
  link: z.string().nullable(),
  tag: z.string(),
  sound: z.enum(['none', 'soft', 'urgent']),
  repeatEveryMin: z.number().int().positive().nullable(),
  /** After this it lies there silently, with its buttons, until `expiresAt`. */
  repeatUntil: Time.nullable(),
  expiresAt: Time,
  actions: z.array(Action).max(3),
});
/** `memberId`: whose it is. The family of their link is added here. */
export type Reminder = z.output<typeof Reminder> & { memberId: string };

/** Only what the person allows on the lock screen. */
export const HealthCard = z.object({
  name: z.string(),
  bloodType: z.string().nullable(),
  birthDate: Day.nullable(),
  allergies: z.array(z.string()),
  conditions: z.array(z.string()),
  notes: z.string().nullable(),
  medicines: z.array(z.object({ name: z.string(), dose: z.string() })),
  contacts: z.array(z.object({ name: z.string(), phone: z.string(), relation: z.string().nullable() })),
});

const Live = z.object({ until: Time, intervalSec: z.number().int() });

const Question = z.object({
  checkinId: Id,
  /** Who asked first. Null for an automatic question. */
  fromMemberId: Id.nullable(),
  fromName: z.string(),
  askedAt: Time,
  okToken: z.string(),
  helpToken: z.string(),
});
const RunningSos = z.object({
  sosId: Id,
  memberId: Id,
  name: z.string(),
  kind: z.enum(SOS_KINDS),
  startedAt: Time,
});
const Recipients = z.array(z.object({ name: z.string(), phone: z.string() }));
/** `tag` is the one of its reminder: the phone ends that as soon as somebody presses here, also without internet. */
const NextDose = z.object({
  doseId: Id,
  title: z.string(),
  at: Time,
  takenToken: z.string(),
  tag: z.string(),
});

export const DeviceConfig = z.object({
  version: z.number().int(),
  serverTime: Time,
  /**
   * The app is off here, because the licence of the person has ended: the app, the widget and the watch say so, and
   * never that all is well. It switches nothing by itself, everything below says for itself whether it runs.
   */
  off: z.boolean(),
  /** SOS and sirens work here, so the phone keeps its link. False only where they are closed to whoever is off. */
  alarms: z.boolean(),
  lang: z.string(),
  owner: z.object({
    userId: Id,
    displayName: z.string().nullable(),
    families: z.array(
      z.object({
        familyId: Id,
        familyName: z.string(),
        memberId: Id,
        role: z.enum(ROLES),
        simpleMode: z.boolean(),
      }),
    ),
  }),
  tracking: z.object({
    enabled: z.boolean(),
    viewerCount: z.number().int(),
    movingIntervalSec: z.number().int(),
    movingDistanceM: z.number().int(),
    stillHeartbeatMin: z.number().int(),
    live: Live.nullable(),
  }),
  geofences: z.array(Geofence),
  inactivity: z.object({ enabled: z.boolean() }),
  crash: z.object({
    enabled: z.boolean(),
    sensitivity: z.enum(['low', 'normal', 'high']),
    countdownSec: z.number().int(),
  }),
  battery: z.object({ alertPct: z.number().int() }),
  sos: z.object({
    activeId: Id.nullable(),
    holdMs: z.number().int(),
    serverTimeoutMs: z.number().int(),
    smsRecipients: Recipients,
    silentSmsRecipients: Recipients,
  }),
  healthCard: HealthCard.nullable(),
  reminders: z.array(Reminder),
  summary: z
    .object({
      updatedAt: Time,
      familyId: Id,
      familyName: z.string(),
      meId: Id,
      members: z.array(
        z.object({
          memberId: Id,
          name: z.string(),
          colorIndex: z.number().int(),
          photoUrl: z.string().nullable(),
          state: z.enum([...PRESENCE_STATES, 'hidden']),
          off: z.boolean(),
          placeName: z.string().nullable(),
          since: Time.nullable(),
          lastSeenAt: Time.nullable(),
          battery: Battery.nullable(),
          phone: z.string().nullable(),
        }),
      ),
      question: Question.nullable(),
      sos: z.array(RunningSos),
      nextDose: NextDose.nullable(),
    })
    .nullable(),
});
export type DeviceConfig = z.output<typeof DeviceConfig>;

/** What modules add. Several may add to a list; everything else belongs to one module. */
export interface DeviceConfigParts {
  geofences: DeviceConfig['geofences'];
  reminders: Reminder[];
  /** More numbers for every SOS from exactly this phone, next to the family and the emergency contacts. */
  smsRecipients: DeviceConfig['sos']['smsRecipients'];
  inactivity: DeviceConfig['inactivity'];
  crash: DeviceConfig['crash'];
  battery: DeviceConfig['battery'];
  healthCard: DeviceConfig['healthCard'];
  /** For the widget and the watch. */
  summaryQuestion: z.output<typeof Question> | null;
  summaryNextDose: z.output<typeof NextDose> | null;
}
const LISTS = ['geofences', 'reminders', 'smsRecipients'] as const satisfies (keyof DeviceConfigParts)[];

/** Whose phone it is. */
export interface DeviceOwner {
  deviceId: string;
  userId: string;
  lang: DeviceCaller['lang'];
  timezone: string;
  /** The person in each of their families, the oldest membership first. */
  members: Member[];
  /** In families they were taken out of, as long as something there still runs that protects them. */
  leftMembers: Member[];
  /** The family the widget and the watch show. */
  main: Member | null;
}

export interface DeviceConfigService {
  contribute<K extends keyof DeviceConfigParts>(
    part: K,
    fn: (owner: DeviceOwner) => Promise<DeviceConfigParts[K]>,
  ): void;
  /**
   * What these people's phones should know has changed, and they fetch it again at once. Call it only when something
   * really changed. `quiet` is for what only the widget shows (place, battery, age): the phones notice with their
   * next sign of life, and at most every ten minutes.
   */
  touch(userIds: string[], options?: { quiet?: boolean }): Promise<void>;
  /** The version a phone should have. Quiet changes become a new one here, and so does every day. */
  version(userId: string): Promise<number>;
  build(device: DeviceCaller): Promise<DeviceConfig>;
}

const DEFAULTS: Omit<DeviceConfigParts, (typeof LISTS)[number]> = {
  inactivity: { enabled: false },
  crash: { enabled: false, sensitivity: 'normal', countdownSec: 30 },
  battery: { alertPct: 15 },
  healthCard: null,
  summaryQuestion: null,
  summaryNextDose: null,
};
const NOTHING: DeviceConfigParts = { ...DEFAULTS, geofences: [], reminders: [], smsRecipients: [] };
const MAX_REMINDERS = 100;
const QUIET_PAUSE = '10m';
/** Reminders reach only some days ahead, so a phone has to come for the next ones even if nothing else changes. */
const LONGEST = '1d';
const idAndVersion = { id: users.id, version: users.configVersion };

export function createDeviceConfig(ctx: Ctx): DeviceConfigService {
  const sources = new Map<string, ((owner: DeviceOwner) => Promise<unknown>)[]>();

  const raised = () => ({
    configVersion: sql`${users.configVersion} + 1`,
    configRaisedAt: ctx.clock.now(),
    summaryChanged: false,
  });

  const collect = async (owner: DeviceOwner): Promise<DeviceConfigParts> => {
    const parts = { ...DEFAULTS, geofences: [], reminders: [], smsRecipients: [] } as Record<string, unknown>;
    for (const [part, fns] of sources) {
      const values = [];
      for (const fn of fns) values.push(await fn(owner));
      parts[part] = isList(part) ? values.flat() : values[0];
    }
    return parts as unknown as DeviceConfigParts;
  };

  const summary = async (owner: DeviceOwner, names: Map<string, string>, parts: DeviceConfigParts) => {
    const { main } = owner;
    if (!main) return null;
    const others = (await ctx.access.family(main.familyId)).filter((member) => member.id !== main.id);
    const presences = await ctx.presence.of(main, others);
    const sights = await ctx.shares.sights(main, others);
    // Whoever left or was removed while they are in danger is still in danger.
    const everybody = await ctx.access.everybody(main.familyId);
    const emergencies = await ctx.emergencies.known(main, everybody);
    return {
      updatedAt: ctx.clock.now(),
      familyId: main.familyId,
      familyName: names.get(main.familyId) ?? '',
      meId: main.id,
      members: others.map((member) => {
        const presence = presences.get(member.id);
        const hidden = sights.get(member.id)?.view === 'none' && presence?.state !== 'sos';
        return {
          memberId: member.id,
          name: member.displayName,
          colorIndex: member.colorIndex,
          photoUrl: ctx.media.photoUrl(member.photoId),
          state: hidden ? ('hidden' as const) : (presence?.state ?? 'ok'),
          off: presence?.off ?? false,
          placeName: presence?.place?.name ?? null,
          since: presence?.place?.since ?? null,
          lastSeenAt: presence?.lastSeenAt ?? null,
          battery: presence?.battery ?? null,
          phone: member.phone,
        };
      }),
      question: parts.summaryQuestion,
      sos: everybody.flatMap(({ id, displayName }) => {
        const sos = emergencies.get(id);
        return sos ? [{ ...sos, memberId: id, name: displayName }] : [];
      }),
      nextDose: parts.summaryNextDose,
    };
  };

  return {
    contribute(part, fn) {
      const fns = sources.get(part) ?? [];
      if (fns.length > 0 && !isList(part)) throw new Error(`The device configuration already has ${part}`);
      sources.set(part, [...fns, fn]);
    },

    async touch(userIds, { quiet = false } = {}) {
      if (userIds.length === 0) return;
      // Always in the same order, so that two transactions about the same people wait for each other only once.
      const inOrder = (only?: SQL) =>
        inArray(
          users.id,
          ctx.db
            .select({ id: users.id })
            .from(users)
            .where(and(inArray(users.id, userIds), only))
            .orderBy(asc(users.id))
            .for('no key update'),
        );
      if (quiet) {
        const unknown = inOrder(eq(users.summaryChanged, false));
        await ctx.db.update(users).set({ summaryChanged: true }).where(unknown);
        return;
      }
      const rows = await ctx.db.update(users).set(raised()).where(inOrder()).returning(idAndVersion);
      const versions = new Map(rows.map(({ id, version }) => [id, version]));
      await ctx.link.send([...versions.keys()], {
        type: 'config.changed',
        priority: 'normal',
        expiresAt: plus(ctx.clock.now(), '24h'),
        replaceKey: 'config',
        data: (userId) => ({ version: versions.get(userId) }),
      });
    },

    async version(userId) {
      const now = ctx.clock.now();
      const pause = plus(now, `-${QUIET_PAUSE}`);
      const rested = or(isNull(users.configRaisedAt), lte(users.configRaisedAt, pause));
      const old = lte(sql`coalesce(${users.configRaisedAt}, ${users.createdAt})`, plus(now, `-${LONGEST}`));
      const [changed] = await ctx.db
        .update(users)
        .set(raised())
        .where(and(eq(users.id, userId), or(and(eq(users.summaryChanged, true), rested), old)))
        .returning(idAndVersion);
      if (changed) return changed.version;
      const [user] = await ctx.db.select(idAndVersion).from(users).where(eq(users.id, userId));
      return user?.version ?? 0;
    },

    async build(device) {
      const now = ctx.clock.now();
      // Read first: if something changes while we gather the rest, the phone comes again.
      const [user] = await ctx.db
        .select({ version: users.configVersion, displayName: users.displayName })
        .from(users)
        .where(eq(users.id, device.userId));
      // Whoever has a phone that was signed out must not read any more from it than its SOS needs.
      const members = device.isEnding ? [] : await ctx.access.memberships(device.userId);
      const familyIds = members.map((member) => member.familyId);
      const names = new Map(
        familyIds.length === 0
          ? []
          : (
              await ctx.db
                .select({ id: families.id, name: families.name })
                .from(families)
                .where(and(inArray(families.id, familyIds)))
            ).map((family) => [family.id, family.name]),
      );
      const leftMembers = device.isEnding ? [] : await ctx.accounts.stillIn(device.userId);
      const main = members[0] ?? null;
      const owner: DeviceOwner = { ...device, deviceId: device.id, members, leftMembers, main };
      const isOff = !device.isEnding && (await ctx.licence.isOff(device.userId));
      const running = await ctx.emergencies.running(device.userId);
      // Only on the phone it was started on, because the other devices must not mention a silent one.
      const own = running?.kind !== 'silent' || running.deviceId === device.id ? running : null;
      // Somebody who hides may have this one with them.
      const isMuted = running !== null && own === null;
      const canCall = !isOff || own !== null || ctx.env.LICENCE_ALARMS === 'open';
      const parts = isOff ? NOTHING : await collect(owner);

      const watchers = await ctx.shares.audience(device.userId);
      const viewers = watchers.filter(({ sightAt }) => {
        const { view, secret } = sightAt(now);
        return !isOff && view !== 'none' && !secret;
      });
      const viewerCount = new Set(viewers.map((watcher) => watcher.viewer.userId)).size;
      const live = await ctx.live.forDevice(device);
      const isLocating = (await ctx.phones.locating(device.userId)) === device.id;
      const isMain = await ctx.phones.isMain(device);
      // The main device goes on as if it still counted, when another one has called in silence.
      const enabled = (isLocating || (isMain && isMuted)) && (viewerCount > 0 || live !== null);
      const recipients = canCall
        ? await ctx.emergencies.smsRecipients(device.userId, { evenLeft: !isMuted })
        : { all: [], silent: [] };
      const inOrder = parts.reminders.toSorted((a, b) => a.at.getTime() - b.at.getTime());
      const reminders = inOrder.slice(0, MAX_REMINDERS).map(({ memberId, link, ...reminder }) => {
        const familyId = members.find((member) => member.id === memberId)?.familyId;
        return {
          ...reminder,
          ...(isMuted && { sound: 'none' as const }),
          link: link !== null && familyId ? linkInFamily(link, familyId) : link,
        };
      });

      return {
        version: user?.version ?? 0,
        serverTime: now,
        off: isOff,
        alarms: canCall,
        lang: device.lang,
        owner: {
          userId: device.userId,
          displayName: user?.displayName ?? null,
          families: members.map((member) => ({
            familyId: member.familyId,
            familyName: names.get(member.familyId) ?? '',
            memberId: member.id,
            role: member.role,
            simpleMode: member.simpleMode,
          })),
        },
        tracking: {
          enabled,
          viewerCount,
          movingIntervalSec: 45,
          movingDistanceM: 75,
          stillHeartbeatMin: 15,
          live,
        },
        geofences: enabled ? parts.geofences : [],
        inactivity: { enabled: isMain && parts.inactivity.enabled },
        crash: { ...parts.crash, enabled: isMain && parts.crash.enabled },
        battery: parts.battery,
        sos: {
          activeId: own?.deviceId === device.id ? own.sosId : null,
          holdMs: 2000,
          serverTimeoutMs: 8000,
          smsRecipients: [...recipients.all, ...parts.smsRecipients],
          silentSmsRecipients: [...recipients.silent, ...parts.smsRecipients],
        },
        healthCard: parts.healthCard,
        reminders,
        summary: isOff ? null : await summary(owner, names, parts),
      };
    },
  };
}

const isList = (part: string) => (LISTS as readonly string[]).includes(part);
