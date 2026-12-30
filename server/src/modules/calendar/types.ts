/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'calendar.changed': { eventId: string };
  }
}
