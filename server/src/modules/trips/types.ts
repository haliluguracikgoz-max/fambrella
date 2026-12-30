/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

/** The traveller, nobody was left to see it, or it was forgotten. */
export type TripEnd = 'traveller' | 'nobody' | 'time';

interface TripOf {
  tripId: string;
  familyId: string;
  /** The traveller. */
  memberId: string;
  /** Who sees the traveller until the arrival. */
  followerIds: string[];
  /** Null for a point on the map without a name. */
  destName: string | null;
}

declare module '../../core/bus.ts' {
  interface BusEvents {
    'trip.arrived': TripOf & { at: Date };
    /** 15 minutes later than expected. `checkins` listens and asks the person whether they are OK. */
    'trip.late': TripOf & { dueAt: Date };
    /** From `checkins`: the traveller, who is late, was asked whether they are OK. */
    'checkin.asked': { checkinId: string; familyId: string; memberId: string; tripId: string | null };
    /** Over without an arrival. */
    'trip.ended': TripOf & { at: Date; by: TripEnd };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'trip.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    /** `name` is null for a point on the map without one. */
    'trip.started': { tripId: string; name: string | null };
    'trip.arrived': { tripId: string; name: string | null };
    'trip.ended': { tripId: string; name: string | null; by: TripEnd };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** For whoever was chosen to see the trip. The same notification changes until it is over. */
    'trip.news': { tripId: string; memberId: string };
    /** For the traveller: who sees them, and a button to end it. */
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
