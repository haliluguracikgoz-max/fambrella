import { z } from 'zod';
import { RINGERS } from '../db/schema/devices.ts';
import { PLACE_KINDS } from '../db/schema/places.ts';
import type { Member } from './access.ts';
import type { Ctx } from './ctx.ts';
import type { Phone } from './phones.ts';
import { Battery, Id, Time } from './shapes.ts';
import type { View } from './sight.ts';

export const PRESENCE_STATES = ['ok', 'low_battery', 'unreachable', 'off', 'sos'] as const;

export const Presence = z.object({
  state: z.enum(PRESENCE_STATES),
  lastSeenAt: Time.nullable(),
  battery: Battery.nullable(),
  ringer: z.enum(RINGERS).nullable(),
  /** Only for somebody who may see the exact position. */
  place: z.object({ id: Id, name: z.string(), kind: z.enum(PLACE_KINDS), since: Time }).nullable(),
});
export type Presence = z.output<typeof Presence>;

/** What a module knows about members that core does not. */
export interface PresencePart {
  /** An SOS is running. */
  sos?: boolean;
  place?: NonNullable<Presence['place']>;
  /** From which battery level on it counts as low. */
  lowBatteryPct?: number;
}

/** The one place that works out how a member is. */
export interface PresenceService {
  /** Adds knowledge, by member id. Called often, so answer for all members with one query. */
  contribute(name: string, fn: (members: Member[]) => Promise<Map<string, PresencePart>>): void;
  /** By member id, as the viewer may see it. */
  of(viewer: Member, subjects: Member[]): Promise<Map<string, Presence>>;
  /** Something about this person may have changed. Tells the family only if it really did. */
  changed(userId: string): Promise<void>;
}

const LOW_BATTERY_PCT = 15;

function combine(phone: Phone | undefined, parts: PresencePart[]): Presence {
  const state = phone?.state ?? null;
  const battery =
    state?.batteryPct == null ? null : { pct: state.batteryPct, charging: state.batteryCharging ?? false };
  const low = parts.find((part) => part.lowBatteryPct !== undefined)?.lowBatteryPct ?? LOW_BATTERY_PCT;
  return {
    state: parts.some((part) => part.sos)
      ? 'sos'
      : state?.poweredOffAt
        ? 'off'
        : state?.unreachableSince
          ? 'unreachable'
          : battery && !battery.charging && battery.pct <= low
            ? 'low_battery'
            : 'ok',
    lastSeenAt: state?.lastSeenAt ?? null,
    battery,
    ringer: state?.ringer ?? null,
    place: parts.find((part) => part.place)?.place ?? null,
  };
}

const asSeen = (presence: Presence, view: View): Presence =>
  view === 'precise' ? presence : { ...presence, place: null };

export function createPresence(ctx: Ctx): PresenceService {
  const contributors = new Map<string, (members: Member[]) => Promise<Map<string, PresencePart>>>();
  /** What the family was last told, without the time the phone was heard. */
  const told = new Map<string, { state: Presence['state']; summary: string }>();

  const compute = async (members: Member[]): Promise<Map<string, Presence>> => {
    const phones = await ctx.phones.carried([...new Set(members.map((member) => member.userId))]);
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

  return {
    contribute(name, fn) {
      if (contributors.has(name)) throw new Error(`Presence already has a part ${name}`);
      contributors.set(name, fn);
    },

    async of(viewer, subjects) {
      const presences = await compute(subjects);
      const sights = await ctx.shares.sights(viewer, subjects);
      return new Map(
        [...presences].map(([id, presence]) => [id, asSeen(presence, sights.get(id)?.view ?? 'none')]),
      );
    },

    async changed(userId) {
      const members = await ctx.access.memberships(userId);
      const presences = await compute(members);
      const now = ctx.clock.now();
      const watchers = await ctx.shares.audience(userId);
      for (const member of members) {
        const presence = presences.get(member.id);
        if (!presence) continue;
        const { lastSeenAt: _, ...rest } = presence;
        const summary = JSON.stringify(rest);
        const before = told.get(member.id);
        if (before?.summary === summary) continue;
        told.set(member.id, { state: presence.state, summary });

        // A new state is worth waking the others' phones for; a new place or battery level is not. After a restart
        // we do not know what they were told, and "all is well" for everybody would wake everybody.
        const others = watchers.filter((watcher) => watcher.subjectId === member.id);
        const quiet = (before?.state ?? 'ok') === presence.state;
        await ctx.deviceConfig.touch(
          others.map((watcher) => watcher.viewer.userId),
          { quiet },
        );
        const tell = (memberId: string, view: View) =>
          ctx.ws.toMembers([memberId], {
            type: 'presence.changed',
            familyId: member.familyId,
            data: { memberId: member.id, presence: asSeen(presence, view) },
          });
        tell(member.id, 'precise');
        for (const watcher of others) tell(watcher.viewer.id, watcher.sightAt(now).view);
      }
    },
  };
}
