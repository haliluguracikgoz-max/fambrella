import type { Duration } from '../../core/time.ts';

/**
 * What stands in the family of the testers when they come. In English, because their instructions are, and without
 * anything about health and without a phone number: the app sends real messages in an SOS, and an invented number can
 * belong to somebody.
 */

export const FAMILY = 'Our family';
export const PLACES = { home: 'Home', library: 'Library' };
export const APPOINTMENT = {
  title: 'Dinner at Grandma’s',
  at: '18:30',
  lasts: '2h',
  remindMin: [60],
} as const;
export const SHOPPING = ['Milk', 'Bread', 'Tomatoes'];

/** The last one is news for whoever comes. */
export const TALK: { from: 'Kate' | 'Tom'; ago: Duration; text: string }[] = [
  { from: 'Tom', ago: '27h', text: 'I am leaving the library now.' },
  { from: 'Kate', ago: '26.9h', text: 'Can you bring milk?' },
  { from: 'Tom', ago: '26.8h', text: 'Sure, it is on the list already.' },
  { from: 'Kate', ago: '3h', text: 'Dinner at Grandma’s is in the calendar.' },
  { from: 'Tom', ago: '1m', text: 'Write SIREN, SOS, ASK or GO to me, and I do it 15 seconds later.' },
];
