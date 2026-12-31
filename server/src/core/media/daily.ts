import type { MediaRow } from '../../db/schema/index.ts';
import { plus, type Duration } from '../time.ts';

export interface Amount {
  files: number;
  bytes: number;
}
export type Sent = Pick<MediaRow, 'kind' | 'size' | 'createdAt'>;
/** How much of the day is kept free for a kind, as long as somebody has not sent that much of it. */
export type KeptFree = ReadonlyMap<string, Amount>;

export const DAY: Duration = '24h';
/** What one person may send within 24 hours, or a single account could fill the disk in a few days. */
export const PER_DAY: Amount = { files: 200, bytes: 500 * 1024 * 1024 };

const sum = (sent: Sent[]): Amount => ({
  files: sent.length,
  bytes: sent.reduce((all, { size }) => all + size, 0),
});

function fits(sent: Sent[], file: Pick<Sent, 'kind' | 'size'>, keptFree: KeptFree): boolean {
  const used = sum(sent);
  const free = { ...PER_DAY };
  for (const [kind, kept] of keptFree) {
    if (kind === file.kind) continue;
    const had = sum(sent.filter((one) => one.kind === kind));
    free.files -= Math.max(0, kept.files - had.files);
    free.bytes -= Math.max(0, kept.bytes - had.bytes);
  }
  return used.files + 1 <= free.files && used.bytes + file.size <= free.bytes;
}

/** From when on there is room for this file. Null: now. `sent`: of the last 24 hours, oldest first. */
export function roomFrom(sent: Sent[], file: Pick<Sent, 'kind' | 'size'>, keptFree: KeptFree): Date | null {
  if (fits(sent, file, keptFree)) return null;
  const last = sent.findIndex((_, index) => fits(sent.slice(index + 1), file, keptFree));
  const oldest = sent[last];
  if (!oldest) throw new Error('A single file is larger than what a day allows');
  return plus(oldest.createdAt, DAY);
}
