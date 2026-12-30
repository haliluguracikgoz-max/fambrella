/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** Somebody has signed in to the account of the reader on one more device. */
    'device.added': { deviceId: string };
  }
}

declare module '../../core/actions.ts' {
  interface PersonActionPayloads {
    /** Signs that device out again. `signedInAt` is the sign-in the button was made for. */
    'device.signOut': { deviceId: string; signedInAt: string };
  }
}
