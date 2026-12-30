/** What this module adds to the shared lists. Nothing is imported: TypeScript merges it into the interfaces. */
export {};

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    'list.changed': { listId: string };
  }
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'lists.tell': { memberId: string };
  }
}

declare module '../../core/feed.ts' {
  interface FeedTypes {
    'list.done': { listId: string; title: string; count: number };
    'task.done': { listId: string; itemId: string; text: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    'list.assigned': { listId: string; itemIds: string[] };
  }
}
