import type { LocPoint } from '../../core/shapes.ts';

/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** One SOS is live in every family of the person. */
    'sos.started': {
      sosId: string;
      userId: string;
      members: { familyId: string; memberId: string }[];
      kind: 'sos' | 'silent' | 'crash';
      at: Date;
    };
    'sos.ended': {
      sosId: string;
      userId: string;
      members: { familyId: string; memberId: string }[];
      reason: 'safe' | 'mistake' | 'helped';
      at: Date;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'sos.changed': { sosId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'sos.start': {
      sosId: string;
      name: string;
      phone: string | null;
      kind: 'sos' | 'silent' | 'crash';
      point: LocPoint | null;
      startedAt: Date;
      comingToken: string;
      seenToken: string;
    };
  }
}
