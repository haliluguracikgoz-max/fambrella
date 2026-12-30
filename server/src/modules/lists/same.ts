import type { ListKind } from '../../db/schema/index.ts';
import type { Fields } from './merge.ts';

type Words = Pick<Fields, 'text' | 'amount' | 'assigneeId' | 'dueAt'>;
const DETAILS = ['amount', 'assigneeId', 'dueAt'] as const;

/**
 * Two people without internet both write "Süt": that is one thing to buy, unless one of them says something the other
 * contradicts. With things to do, a person or a day makes it another one: Can and Zeynep both tidy their rooms.
 */
export function isSame(kind: ListKind, a: Words, b: Words, lang: string): boolean {
  if (a.text.toLocaleLowerCase(lang) !== b.text.toLocaleLowerCase(lang)) return false;
  const isOpen = (field: keyof Words) => kind === 'shopping' && (a[field] === null || b[field] === null);
  return DETAILS.every((field) => a[field] === b[field] || isOpen(field));
}

/** What `other` says and `one` leaves open. */
export const missingIn = (one: Words, other: Words): Partial<Fields> =>
  Object.fromEntries(
    DETAILS.filter((field) => one[field] === null && other[field] !== null).map((field) => [
      field,
      other[field],
    ]),
  );
