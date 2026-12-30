import { z } from 'zod';

/** Addresses are compared and stored in lower case. Both sides of the "Turkish i" stay apart, as mail servers see them. */
export const EmailAddress = z
  .string()
  .trim()
  .max(254)
  .transform((text) => text.normalize('NFC').toLowerCase())
  .pipe(z.email());

/** Addresses without a mailbox, for those who test the app for a shop. Nobody is ever sent anything there. */
export const isReviewAddress = (email: string): boolean => email.endsWith('@review.fambrella.online');
