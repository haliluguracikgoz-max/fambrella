import type { PhoneNews } from '../../db/schema/index.ts';

/** What this module announces and adds to the shared lists. */

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** Looks after one member: whether they are quiet, and what is to be said about their phone. */
    'safety.look': { memberId: string; familyId: string };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** The safety settings of a member are different now. For themselves and the admins. */
    'safety.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'phone.off': { pct: number | null };
    'phone.on': { pct: number | null };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'safety.battery': { memberId: string; pct: number };
    /** `back`: it is connected again, or the protection is on again. */
    'safety.phone': { memberId: string; news: PhoneNews | 'back' };
    /** An admin changed one's safety settings. */
    'safety.settings': { memberId: string };
    /** Somebody tries out whether messages reach their own phone. */
    'safety.test': Record<string, never>;
  }
}
