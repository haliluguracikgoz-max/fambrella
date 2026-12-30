/** What this module adds to the lists of core. `address`: of the account whose family it is about. */

declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** What somebody wrote to Tom. `text` is null for a voice message. */
    'review.word': { address: string; conversationId: string; messageId: string; text: string | null };
    /** Tom presses this button of a notification. */
    'review.press': { address: string; token: string };
    /** Tom's SOS has lasted long enough. */
    'review.safe': { address: string; sosId: string };
    /** Tom's next step on the way. */
    'review.walk': { address: string; to: 'home' | 'library'; step: number };
    /** Is anybody still there? */
    'review.rest': { address: string };
    /** Nobody has been there for hours: the family is put back as it was. */
    'review.renew': { address: string };
    /** The numbers somebody typed on this phone are forgotten. */
    'review.forget': { deviceId: string; userId: string };
  }
}
