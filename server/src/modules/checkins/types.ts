import type { CheckinKind } from '../../db/schema/index.ts';

/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** The server asked by itself, or a question that was open already is now about this trip as well. */
    'checkin.asked': { checkinId: string; familyId: string; memberId: string; tripId: string | null };
    /** "Yardım lazım". */
    'checkin.help': {
      checkinId: string | null;
      familyId: string;
      memberId: string;
      note: string | null;
      at: Date;
    };
    'checkin.answered': {
      checkinId: string;
      familyId: string;
      memberId: string;
      answer: 'ok' | 'help';
      at: Date;
    };
    /** A question is over, however it ended. `memberId` is who was asked. */
    'checkin.over': { checkinId: string; familyId: string; memberId: string };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'checkin.step': { checkinId: string };
    'checkin.expire': { checkinId: string };
    /** They got to where they were going, but during a silent SOS this must not be said yet. */
    'checkin.arrived': { tripId: string; at: string };
  }
}

declare module '../../core/alarms.ts' {
  interface AlarmPayloads {
    'checkin.unanswered': { checkinId: string };
    /** The last step, which rings. */
    'checkin.last': { checkinId: string };
    'checkin.help': { checkinId: string; first: string[] };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    'checkin.ok': { checkinId: string };
    'checkin.help': { checkinId: string };
    /** Somebody else has talked to the person: "Konuştum, iyi". */
    'checkin.settle': { checkinId: string };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** `memberId` is who was asked. */
    'checkin.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    /** `checkinId` is null for an "İyiyim" nobody asked for. */
    'checkin.ok': { checkinId: string | null; note: string | null };
    'checkin.help': { checkinId: string; note: string | null };
    'checkin.unanswered': { checkinId: string; kind: CheckinKind; reachable: boolean };
    /** Somebody else closed it. The whole family sees who, so that nobody can silence a question unnoticed. */
    'checkin.settled': { checkinId: string; kind: CheckinKind; reachable: boolean };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** To the person who is asked. Level 2 uses the alarm channel and the full screen. */
    'checkin.ask': { checkinId: string; level: 1 | 2; okToken: string; helpToken: string };
    'checkin.unanswered': { checkinId: string; memberId: string };
    'checkin.help': { checkinId: string; memberId: string };
    /** To whoever asked and whoever was told: it is over. */
    'checkin.over': { checkinId: string; memberId: string };
    /** "İyiyim" without a question. */
    'checkin.ok': { memberId: string };
  }
}
