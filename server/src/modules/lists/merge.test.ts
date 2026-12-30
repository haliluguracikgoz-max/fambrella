import { describe, expect, test } from 'vitest';
import { changedAt, isOff, merge, type Change, type Item } from './merge.ts';

const START = Date.parse('2027-03-01T09:00:00.000Z');
/** `minute(5)` is five minutes past nine. */
const minute = (n: number) => new Date(START + n * 60_000);

const AYSE = 'a';
const MEHMET = 'm';
const ZEYNEP = 'z';

const milk = (): Item =>
  merge(
    { text: '', amount: null, assigneeId: null, dueAt: null, done: false, position: 1, stamps: {} },
    { at: minute(0), by: AYSE, set: { text: 'Süt' } },
  );

const ayse = (n: number, change: Omit<Change, 'at' | 'by'>): Change => ({
  at: minute(n),
  by: AYSE,
  ...change,
});
const mehmet = (n: number, change: Omit<Change, 'at' | 'by'>): Change => ({
  at: minute(n),
  by: MEHMET,
  ...change,
});
const zeynep = (n: number, change: Omit<Change, 'at' | 'by'>): Change => ({
  at: minute(n),
  by: ZEYNEP,
  ...change,
});

function* ordersOf<T>(all: T[]): Generator<T[]> {
  if (all.length < 2) yield all;
  for (const [i, first] of all.entries()) {
    if (all.length < 2) return;
    for (const rest of ordersOf(all.toSpliced(i, 1))) yield [first, ...rest];
  }
}

/** Lets the changes arrive in every order, some of them twice, and gives back the one result there may be. */
function settle(changes: Change[]): Item {
  const results = [...ordersOf(changes)].flatMap((order) => [
    order.reduce(merge, milk()),
    [...order, ...order.slice(0, 2)].reduce(merge, milk()),
  ]);
  const [first] = results;
  if (!first) throw new Error('No result');
  for (const result of results) expect(result).toEqual(first);
  return first;
}

describe('two people without internet change the same item', () => {
  test('different things: both stay', () => {
    const item = settle([ayse(5, { set: { amount: '2 lt' } }), mehmet(3, { set: { assigneeId: ZEYNEP } })]);
    expect(item).toMatchObject({ text: 'Süt', amount: '2 lt', assigneeId: ZEYNEP });
  });

  test('the same thing: the last word counts, however late the other one arrives', () => {
    const item = settle([
      ayse(5, { set: { amount: '2 lt' } }),
      mehmet(8, { set: { amount: '3 lt' } }),
      zeynep(6, { set: { amount: null } }),
    ]);
    expect(item.amount).toBe('3 lt');
  });

  test('in the same moment: everybody still sees the same', () => {
    const item = settle([
      ayse(5, { set: { amount: '2 lt', position: 7 } }),
      mehmet(5, { set: { amount: '3 lt' } }),
      ayse(5, { set: { position: 4 } }),
    ]);
    expect(item).toMatchObject({ amount: '3 lt', position: 7 });
  });

  test('a longer mess: any order gives the same list', () => {
    const item = settle([
      ayse(5, { set: { text: 'Süt, yarım yağlı' } }),
      mehmet(4, { set: { text: 'Yulaf sütü', amount: '1' } }),
      zeynep(9, { set: { done: true } }),
      mehmet(7, { set: { done: false, position: 3 } }),
      ayse(8, { off: 'cleared' }),
    ]);
    expect(item).toMatchObject({ text: 'Süt, yarım yağlı', amount: '1', done: true, position: 3 });
    expect(isOff(item)).toBe(false);
  });
});

describe('taking something off the list', () => {
  test('it is gone, also when an older change arrives afterwards', () => {
    expect(isOff(settle([ayse(5, { off: 'removed' }), mehmet(4, { set: { amount: '3 lt' } })]))).toBe(true);
  });

  test('a later change brings it back: somebody still needs it', () => {
    const item = settle([ayse(5, { off: 'removed' }), mehmet(6, { set: { amount: '3 lt' } })]);
    expect(isOff(item)).toBe(false);
    expect(item.amount).toBe('3 lt');
  });

  test('dragging it is not a wish', () => {
    expect(isOff(settle([ayse(5, { off: 'removed' }), mehmet(6, { set: { position: 9 } })]))).toBe(true);
  });

  test('adding it again brings it back, repeating the first request does not', () => {
    const added: Change = ayse(0, { set: { text: 'Süt' } });
    expect(isOff(settle([added, ayse(5, { off: 'removed' })]))).toBe(true);
    expect(isOff(settle([added, ayse(5, { off: 'removed' }), ayse(6, { set: { text: 'Süt' } })]))).toBe(
      false,
    );
  });
});

describe('clearing what is ticked', () => {
  const ticked = zeynep(2, { set: { done: true } });

  test('a ticked item goes', () => {
    expect(isOff(settle([ticked, ayse(5, { off: 'cleared' })]))).toBe(true);
  });

  test('one that somebody unticked meanwhile stays', () => {
    expect(isOff(settle([ticked, ayse(5, { off: 'cleared' }), mehmet(4, { set: { done: false } })]))).toBe(
      false,
    );
  });

  test('unticking it later brings it back, and ticking it again does not hide it', () => {
    const back = [ticked, ayse(5, { off: 'cleared' }), mehmet(6, { set: { done: false } })];
    expect(isOff(settle(back))).toBe(false);
    expect(isOff(settle([...back, mehmet(7, { set: { done: true } })]))).toBe(false);
  });

  test('a new amount alone does not bring back what was bought', () => {
    expect(isOff(settle([ticked, ayse(5, { off: 'cleared' }), mehmet(6, { set: { amount: '3' } })]))).toBe(
      true,
    );
  });
});

test('the last word about anything tells a slow clock how late it is', () => {
  const item = settle([ayse(5, { set: { amount: '2 lt' } }), mehmet(8, { off: 'removed' })]);
  expect(changedAt(item)).toBe(minute(8).toISOString());
});
