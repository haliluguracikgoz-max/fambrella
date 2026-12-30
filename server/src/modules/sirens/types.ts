/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'siren.changed': { sirenId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'siren.start': {
      sirenId: string;
      fromName: string;
      message: string | null;
      ringSec: number;
      answerToken: string;
    };
  }
}
