/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    'trip.arrived': {
      tripId: string;
      familyId: string;
      memberId: string;
      followerIds: string[];
      destName: string;
      at: Date;
    };
    /** 15 minutes later than expected. `checkins` listens and asks the person whether they are OK. */
    'trip.late': {
      tripId: string;
      familyId: string;
      memberId: string;
      followerIds: string[];
      destName: string;
      dueAt: Date;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'trip.changed': { tripId: string };
  }
}
