import type { Duration } from './time.ts';

/** So long the others can still read by name who has deleted their account. */
export const FAREWELL: Duration = '7d';

/** What a person may ask for by law: all their data, or none of it left. `docs/FEATURES.md` lists what stays. */
export interface Privacy {
  /** Adds what this module knows about a person to the file they can download. */
  onExport(name: string, fn: (userId: string) => Promise<unknown>): void;
  /** Runs before the person is deleted, in the same transaction. Rows that hang on the user or member go by themselves. */
  onDelete(name: string, fn: (userId: string) => Promise<void>): void;
  export(userId: string): Promise<Record<string, unknown>>;
  delete(userId: string): Promise<void>;
}

export function createPrivacy(): Privacy {
  const exporters = new Map<string, (userId: string) => Promise<unknown>>();
  const deleters = new Map<string, (userId: string) => Promise<void>>();
  const add = <F>(all: Map<string, F>, name: string, fn: F) => {
    if (all.has(name)) throw new Error(`${name} was registered twice`);
    all.set(name, fn);
  };
  return {
    onExport: (name, fn) => add(exporters, name, fn),
    onDelete: (name, fn) => add(deleters, name, fn),
    async export(userId) {
      const file: Record<string, unknown> = {};
      for (const [name, fn] of exporters) file[name] = await fn(userId);
      return file;
    },
    async delete(userId) {
      for (const fn of deleters.values()) await fn(userId);
    },
  };
}
