import type { LocPoint } from '../../core/shapes.ts';

/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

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

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'timer.due': { timerId: string };
    /** `at`: when it was planned. */
    'timer.alert': { timerId: string; at: string };
    'timer.over': { timerId: string };
  }
}

declare module '../../core/alarms.ts' {
  interface AlarmPayloads {
    'timer.alert': { timerId: string };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    'timer.ok': { timerId: string };
    /** `endsAt`: the end the person saw, so that pressing twice does not add twice. */
    'timer.more': { timerId: string; endsAt: string };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** `memberId` is whose timer it is. */
    'timer.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    /** The note is null for whoever was told because the chosen people could not be reached. */
    'timer.alerted': { timerId: string; note: string | null };
    'timer.done': { timerId: string; note: string | null };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** Loud on the phone of the person until answered. `people` hear of it after `graceSec`. */
    'timer.due': { timerId: string; okToken: string; graceSec: number; people: string[] };
    /** To the chosen people. In a wider circle `point` and `place` are null. */
    'timer.alert': {
      timerId: string;
      memberId: string;
      name: string;
      phone: string | null;
      point: LocPoint | null;
      place: string | null;
      startedAt: Date;
    };
    /** It is over, or has a new end. To the person themselves only when nobody would hear of it any more. */
    'timer.over': { timerId: string; memberId: string };
    /** To the person: it goes on, but who hears of it is not as they have chosen, because somebody left the family. */
    'timer.who': { timerId: string };
  }
}
