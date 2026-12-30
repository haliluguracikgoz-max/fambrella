/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    'person.timezone': { userId: string; timezone: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** Somebody entered something about this person's health. May we keep it? */
    'health.ask': Record<never, never>;
    /** What the person said, for whoever entered it. */
    'health.answer': { memberId: string; given: boolean };
    /** Somebody else changed the health card. */
    'health.changed': { memberId: string };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'health.changed': { id: string; memberId: string };
  }
}
