import type { Plan } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import type { ReceiptState } from './link/protocol.ts';
import type { LocPoint } from './shapes.ts';

/** What core announces on the bus. Modules declare their own events in their own folders. */
declare module './bus.ts' {
  interface BusEvents {
    /** New positions of a person were stored. */
    'location.received': {
      userId: string;
      deviceId: string;
      /** The person in each of their families. */
      members: Member[];
      /** In order of time. `visibleTo`: the members who may see this exact point. */
      points: (LocPoint & { visibleTo: string[] })[];
      /** False when newer ones were already known: right for history, wrong for "where are they now". */
      current: boolean;
      /** The position of an edge that was crossed: `device.geofence` follows at once. */
      ofCrossing: boolean;
    };
    /** The phone's system saw somebody cross the edge of a place. Only from the device whose positions count. */
    'device.geofence': {
      userId: string;
      deviceId: string;
      placeId: string;
      kind: 'enter' | 'exit';
      at: Date;
      point: LocPoint | null;
    };
    /** One of `REVIEW_ACCOUNTS` has just signed in. The answer waits until everybody who listens is done. */
    'review.signedIn': { userId: string; plus: boolean };
    /** A sign of life of the main device, like the events below unless they say otherwise. */
    'device.heartbeat': {
      userId: string;
      deviceId: string;
      at: Date;
      battery: { pct: number; charging: boolean } | null;
      lastActivityAt: Date | null;
    };
    /** The person did something, on any of their devices. */
    'device.activity': {
      userId: string;
      deviceId: string;
      at: Date;
      kind: 'unlock' | 'motion' | 'app' | 'answer';
    };
    'device.powerOff': {
      userId: string;
      deviceId: string;
      at: Date;
      battery: { pct: number; charging: boolean } | null;
    };
    /** The person stopped the protection or started it again. */
    'device.paused': { userId: string; deviceId: string; at: Date; paused: boolean };
    /**
     * Nothing was heard for 45 minutes, although the phone was neither switched off nor stopped, or the person was
     * signed out of the last device they had. `seenBy`: the members for whom it is like that, null for everybody.
     * During a silent SOS it comes for those who were left out: tell nobody else, with `evenFrozen: true`.
     */
    'device.unreachable': { userId: string; deviceId: string; lastSeenAt: Date; seenBy: string[] | null };
    /** Heard again after `device.unreachable` or `device.powerOff`. `seenBy` as there. */
    'device.back': { userId: string; deviceId: string; at: Date; seenBy: string[] | null };
    /**
     * A silent SOS begins, and these members, in all families of the person, hear nothing of them until it is over.
     * Once more for somebody who comes into a family meanwhile: `at` is always when it began.
     */
    'silence.began': { userId: string; memberIds: string[]; at: Date };
    /**
     * A silent SOS is over or became loud, and these members, in all families of the person, hear of them again. What
     * they missed since `from` may be told to them now, but as if it had happened at `at`: for them the phone has only
     * just found its connection again. Where it is they do not know before its first position.
     */
    'silence.over': { userId: string; memberIds: string[]; from: Date; at: Date };
    /** A phone confirmed something about an envelope. Each state is announced once. */
    'link.receipt': {
      envelopeId: string;
      type: string;
      /** Of its notification. */
      tag: string | null;
      data: Record<string, unknown>;
      state: ReceiptState;
      at: Date;
      userId: string;
      deviceId: string;
      /** It came from the person's main device. */
      main: boolean;
      familyId: string | null;
      /** The member who received it. */
      memberId: string | null;
    };
    /** The person is in another time zone now: their day, their hours and their times of day have moved. */
    'person.timezone': { userId: string; timezone: string };
    'member.joined': { familyId: string; memberId: string; userId: string };
    /**
     * Left or was removed. The row still exists with status `left`. `gone`: the account or the whole family is being
     * deleted, so write nothing down about it.
     */
    'member.left': { familyId: string; memberId: string; userId: string; gone: boolean };
    /** These members see more or less of each other than before. */
    'share.changed': { familyId: string; memberIds: string[] };
    'family.planChanged': { familyId: string; plan: Plan };
    /** Somebody has the app in front of them on this device. */
    'screen.opened': { userId: string; deviceId: string };
    /** Somebody is typing. Whether they are in this conversation is for the chat to check. */
    'screen.typing': { userId: string; conversationId: string };
  }
}
