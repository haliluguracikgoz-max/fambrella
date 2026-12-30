/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

type EventEntry = {
  eventId: string;
  title: string;
  kind: 'appointment' | 'birthday' | 'other';
  allDay: boolean;
  /** A moment, or a day when it is all day. */
  startsAt: string;
};

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'calendar.changed': { eventId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'event.added': EventEntry;
    'event.changed': EventEntry;
    'event.removed': EventEntry;
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'event.added': { eventId: string };
    'event.changed': { eventId: string };
    'event.removed': { eventId: string };
  }
}
