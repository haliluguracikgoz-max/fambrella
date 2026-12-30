/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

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
    'place.changed': { placeId: string };
    'place.event': { memberId: string; placeId: string; kind: 'arrive' | 'leave' };
  }
}
