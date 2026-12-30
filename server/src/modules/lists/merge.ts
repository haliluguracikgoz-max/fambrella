/**
 * Several people change the same list, some of them without internet. Every change says when it was made, and for every
 * field the last word counts, however late it arrives. The outcome is the same in whatever order the changes come, and
 * a change that comes twice does nothing the second time.
 */

export interface Fields {
  text: string;
  amount: string | null;
  assigneeId: string | null;
  dueAt: string | null;
  done: boolean;
  position: number;
}
type Field = keyof Fields;
const FIELDS = ['text', 'amount', 'assigneeId', 'dueAt', 'done', 'position'] as const satisfies Field[];
/** To change one of these is to say that the item is needed. To drag it past another one is not. */
const WISHES = FIELDS.filter((field) => field !== 'position');

/** When something was said and by whom. ISO texts of moments compare like the moments. */
export interface Stamp {
  at: string;
  by: string;
}
/** A field nobody spoke about has no stamp and gives way to any change. */
export type Stamps = Partial<Record<Field | 'removed' | 'cleared', Stamp>>;

export interface Item extends Fields {
  stamps: Stamps;
}

export interface Change {
  at: Date;
  by: string;
  set?: Partial<Fields>;
  /** `removed` takes the item off the list, `cleared` only if it is ticked. */
  off?: 'removed' | 'cleared';
}

/** At the same moment the ids decide, and for the same person the values: any rule will do that everybody follows. */
function isLater(a: Stamp, b: Stamp | undefined, valueA: unknown = null, valueB: unknown = null): boolean {
  if (!b || a.at !== b.at) return !b || a.at > b.at;
  if (a.by !== b.by) return a.by > b.by;
  return JSON.stringify(valueA) > JSON.stringify(valueB);
}

export function merge(item: Item, { at, by, set = {}, off }: Change): Item {
  const stamp: Stamp = { at: at.toISOString(), by };
  const stamps = { ...item.stamps };
  const said = FIELDS.filter((field) => {
    const value = set[field];
    return value !== undefined && isLater(stamp, stamps[field], value, item[field]);
  });
  for (const field of said) stamps[field] = stamp;
  if (off && isLater(stamp, stamps[off])) stamps[off] = stamp;
  return { ...item, ...Object.fromEntries(said.map((field) => [field, set[field]])), stamps };
}

/**
 * Whether the item is off the list. Somebody who changes it after it was removed wants it back, even if they did not
 * know. A ticked item that was cleared comes back when it is unticked, and it never goes if it was unticked before.
 */
export function isOff({ done, stamps }: Item): boolean {
  const { removed, cleared } = stamps;
  const last = (field: Field) => stamps[field]?.at ?? '';
  if (removed && WISHES.every((field) => last(field) <= removed.at)) return true;
  return done && cleared !== undefined && last('done') <= cleared.at;
}

/** The last word about anything. A phone whose clock is behind makes its next change a little later than this. */
export const changedAt = ({ stamps }: Item): string =>
  Object.values(stamps).reduce((latest, { at }) => (at > latest ? at : latest), '');
