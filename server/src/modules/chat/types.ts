/** What this module announces. TypeScript merges it into the lists of core. */

import type { Message } from './shapes.ts';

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
    'chat.message': { conversationId: string; messageId: string };
  }
}

declare module '../../core/actions.ts' {
  interface ActionPayloads {
    /** `messageId` is the newest message the person had in front of them. */
    'chat.reply': { conversationId: string; messageId: string };
    'chat.read': { conversationId: string; messageId: string };
  }
}
