import { expect, test } from 'vitest';
import { plus, type Duration } from '../../core/time.ts';
import { north } from './testing.ts';
import { hasMoved, isNews } from './track.ts';

const NOW = new Date('2027-03-01T09:00:00Z');
const at = (metres: number, after: Duration, accuracy = 10) => ({
  ...north(metres),
  at: plus(NOW, after),
  accuracy,
});

test('what is worth telling everybody about where somebody is', () => {
  const shown = at(0, '0s');
  expect(isNews(null, shown)).toBe(true);
  // She has moved on.
  expect(isNews(shown, at(40, '8s'))).toBe(true);
  // The phone lies still and only seems to jump about.
  expect(isNews(shown, at(12, '8s'))).toBe(false);
  expect(isNews(shown, at(30, '8s', 80))).toBe(false);
  // A better fix of the same place, and a sign that she is still there.
  expect(isNews(at(0, '0s', 60), at(10, '8s', 12))).toBe(true);
  expect(isNews(shown, at(0, '60s'))).toBe(true);
  // Older than what everybody sees already: it had no connection for a while.
  expect(isNews(at(0, '20s'), at(500, '8s'))).toBe(false);
});

test('a rough position does not push away a good one for two minutes', () => {
  const shown = at(0, '0s', 8);
  const rough = (after: Duration) => at(900, after, 1200);
  expect(isNews(shown, rough('30s'))).toBe(false);
  expect(isNews(shown, rough('120s'))).toBe(true);
  // If nothing better is known, a rough one is better than none.
  expect(isNews(at(0, '0s', 900), at(1500, '30s', 1200))).toBe(true);
});

test('the way keeps only where she went', () => {
  expect(hasMoved(at(0, '0s'), at(16, '8s'))).toBe(true);
  expect(hasMoved(at(0, '0s'), at(14, '8s'))).toBe(false);
  expect(hasMoved(at(0, '0s'), at(40, '8s', 100))).toBe(false);
});
