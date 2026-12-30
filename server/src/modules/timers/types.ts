/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** Nobody pressed "İyiyim", the loud reminder included. */
    'timer.expired': {
      timerId: string;
      familyId: string;
      memberId: string;
      alertIds: string[];
      at: Date;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'timer.changed': { timerId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** Loud on the phone of the person until answered. */
    'timer.due': { timerId: string; okToken: string; graceSec: number };
  }
}
