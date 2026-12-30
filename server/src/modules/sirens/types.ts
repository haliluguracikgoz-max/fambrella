/** What this module announces and adds to the shared lists. Other modules listen, so do not rename. */

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** `memberId` is the one who sounds it. */
    'siren.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'siren.rung': { sirenId: string; message: string | null; answered: boolean };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    'siren.answer': { sirenId: string };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** Ten seconds later: a phone that has said nothing cannot be reached. */
    'siren.settle': { sirenId: string };
    'siren.again': { sirenId: string; round: 2 | 3 };
    'siren.over': { sirenId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'siren.start': {
      sirenId: string;
      round: 1 | 2 | 3;
      fromName: string;
      message: string | null;
      ringSec: number;
      answerToken: string;
    };
    /** For the one who sounded it. */
    'siren.answered': { sirenId: string; memberId: string };
  }
}

export {};
