import { z } from 'zod';
import { GUARD_STATES, RINGERS } from '../db/schema/devices.ts';
import { PLACE_KINDS } from '../db/schema/places.ts';
import type { Member } from './access.ts';
import { askedElsewhere } from './asking.ts';
import type { Ctx } from './ctx.ts';
import { isCutOff, lastWordIn } from './emergencies.ts';
import type { Phone } from './phones.ts';
import { allBut, onlyOn } from './readers.ts';
import { Battery, Id, Time } from './shapes.ts';
import type { Sight } from './sight.ts';
import { earlier, later } from './time.ts';

export const PRESENCE_STATES = ['ok', 'low_battery', 'unreachable', 'off', 'paused', 'sos'] as const;

export const Presence = z.object({
  /** `paused`: the person stopped the protection. `sos` only for somebody who may know of it. */
  state: z.enum(PRESENCE_STATES),
  /**
   * The app is off on this phone, because the licence of the person has ended. Then `state` is `paused` or `sos`, never
   * `ok`, and the phone says nothing more about itself.
   */
  off: z.boolean(),
  lastSeenAt: Time.nullable(),
  battery: Battery.nullable(),
  ringer: z.enum(RINGERS).nullable(),
  /** Only for somebody who may see the exact position, and `since` not from a time in which they could not. */
  place: z.object({ id: Id, name: z.string(), kind: z.enum(PLACE_KINDS), since: Time }).nullable(),
});
export type Presence = z.output<typeof Presence>;

/** "Koruma durumu" of the main device. */
export const ProtectionView = z.object({
  /** The app is off on this phone: nothing protects. */
  off: z.boolean(),
  reportedAt: Time.nullable(),
  guards: z.record(z.string(), z.enum(GUARD_STATES)),
  link: z.object({ connected: z.boolean(), lastSeenAt: Time.nullable() }),
});
export type ProtectionView = z.output<typeof ProtectionView>;

/** What a module knows about members that core does not. */
export interface PresencePart {
  place?: NonNullable<Presence['place']>;
  /** What single viewers, by member id, believe instead since a silent SOS they were left out of. */
  believed?: ReadonlyMap<string, Presence['place']>;
  /** From which battery level on it counts as low. */
  lowBatteryPct?: number;
}

/** The one place that works out how a member is, and how much of it each of the others may know. */
export interface PresenceService {
  /** Adds knowledge, by member id. Called often, so answer for all members with one query. */
  contribute(name: string, fn: (members: Member[]) => Promise<Map<string, PresencePart>>): void;
  /** By member id, as the viewer may see it. */
  of(viewer: Member, subjects: Member[]): Promise<Map<string, Presence>>;
  /** As the viewer may see it. Whether they may at all is for the caller: `ctx.access.require(me, 'safety.see', …)`. */
  protection(viewer: Member, subject: Member): Promise<ProtectionView>;
  /**
   * Something about this person may have changed. Everybody is told for whom it looks different now, and nobody else:
   * a message without news would say that there is something they may not see. With `only` nobody but these members
   * is looked at, without it nobody who is cut off by a silent SOS.
   */
  changed(userId: string, only?: ReadonlySet<string>): Promise<void>;
}

const LOW_BATTERY_PCT = 15;

/** How a member is, and where somebody believes them to be who knows less. */
type Known = Presence & Pick<PresencePart, 'believed'> & { deviceId: string | null };

/** `phone` is missing when the person is signed in nowhere. */
function combine(phone: Phone | undefined, parts: PresencePart[]): Known {
  const state = phone?.state ?? null;
  const battery =
    state?.batteryPct == null ? null : { pct: state.batteryPct, charging: state.batteryCharging ?? false };
  const low = parts.find((part) => part.lowBatteryPct !== undefined)?.lowBatteryPct ?? LOW_BATTERY_PCT;
  const word = (): Presence['state'] => {
    if (!phone) return 'unreachable';
    if (state?.paused) return 'paused';
    if (state?.poweredOffAt) return 'off';
    if (state?.unreachableSince) return 'unreachable';
    return battery && !battery.charging && battery.pct <= low ? 'low_battery' : 'ok';
  };
  return {
    state: word(),
    off: false,
    lastSeenAt: state?.lastSeenAt ?? null,
    battery,
    ringer: state?.ringer ?? null,
    place: parts.find((part) => part.place)?.place ?? null,
    believed: parts.find((part) => part.believed)?.believed,
    deviceId: phone?.device.id ?? null,
  };
}

