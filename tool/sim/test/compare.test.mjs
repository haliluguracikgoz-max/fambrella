import assert from 'node:assert/strict';
import test from 'node:test';
import { differences } from '../accept/compare.mjs';

const at = (seconds) => new Date(Date.UTC(2027, 2, 1, 11, 0, seconds)).toISOString();

test('two families that did the same a moment apart look the same', () => {
  const one = { items: [{ at: at(0), text: '14:59 itibarıyla ulaşılamıyor', note: '5 dk önce', since: 1_800_000_000, pct: 18 }] };
  const two = { items: [{ at: at(41), text: '15:00 itibarıyla ulaşılamıyor', note: '6 dk önce', since: 1_800_000_030, pct: 18 }] };
  assert.deepEqual(differences(one, two), []);
});

test('what was before the story began may be further apart', () => {
  const [one, two] = [{ joinedAt: at(0) }, { joinedAt: at(200) }];
  assert.deepEqual(differences(one, two, { start: Date.parse(at(201)) }), []);
  assert.equal(differences(one, two, { start: Date.parse(at(100)) }).length, 1);
});

test('everything else is a difference, and says where it is', () => {
  assert.deepEqual(differences({ a: { b: 1 } }, { a: { b: 2 } }), ['a › b: 1 ≠ 2']);
  assert.equal(differences({ at: at(0) }, { at: at(91) }).length, 1);
  assert.equal(differences({ reachedAt: at(0) }, { reachedAt: at(240) }).length, 0);
  assert.equal(differences({ reachedAt: at(0) }, { reachedAt: null }).length, 1);
  assert.equal(differences({ text: '14:00' }, { text: '14:05' }).length, 1);
  assert.deepEqual(differences([{ type: 'a' }], [{ type: 'a' }, { type: 'b' }], {}, 'live'), ['live: [a] ≠ [a, b]']);
  assert.deepEqual(differences({ place: null }, { place: 'Okul' }), ['place: null ≠ "Okul"']);
  assert.deepEqual(differences({}, { extra: true }), ['extra: nothing ≠ true']);
});
