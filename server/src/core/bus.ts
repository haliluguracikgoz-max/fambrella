import type { Database } from './db.ts';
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
   * fails is logged and does not disturb the others or the sender, so anything that must happen is a job.
   */
  emit<K extends BusEvent>(event: K, payload: BusEvents[K]): Promise<void>;
}

export function createBus(database: Pick<Database, 'afterCommit'>, log: Logger): Bus {
  const listeners = new Map<string, ((payload: never) => Promise<void> | void)[]>();
  return {
    on(event, listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    emit(event, payload) {
      return database.afterCommit(async () => {
        for (const listener of listeners.get(event) ?? []) {
          try {
            await listener(payload as never);
          } catch (error) {
            log.error({ err: error, event }, 'a bus listener failed');
          }
        }
      });
    },
  };
}
