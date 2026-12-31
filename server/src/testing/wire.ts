import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * What lies between a server and its database, for tests in which it breaks. The tests of the server get one with
 * `createKit({ wire: true })`, the real server of `tool/sim` with `startServer({ wire: true })`.
 */
export interface Wire {
  /** The same database, through this wire. */
  readonly url: string;
  /** Every connection breaks, and nobody can make a new one until `mend`: the database is switched off. */
  cut(): void;
  /** Nothing gets through any more and nobody is told: the machine with the database is gone without a word. */
  stick(): void;
  /** What stuck goes on, and new connections can be made. */
  mend(): void;
  /**
   * Waits for the end of the next transaction that says these words, and breaks then. `lost`: it never got to the
   * database. `unheard`: it is stored, but the server does not learn that. `stored`: the server knows, and what it
   * wants to do next does not get through any more. Resolves when it has happened; the wire is cut from then on.
   */
  cutAt(moment: Moment, words: string): Promise<void>;
  close(): void;
}
export type Moment = 'lost' | 'unheard' | 'stored';

/** The whole messages at the beginning of what a client has sent, and the rest. The very first one has no letter. */
function split(data: Buffer, isFirst: boolean): { messages: Buffer[]; rest: Buffer } {
  const messages: Buffer[] = [];
  let start = 0;
  let letter = isFirst ? 0 : 1;
  while (data.length >= start + letter + 4) {
    const end = start + letter + data.readUInt32BE(start + letter);
    if (data.length < end) break;
    messages.push(data.subarray(start, end));
    start = end;
    letter = 1;
  }
  return { messages, rest: data.subarray(start) };
}

const isQuery = (message: Buffer, text: string) => message.toString('latin1', 5) === `${text}\0`;

export async function openWire(databaseUrl: string): Promise<Wire> {
  const target = new URL(databaseUrl);
  const pairs = new Set<readonly [Socket, Socket]>();
  let state: 'open' | 'cut' | 'stuck' = 'open';
  let trap: { moment: Moment; words: string; sprung: () => void } | null = null;

  const cut = () => {
    state = 'cut';
    for (const pair of pairs) for (const socket of pair) socket.destroy();
  };

  const server = createServer((client) => {
    if (state === 'cut') return void client.destroy();
    const database = connect(Number(target.port), target.hostname);
    const pair = [client, database] as const;
    pairs.add(pair);
    let early: Buffer = Buffer.alloc(0);
    let isFirst = true;
    /** Whether the transaction that runs now has said the words. */
    let hasSaidIt = false;
    /** What to do with the answer to its end. */
    let atAnswer: Moment | null = null;

    client.on('data', (data) => {
      const { messages, rest } = split(Buffer.concat([early, data]), isFirst);
      early = rest;
      for (const message of messages) {
        if (!isFirst && isQuery(message, 'begin')) hasSaidIt = false;
        if (trap && message.includes(trap.words)) hasSaidIt = true;
        if (trap && hasSaidIt && !isFirst && isQuery(message, 'commit')) {
          const { moment, sprung } = trap;
          trap = null;
          if (moment === 'lost') {
            cut();
            return sprung();
          }
          atAnswer = moment;
          database.once('close', sprung);
        }
        isFirst = false;
        database.write(message);
      }
    });
    database.on('data', (data) => {
      if (atAnswer === 'unheard') return cut();
      if (atAnswer !== 'stored') return void client.write(data);
      // First the answer, then the end.
      client.write(data, () => cut());
    });
    for (const [one, other] of [pair, pair.toReversed()] as [Socket, Socket][]) {
      one.setNoDelay();
      one.on('error', () => other.destroy());
      one.on('close', () => {
        pairs.delete(pair);
        other.destroy();
      });
    }
    if (state === 'stuck') for (const socket of pair) socket.pause();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = new URL(databaseUrl);
  url.port = String((server.address() as AddressInfo).port);

  return {
    url: url.href,
    cut,
    stick() {
      state = 'stuck';
      for (const pair of pairs) for (const socket of pair) socket.pause();
    },
    mend() {
      state = 'open';
      for (const pair of pairs) for (const socket of pair) socket.resume();
    },
    cutAt: (moment, words) =>
      new Promise((sprung) => {
        trap = { moment, words, sprung };
      }),
    close() {
      cut();
      server.close();
    },
  };
}
