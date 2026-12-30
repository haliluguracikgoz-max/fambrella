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
    'med.changed': { medId: string };
  }
}
