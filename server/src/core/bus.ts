import { setTimeout as sleep } from 'node:timers/promises';
import type { Background } from './background.ts';
import { isAway, type Database } from './db.ts';
import type { Logger } from './log.ts';

/**
 * Everything that is announced inside the server. Core adds its own in `core/events.ts`; a module adds its own in its
 * folder:
 *
 *   declare module '../../core/bus.ts' {
 *     interface BusEvents { 'place.event': { placeId: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface BusEvents {}
export type BusEvent = keyof BusEvents;

export interface Bus {
  on<K extends BusEvent>(event: K, listener: (payload: BusEvents[K]) => Promise<void> | void): void;
  /**
   * Tells every listener, after the surrounding transaction is stored. Resolves when all are done. A listener that
   * fails is logged and does not disturb the others or the sender, so anything that must happen is a job. If only the
   * database was away, it is told again in the background until it is back: it must not mind hearing the same twice.
   */
  emit<K extends BusEvent>(event: K, payload: BusEvents[K]): Promise<void>;
}

/** Seconds, together about ten minutes. By then Railway has started this server anew. */
const AGAIN_AFTER = [1, 2, 3, 5, 10, 10, 15, 15, ...Array.from({ length: 18 }, () => 30)];

export function createBus(ctx: {
  database: Pick<Database, 'afterCommit'>;
  background: Background;
  log: Logger;
}): Bus {
  const { database, background, log } = ctx;
  const listeners = new Map<string, ((payload: never) => Promise<void> | void)[]>();
  return {
    on(event, listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    emit(event, payload) {
      /** Whether it is worth telling this one again. */
      const tell = async (listener: (payload: never) => Promise<void> | void): Promise<boolean> => {
        try {
          await listener(payload as never);
          return false;
        } catch (error) {
          log.error({ err: error, event }, 'a bus listener failed');
          return isAway(error);
        }
      };
      const tellAgain = async (listener: (payload: never) => Promise<void> | void) => {
        for (const seconds of AGAIN_AFTER) {
          await sleep(seconds * 1000);
          if (!(await tell(listener))) return;
        }
      };
      return database.afterCommit(async () => {
        for (const listener of listeners.get(event) ?? []) {
          if (await tell(listener)) background.add(tellAgain(listener));
        }
      });
    },
  };
}
