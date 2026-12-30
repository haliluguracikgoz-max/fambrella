/** Work that nobody waits for, so that a shutdown and the tests still can. */
export interface Background {
  add(work: Promise<unknown>): void;
  /** Resolves when nothing is running any more, also nothing that was started meanwhile. */
  idle(): Promise<void>;
}

export function createBackground(onError: (error: unknown) => void): Background {
  const running = new Set<Promise<unknown>>();
  return {
    add(work) {
      const tracked = work.catch(onError).finally(() => running.delete(tracked));
      running.add(tracked);
    },
    async idle() {
      while (running.size > 0) await Promise.all(running);
    },
  };
}
