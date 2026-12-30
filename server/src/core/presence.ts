import { z } from 'zod';
import { GUARD_STATES, RINGERS } from '../db/schema/devices.ts';
import { PLACE_KINDS } from '../db/schema/places.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import { SILENT_AFTER, type Phone } from './phones.ts';
import { Battery, Id, Time } from './shapes.ts';
import type { Sight } from './sight.ts';
import { later, plus } from './time.ts';

export const PRESENCE_STATES = ['ok', 'low_battery', 'unreachable', 'off', 'paused', 'sos'] as const;

export const Presence = z.object({
  /** `paused`: the person stopped the protection. `sos` only for somebody who may know of it. */
  state: z.enum(PRESENCE_STATES),
  lastSeenAt: Time.nullable(),
  battery: Battery.nullable(),
  ringer: z.enum(RINGERS).nullable(),
  /** Only for somebody who may see the exact position, and `since` not from a time in which they could not. */
  place: z.object({ id: Id, name: z.string(), kind: z.enum(PLACE_KINDS), since: Time }).nullable(),
});
export type Presence = z.output<typeof Presence>;

/** "Koruma durumu" of the main device. */
export const ProtectionView = z.object({
  reportedAt: Time.nullable(),
  guards: z.record(z.string(), z.enum(GUARD_STATES)),
  link: z.object({ connected: z.boolean(), lastSeenAt: Time.nullable() }),
});
export type ProtectionView = z.output<typeof ProtectionView>;

/** What a module knows about members that core does not. */
export interface PresencePart {
  place?: NonNullable<Presence['place']>;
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

/** `phone` is missing when the person is signed in nowhere. */
function combine(phone: Phone | undefined, parts: PresencePart[]): Presence {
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
    lastSeenAt: state?.lastSeenAt ?? null,
    battery,
    ringer: state?.ringer ?? null,
    place: parts.find((part) => part.place)?.place ?? null,
  };
}

const asSeen = (presence: Presence, sight: Sight | undefined, sos: boolean): Presence => ({
  ...presence,
  state: sos ? 'sos' : presence.state,
  place:
    presence.place && sight?.view === 'precise'
      ? { ...presence.place, since: later(presence.place.since, sight.since) }
      : null,
});

/** What becomes of a state when nothing more is heard from the phone. */
export function asOutOfReach(presence: Presence, now: Date): Presence {
  const { state, lastSeenAt } = presence;
  const isSilent = lastSeenAt !== null && plus(lastSeenAt, SILENT_AFTER) <= now;
  return isSilent && (state === 'ok' || state === 'low_battery')
    ? { ...presence, state: 'unreachable' }
    : presence;
}

export function createPresence(ctx: Ctx): PresenceService {
  const contributors = new Map<string, (members: Member[]) => Promise<Map<string, PresencePart>>>();
  /** What each viewer was last told about each subject, without the time the phone was heard. */
  const told = new Map<string, { state: Presence['state']; summary: string }>();

  const compute = async (members: Member[]): Promise<Map<string, Presence>> => {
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

  /** Nor what a silent SOS kept from them. */
  const withoutSecrets = async (seen: Presence, viewer: Member, subject: Member): Promise<Presence> => {
    const { place } = seen;
    if (!place) return seen;
    return { ...seen, place: { ...place, since: await ctx.emergencies.thereSince(viewer, subject, place) } };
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
      const now = ctx.clock.now();
      const current = await compute(subjects);
      const seen = new Map<string, Presence>();
      for (const subject of subjects) {
        const { id } = subject;
        const snapshot = snapshots.get(id);
        const presence = snapshot ? asOutOfReach(snapshot.presence, now) : current.get(id);
        if (!presence) continue;
        seen.set(id, await withoutSecrets(asSeen(presence, sights.get(id), known.has(id)), viewer, subject));
      }
      return seen;
    },

    async protection(viewer, subject) {
      const snapshot = (await ctx.emergencies.snapshots(viewer, [subject])).get(subject.id);
      if (snapshot) {
        const { reportedAt, guards, link } = snapshot.protection;
        return { reportedAt, guards, link: { ...link, connected: false } };
      }
      const state = (await ctx.phones.main([subject.userId])).get(subject.userId)?.state;
      const { now, lastSeenAt } = await ctx.link.reachable(subject.userId);
      return {
        reportedAt: state?.protectionAt ?? null,
        guards: state?.protection ?? {},
        link: { connected: now, lastSeenAt },
      };
    },

    async changed(userId, only) {
      const watchers = await ctx.shares.audience(userId);
      const cutOff = await ctx.emergencies.cutOff(userId);
      const hasSos = (await ctx.emergencies.running(userId)) !== null;
      const now = ctx.clock.now();
      for (const subject of await ctx.access.memberships(userId)) {
        const current = (await compute([subject])).get(subject.id);
        if (!current) continue;
        const awake: string[] = [];
        const later: string[] = [];
        const others = watchers.filter((watcher) => watcher.subjectId === subject.id);
        const own: Sight = { view: 'precise', since: subject.joinedAt, blockedBy: null, secret: false };
        const viewers = [
          { viewer: subject, sight: own },
          ...others.map(({ viewer, sightAt }) => ({ viewer, sight: sightAt(now) })),
        ];
        for (const { viewer, sight } of viewers) {
          if (only ? !only.has(viewer.id) : cutOff.has(viewer.id)) continue;
          const seen = cutOff.has(viewer.id)
            ? (await presence.of(viewer, [subject])).get(subject.id)
            : await withoutSecrets(
                asSeen(
                  current,
                  sight,
                  hasSos && (await ctx.emergencies.known(viewer, [subject])).has(subject.id),
                ),
                viewer,
                subject,
              );
          if (!seen) continue;
          const { lastSeenAt: _, ...rest } = seen;
          const summary = JSON.stringify(rest);
          const key = `${viewer.id}:${subject.id}`;
          const before = told.get(key);
          if (before?.summary === summary) continue;
          told.set(key, { state: seen.state, summary });
          ctx.ws.toMembers([viewer.id], {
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
