/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    'mood.set': { familyId: string; memberId: string; day: string; level: number };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'mood.low': { familyId: string; memberId: string; day: string };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** The day is the name of a mood, as in `/moods/:day`. */
    'mood.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'mood.set': { day: string; level: number; note: string | null };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'mood.low': { memberId: string; day: string };
  }
}
