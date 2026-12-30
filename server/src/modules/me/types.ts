/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** The position of the reader comes from another of their devices now, because somebody has chosen it. */
    'device.main': { deviceId: string };
  }
}
