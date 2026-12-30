/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** "Yardım lazım", from a question or without one. */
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
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'checkin.changed': { checkinId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** Level 2 uses the alarm channel and the full screen. */
    'checkin.ask': { checkinId: string; level: 1 | 2; okToken: string; helpToken: string };
  }
}
