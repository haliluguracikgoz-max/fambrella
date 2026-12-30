/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

interface TripOf {
  tripId: string;
  familyId: string;
  /** The traveller. */
  memberId: string;
  followerIds: string[];
  destName: string;
}

declare module '../../core/bus.ts' {
  interface BusEvents {
    'trip.arrived': TripOf & { at: Date };
    /** 15 minutes later than expected. `checkins` listens and asks the person whether they are OK. */
    'trip.late': TripOf & { dueAt: Date };
    /** Over without an arrival: ended by the traveller, because nobody follows any more, or by itself. */
    'trip.ended': TripOf & { at: Date; by: 'traveller' | 'nobody' | 'time' };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'trip.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'trip.started': { tripId: string; name: string };
    'trip.arrived': { tripId: string; name: string };
    'trip.ended': { tripId: string; name: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** For the followers. The same notification changes until the trip is over. */
    'trip.news': { tripId: string; memberId: string };
    /** For the traveller: who follows, and a button to end it. */
    'trip.own': { tripId: string };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    'trip.end': { tripId: string };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'trip.late': { tripId: string };
    'trip.expire': { tripId: string };
    /** Nothing was heard from the phone for a while. */
    'trip.silent': { tripId: string };
    /** They are at the destination and nothing more was heard: they have arrived. */
    'trip.settle': { tripId: string };
  }
}
