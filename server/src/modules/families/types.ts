/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
import type { Role } from '../../db/schema/index.ts';

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'member.joined': { name: string; role: Role };
    /** Removed when `actorId` is somebody else. */
    'member.left': { name: string; role: Role };
    'member.role': { role: Role };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'member.joined': { memberId: string };
    'member.left': { memberId: string };
    /** Somebody else has changed something about the reader. */
    'member.changed': { memberId: string };
  }
}
