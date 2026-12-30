import type { LocPoint } from '../../core/shapes.ts';

/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

declare module '../../core/bus.ts' {
  interface BusEvents {
    /**
     * Somebody is in danger. One SOS runs in every family of the person. It comes once more, with the same id and
     * `kind: 'sos'`, when a silent one is made loud.
     */
    'sos.started': {
      sosId: string;
      userId: string;
      /** The person in each of their families. */
      members: { familyId: string; memberId: string }[];
      kind: 'sos' | 'silent' | 'crash';
      at: Date;
      /** Member ids. The others who know of a silent one: nobody else may notice anything. Null: everybody knows. */
      knownBy: string[] | null;
    };
    /** It is over in these families; an admin can end it in one of them alone. `expired`: nobody did for 12 hours. */
    'sos.ended': {
      sosId: string;
      userId: string;
      members: { familyId: string; memberId: string }[];
      reason: 'safe' | 'mistake' | 'helped' | 'expired';
      at: Date;
      knownBy: string[] | null;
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
