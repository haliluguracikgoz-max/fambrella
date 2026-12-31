/** Kinds that exist only in the tests of core. */
export {};

declare module '../core/jobs.ts' {
  interface JobPayload {
    'test.step': { name: string };
    'test.waits': { name: string };
    'test.watch': { name: string };
    'test.other': { name: string };
    'test.slow': { name: string };
  }
}

declare module '../core/alarms.ts' {
  interface AlarmPayloads {
    'test.alarm': { name: string };
    'test.slow': { name: string };
  }
}

declare module '../core/actions.ts' {
  interface ActionPayloads {
    'test.press': { value: string };
    'sos.test': { value: string };
  }
  interface PersonActionPayloads {
    'test.undo': { value: string };
  }
}

declare module '../core/notify.ts' {
  interface NotificationTypes {
    'test.note': Record<string, unknown>;
    'sos.test': Record<string, unknown>;
  }
}

declare module '../core/feed.ts' {
  interface FeedTypes {
    'test.entry': { title: string };
  }
}
