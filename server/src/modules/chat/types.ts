/** What this module announces. TypeScript merges it into the lists of core. */

import type { Message } from './shapes.ts';

declare module '../../core/bus.ts' {
  interface BusEvents {
    /** Somebody wrote a message, told once. The conversation of the family has the id of the family. */
    'chat.sent': {
      familyId: string;
      conversationId: string;
      messageId: string;
      /** The member who wrote it. */
      fromId: string;
      /** Null for a voice message. */
      text: string | null;
      at: Date;
    };
  }
}

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** The message itself, so that it appears without another request. It comes again when it was deleted. */
    'chat.message': { message: Message };
    /** This member has everything up to these moments. */
    'chat.status': {
      conversationId: string;
      memberId: string;
      deliveredUpTo: Date | null;
      readUpTo: Date | null;
    };
    'chat.typing': { conversationId: string; memberId: string };
  }
}

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** `unread` says how many messages wait there, this one included. Left out when nothing is shown. */
    'chat.message': { conversationId: string; messageId: string; unread?: number };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    /** `messageId` is the newest message the person had in front of them. */
    'chat.reply': { conversationId: string; messageId: string };
    'chat.read': { conversationId: string; messageId: string };
  }
}
