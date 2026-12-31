import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import type { Db } from './db.ts';
import type { Logger } from './log.ts';

/**
 * What one server has to tell the other. Whoever keeps something in memory adds what the other must know:
 *
 *   declare module './neighbour.ts' {
 *     interface NeighbourNews { 'link.waiting': { deviceIds: string[] } }
 *   }
 */
export interface NeighbourNews {
  /** We could not listen for so long. Whatever may have been said then has to be looked up. */
  missed: { seconds: number };
}
export type NewsType = keyof NeighbourNews;

/**
 * While a new version starts, two servers run on one database for some seconds. Each knows only the phones and screens
 * that are connected to itself, so what one of them does would not arrive at those of the other: an SOS would wait until
 * the phone connects anew. They talk through the database (`NOTIFY`), and only while both are there.
 */
export interface Neighbour {
  isThere(): boolean;
  /** False while the connection on which we listen is broken: the database is away, or was until a moment ago. */
  hears(): boolean;
  /**
   * Inside a transaction the other one hears it when that is stored. Does nothing while there is no other. False when
   * it is too long for this way.
   */
  tell<T extends NewsType>(type: T, news: NeighbourNews[T]): Promise<boolean>;
  on<T extends NewsType>(type: T, listener: (news: NeighbourNews[T]) => Promise<void> | void): void;
}

export interface NeighbourServer extends Neighbour {
  /**
   * Before the first phone comes: resolves as soon as the other one knows of us, or when there seems to be none. While
   * the database is away nobody can know, and it goes on trying.
   */
  start(): Promise<void>;
  /** Called whenever the last other one has gone, whether it said so or just fell silent. */
  onGone(listener: () => Promise<void>): void;
  stop(): Promise<void>;
}

export interface Pace {
  /** So long we wait for an answer after the start. */
  answerMs: number;
  /** So often we say that we are still there. */
  sayMs: number;
  /** Whoever has said nothing for so long is gone. */
  goneMs: number;
}

const PACE: Pace = { answerMs: 1000, sayMs: 2000, goneMs: 10_000 };
const CHANNEL = 'servers';
/** PostgreSQL takes less than 8000 bytes. */
const MAX_BYTES = 7900;

interface Message {
  from: string;
  type: string;
  news: unknown;
}

export function createNeighbour(ctx: { db: Db; url: string; log: Logger }, pace = PACE): NeighbourServer {
  const { db, log } = ctx;
  const me = randomUUID();
  const others = new Map<string, number>();
  const listeners = new Map<string, ((news: never) => Promise<void> | void)[]>();
  const goneListeners: (() => Promise<void>)[] = [];
  let state: 'before' | 'running' | 'over' = 'before';
  /** The connection on which we listen; null while there is none. */
  let ear: pg.Client | null = null;
  /** When we last had one, or began to look for one. */
  let deafSince = 0;
  let answered = () => {};
  let timer: NodeJS.Timeout | undefined;

  const isRunning = () => state === 'running';
  /** What we did not hear we cannot know, so without an ear there may be somebody. */
  const isThere = () => isRunning() && (others.size > 0 || ear === null);

  const say = async (type: string, news: unknown = {}): Promise<boolean> => {
    const text = JSON.stringify({ from: me, type, news } satisfies Message);
    if (Buffer.byteLength(text) > MAX_BYTES) return false;
    await db.execute(sql`select pg_notify(${CHANNEL}, ${text})`);
    return true;
  };
  const sayQuietly = (type: string) =>
    say(type).catch((error: unknown) => log.warn({ err: error, type }, 'the other server could not be told'));

  const call = async (type: string, news: unknown) => {
    for (const listener of listeners.get(type) ?? []) {
      try {
        await listener(news as never);
      } catch (error) {
        log.error({ err: error, type }, 'news of the other server could not be used');
      }
    }
  };

  const forget = async (id: string) => {
    if (!others.delete(id) || others.size > 0) return;
    log.info({}, 'the other server is gone');
    for (const listener of goneListeners) {
      await listener().catch((error: unknown) =>
        log.error({ err: error }, 'what the other server left behind could not be taken over'),
      );
    }
  };

  const hear = async (text: string) => {
    const { from, type, news } = JSON.parse(text) as Message;
    if (from === me || state === 'over') return;
    if (type === 'gone') return forget(from);
    const isNew = !others.has(from);
    others.set(from, performance.now());
    if (isNew) {
      log.info({}, 'another server runs beside this one');
      await sayQuietly('here');
      answered();
    }
    if (type !== 'here') await call(type, news);
  };

  /** False when there is no way at the moment. */
  const listen = async (): Promise<boolean> => {
    const client = new pg.Client({
      connectionString: ctx.url,
      // Nothing is said on it for hours. So Linux asks after ten seconds, and knows 10 later that the other end is gone.
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    client.on('error', (error) =>
      log.warn({ err: error }, 'the connection for news of the other server broke'),
    );
    client.on('notification', ({ payload = '' }) => void hear(payload));
    client.on('end', () => {
      if (ear !== client) return;
      ear = null;
      deafSince = performance.now();
      void listenAgain();
    });
    try {
      await client.connect();
      await client.query(`listen ${CHANNEL}`);
    } catch (error) {
      log.warn({ err: error }, 'no news of another server possible');
      return false;
    }
    if (isRunning()) ear = client;
    else await client.end();
    return true;
  };
  const listenAgain = async (): Promise<void> => {
    do {
      await sleep(1000, undefined, { ref: false });
      if (!isRunning()) return;
    } while (!(await listen()));
    if (!isRunning()) return;
    await sayQuietly('here');
    await call('missed', { seconds: (performance.now() - deafSince) / 1000 });
  };

  const tick = () => {
    if (others.size === 0) return;
    void sayQuietly('here');
    const silentSince = performance.now() - pace.goneMs;
    for (const [id, heardAt] of others) if (heardAt < silentSince) void forget(id);
  };

  return {
    isThere,
    hears: () => !isRunning() || ear !== null,
    async tell(type, news) {
      return !isThere() || say(type, news);
    },
    on(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    onGone(listener) {
      goneListeners.push(listener);
    },
    async start() {
      if (state !== 'before') return;
      state = 'running';
      deafSince = performance.now();
      timer = setInterval(tick, pace.sayMs);
      timer.unref();
      const answer = new Promise<void>((resolve) => {
        answered = resolve;
      });
      if (!(await listen())) await listenAgain();
      if (!isRunning()) return;
      await sayQuietly('here');
      await Promise.race([answer, sleep(pace.answerMs)]);
    },
    async stop() {
      if (!isRunning()) return;
      clearInterval(timer);
      state = 'over';
      await sayQuietly('gone');
      await ear?.end();
    },
  };
}
