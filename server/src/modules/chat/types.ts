/** What this module announces. Other modules may already listen, so do not rename; add what is missing. */

export {};

declare module '../../core/ws.ts' {
  interface ScreenEvents {
    /** The message itself, so that it appears without another request. */
    'chat.message': { message: Record<string, unknown> };
    'chat.read': { conversationId: string; memberId: string; messageId: string };
    'chat.typing': { conversationId: string; memberId: string };
  }
}
