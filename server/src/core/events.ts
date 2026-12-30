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
    };
    /** The phone's system saw somebody cross the edge of a place. */
    'device.geofence': {
      userId: string;
      deviceId: string;
      placeId: string;
      kind: 'enter' | 'exit';
      at: Date;
      point: LocPoint | null;
    };
    'device.heartbeat': {
      userId: string;
      deviceId: string;
      at: Date;
      battery: { pct: number; charging: boolean } | null;
      lastActivityAt: Date | null;
    };
    'device.activity': {
      userId: string;
      deviceId: string;
      at: Date;
      kind: 'unlock' | 'steps' | 'motion' | 'app' | 'answer';
    };
    'device.powerOff': {
      userId: string;
      deviceId: string;
      at: Date;
      battery: { pct: number; charging: boolean } | null;
    };
    /** Nothing was heard for 45 minutes, although the phone was not switched off. */
    'device.unreachable': { userId: string; deviceId: string; lastSeenAt: Date };
    /** Heard again after `device.unreachable` or `device.powerOff`. */
    'device.back': { userId: string; deviceId: string; at: Date };
    /** A phone confirmed something about an envelope. Each state is announced once. */
    'link.receipt': {
      envelopeId: string;
      type: string;
      data: Record<string, unknown>;
      state: ReceiptState;
      at: Date;
      userId: string;
      deviceId: string;
      familyId: string | null;
      /** The member who received it. */
      memberId: string | null;
    };
    'member.joined': { familyId: string; memberId: string; userId: string };
    /** Left or was removed. The row still exists with status `left`. */
    'member.left': { familyId: string; memberId: string; userId: string };
    /** These members see more or less of each other than before. */
    'share.changed': { familyId: string; memberIds: string[] };
    'family.planChanged': { familyId: string; plan: Plan };
    /** Somebody is typing. Whether they are in this conversation is for the chat to check. */
    'screen.typing': { userId: string; conversationId: string };
  }
}
