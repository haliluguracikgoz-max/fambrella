/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** 30 minutes after its time and still not answered. */
    'med.missed': {
      doseId: string;
      medId: string;
      familyId: string;
      memberId: string;
      medName: string;
      dueAt: Date;
    };
    'med.taken': {
      doseId: string;
      medId: string;
      familyId: string;
      memberId: string;
      medName: string;
      /** It had been reported as missed before. */
      wasMissed: boolean;
      at: Date;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'med.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'dose.missed': { doseId: string; medId: string; name: string; dueAt: string };
    'dose.late': { doseId: string; medId: string; name: string; dueAt: string };
    'med.low': { medId: string; name: string; daysLeft: number };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'dose.missed': { memberId: string; doseIds: string[] };
    /** Taken after all: later, or on time by a phone that was offline. */
    'dose.taken': { memberId: string; doseIds: string[] };
    'med.low': { memberId: string; medIds: string[] };
    /** For whoever may not see the medicines: somebody does not answer, or it is over. */
    'member.silent': { memberId: string };
    /** Somebody else changed a medicine of this person. */
    'med.changed': { memberId: string; medId: string };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    /** All doses of one time are answered together. */
    'meds.answer': { doseIds: string[]; state: 'taken' | 'skipped' };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** What time does to somebody's medicines: missed, a new day, another time zone, an empty box. One per person. */
    'meds.clock': { memberId: string };
    /** Tells whoever believes it was missed that it was taken after all, once for all medicines of that time. */
    'meds.taken': { memberId: string; dueAt: number };
    'meds.stock': { memberId: string };
    /** What the person answered during a silent SOS counts for everybody as soon as nobody is left out any more. */
    'meds.held': { memberId: string };
  }
}
