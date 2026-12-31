import type { LocPoint } from '../../core/shapes.ts';
import type { SosKind, SosReason } from '../../db/schema/index.ts';
import type { Neutral } from './words.ts';

/** How long after the alarm. */
export type Round = '60s' | '180s' | '10m';

/** What this module announces and adds to the shared lists. Other modules listen, so do not rename. */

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
      kind: SosKind;
      at: Date;
      /** The others who know of a silent one: nobody else may notice anything. Null: everybody knows. */
      knownBy: string[] | null;
    };
    /** It is over in these families; an admin can end it in one of them alone. */
    'sos.ended': {
      sosId: string;
      userId: string;
      members: { familyId: string; memberId: string }[];
      reason: SosReason;
      at: Date;
      knownBy: string[] | null;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** `memberId` is the person in danger. */
    'sos.changed': { id: string; memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'sos.started': { sosId: string; kind: SosKind; place: string | null };
    'sos.ended': { sosId: string; kind: SosKind; reason: SosReason; endedBy: string | null };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    'sos.seen': { sosId: string };
    'sos.coming': { sosId: string };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** Ten seconds after everybody was told: say who has been reached. */
    'sos.report': { sosId: string };
    /** Whoever has not reacted is told once more. */
    'sos.again': { sosId: string; round?: Round };
    'sos.expire': { sosId: string };
    'sos.mail': { sosId: string; about: 'start' | 'loud' | 'end' };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'sos.start': {
      sosId: string;
      name: string;
      /** Null for a silent one: no call button. */
      phone: string | null;
      kind: SosKind;
      /** Whoever is close to the person sees it without a sound, and before unlocking only the `neutral` words. */
      quiet: boolean;
      neutral?: Neutral;
      point: LocPoint | null;
      /** Where that is, in the words of the receiver: "Okul", "Evden 1,2 km". */
      place: string | null;
      startedAt: Date;
      /** Which alarm this is: a receipt says to which one it belongs. */
      alertedAt: Date;
      comingToken: string;
      seenToken: string;
    };
    /** `endedBy` is null when it ran out. */
    'sos.end': {
      sosId: string;
      reason: SosReason;
      endedBy: string | null;
      /** As in `sos.start`. */
      quiet?: true;
      neutral?: Neutral;
    };
    /** For the person in danger: an admin ended it in one family, and it goes on in another. */
    'sos.endedHere': { sosId: string };
  }
}
