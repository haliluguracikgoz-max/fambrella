import type { PlaceKind } from '../../db/schema/index.ts';

/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** Somebody arrived at a place or left it. */
    'place.event': {
      eventId: string;
      familyId: string;
      memberId: string;
      placeId: string;
      placeName: string;
      kind: 'arrive' | 'leave';
      at: Date;
      /** The members who may know, because they were allowed to see the exact position at that moment. */
      visibleTo: string[];
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'place.changed': { id: string };
    'place.event': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'place.added': PlaceEntry;
    'place.arrived': PlaceEntry;
    'place.left': PlaceEntry;
  }
}
export type PlaceEntry = { placeId: string; name: string; kind: PlaceKind };

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'place.event': { placeId: string; memberId: string; kind: 'arrive' | 'leave' };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** Somebody has been inside a place for a while and nothing more was heard: they have arrived. */
    'place.settle': { familyId: string; memberId: string; placeId: string };
  }
}