function asSeen(
  { believed, deviceId: _, ...presence }: Known,
  { id, offSince }: Member,
  by: { id: string },
  sight: Sight | undefined,
  sos: boolean,
  /** The person themselves, on the phone that called for help or without any silence: they know where they are. */
  isTrue = by.id === id,
) {
  if (offSince && !sos) {
    const lastSeenAt = presence.lastSeenAt && earlier(presence.lastSeenAt, offSince);
    return {
      state: 'paused',
      off: true,
      lastSeenAt,
      battery: null,
      ringer: null,
      place: null,
    } satisfies Presence;
  }
  const place = !isTrue && believed?.has(by.id) ? believed.get(by.id) : presence.place;
  return {
    ...presence,
    off: offSince !== null,
    state: sos ? 'sos' : presence.state,
    place: place && sight?.view === 'precise' ? { ...place, since: later(place.since, sight.since) } : null,
  } satisfies Presence;
}

export function createPresence(ctx: Ctx): PresenceService {
  const contributors = new Map<string, (members: Member[]) => Promise<Map<string, PresencePart>>>();
  /** What each viewer was last told about each subject, without the time the phone was heard. */
  const told = new Map<string, { state: Presence['state']; summary: string }>();

  const compute = async (members: Member[]): Promise<Map<string, Known>> => {
    const phones = await ctx.phones.main([...new Set(members.map((member) => member.userId))]);
    const parts: Map<string, PresencePart>[] = [];
    for (const contribute of contributors.values()) parts.push(await contribute(members));
    return new Map(
      members.map((member) => [
        member.id,
        combine(
          phones.get(member.userId),
          parts.map((part) => part.get(member.id)).filter((part) => part !== undefined),
        ),
      ]),
    );
  };

  const presence: PresenceService = {
    contribute(name, fn) {
      if (contributors.has(name)) throw new Error(`Presence already has a part ${name}`);
      contributors.set(name, fn);
    },

    async of(viewer, everybody) {
      const subjects = everybody.filter((subject) => subject.familyId === viewer.familyId);
      const snapshots = await ctx.emergencies.snapshots(viewer, subjects);
      const sights = await ctx.shares.sights(viewer, subjects);
      const known = await ctx.emergencies.known(viewer, subjects);
      const hidden = await ctx.emergencies.hiddenFrom(viewer, subjects);
      const current = await compute(subjects);
      const seen = new Map<string, Presence>();
      for (const subject of subjects) {
        const { id } = subject;
        const now = current.get(id);
        if (!now) continue;
        const silences = hidden.get(id) ?? [];
        const lastSeenAt = now.deviceId ? lastWordIn(silences, now.deviceId, now.lastSeenAt) : null;
        const before = snapshots.get(id);
        const shown = before?.isReplaced ? { place: before.presence.place } : before?.presence;
        const presence = { ...now, lastSeenAt, ...shown };
        const isTrue = id === viewer.id && silences.length === 0;
        seen.set(id, asSeen(presence, subject, viewer, sights.get(id), known.has(id), isTrue));
      }
      return seen;
    },

    async protection(viewer, subject) {
      const { offSince } = subject;
      if (offSince) {
        const state = (await ctx.phones.main([subject.userId])).get(subject.userId)?.state;
        const upToThen = (at: Date | null | undefined) => (at ? earlier(at, offSince) : null);
        return {
          off: true,
          reportedAt: upToThen(state?.protectionAt),
          guards: {},
          link: { connected: false, lastSeenAt: upToThen(state?.lastSeenAt) },
        };
      }
      const snapshot = (await ctx.emergencies.snapshots(viewer, [subject])).get(subject.id);
      if (snapshot && !snapshot.isReplaced) {
        const { reportedAt, guards, link } = snapshot.protection;
        return { off: false, reportedAt, guards, link: { ...link, connected: false } };
      }
      const { device, state } = (await ctx.phones.main([subject.userId])).get(subject.userId) ?? {};
      const { now, lastSeenAt } = await ctx.link.reachable(subject.userId);
      const silences = (await ctx.emergencies.hiddenFrom(viewer, [subject])).get(subject.id) ?? [];
      const reportedAt = state?.protectionAt ?? null;
      const saidIn = reportedAt && silences.find((one) => isCutOff([one], viewer.id, reportedAt));
      return {
        off: false,
        reportedAt: saidIn ? saidIn.protectionAt : reportedAt,
        guards: state?.protection ?? {},
        link: {
          connected: now,
          lastSeenAt: device ? lastWordIn(silences, device.id, lastSeenAt) : lastSeenAt,
        },
      };
    },

    async changed(userId, only) {
      const watchers = await ctx.shares.audience(userId);
      const cutOff = await ctx.emergencies.cutOff(userId);
      const silences = await ctx.emergencies.silences(userId);
      const caller = await ctx.emergencies.caller(userId);
      const isSilent = caller?.isSilent ?? false;
      const isReplaced = isSilent && (await ctx.emergencies.isReplaced(userId));
      const isForCutOff = only !== undefined && [...only].some((id) => cutOff.has(id));
      const hasSos = (await ctx.emergencies.running(userId)) !== null;
      const now = ctx.clock.now();
      for (const subject of await ctx.access.memberships(userId)) {
        const current = (await compute([subject])).get(subject.id);
        if (!current) continue;
        const awake: string[] = [];
        const later: string[] = [];
        const others = watchers.filter((watcher) => watcher.subjectId === subject.id);
        const own: Sight = { view: 'precise', since: subject.joinedAt, blockedBy: null, secret: false };
        const { id } = subject;
        const themselves: { to: string; elsewhere: boolean }[] = caller
          ? [
              { to: onlyOn(id, caller.deviceId), elsewhere: false },
              { to: allBut(id, caller.deviceId), elsewhere: true },
            ]
          : [{ to: id, elsewhere: false }];
        const viewers = [
          ...themselves.map((one) => ({ ...one, viewer: subject, sight: own })),
          ...others.map(({ viewer, sightAt }) => {
            return { to: viewer.id, elsewhere: false, viewer, sight: sightAt(now) };
          }),
        ];
        for (const { viewer, sight, to, elsewhere } of viewers) {
          // Whose own app is off hears of nobody, except in an emergency.
          if (viewer.offSince && viewer.id !== subject.id && !hasSos) continue;
          // Their other devices hear of it together with whoever is left out, and never otherwise.
          const isCut = !isReplaced && (elsewhere ? isSilent : cutOff.has(viewer.id));
          if (only ? !only.has(viewer.id) && !(isCut && isForCutOff) : isCut) continue;
          const knowsLess =
            elsewhere || silences.some(({ knowers }) => viewer.id !== id && !knowers.has(viewer.id));
          const look = async () => (await presence.of(viewer, [subject])).get(id);
          const seen = knowsLess
            ? await (elsewhere ? askedElsewhere(userId, look) : look())
            : asSeen(
                current,
                subject,
                viewer,
                sight,
                hasSos && (await ctx.emergencies.known(viewer, [subject])).has(subject.id),
              );
          if (!seen) continue;
          const { lastSeenAt: _, ...rest } = seen;
          const summary = JSON.stringify(rest);
          const key = `${to}:${id}`;
          // What all their devices were told before one of them knew more than the others.
          const before = told.get(key) ?? (viewer.id === id ? told.get(`${id}:${id}`) : undefined);
          if (before?.summary === summary) continue;
          told.set(key, { state: seen.state, summary });
          ctx.ws.toMembers([to], {
            type: 'presence.changed',
            familyId: subject.familyId,
            data: { memberId: subject.id, presence: seen },
          });
          if (viewer.id === subject.id) continue;
          // A new state is worth waking a phone for; a new place or battery level is not. After a restart we do not
          // know what was told, and "all is well" about everybody would wake everybody.
          const list = (before?.state ?? 'ok') === seen.state ? later : awake;
          list.push(viewer.userId);
        }
        await ctx.deviceConfig.touch(awake);
        await ctx.deviceConfig.touch(later, { quiet: true });
      }
    },
  };
  return presence;
}
