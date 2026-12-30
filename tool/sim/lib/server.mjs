// The real server with a database of its own, so that nobody else on this PC notices when its clock moves.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT as DATABASE_PORT, start as startDatabase } from '../../pg.mjs';
import { ms, sleep } from './time.mjs';

const FOLDER = fileURLToPath(new URL('../../../server', import.meta.url));
const CHECKOUT = basename(fileURLToPath(new URL('../../..', import.meta.url)));

export async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

/** Windows knows no polite way to end a program from outside, it would be gone at once. So the server gets a message. */
const POLITE = process.platform === 'win32' ? ['--import', `data:text/javascript,process.once('message', (signal) => {
  process.disconnect();
  process.emit(signal);
})`] : [];

const answers = async (api) => (await fetch(`${api}/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null))?.ok;

/** For testers of the shops (core.md, "Review accounts"). The real codes stand only in the server's own settings. */
export const REVIEWERS = {
  play: { email: 'play@review.fambrella.online', code: '204816' },
  buy: { email: 'play-buy@review.fambrella.online', code: '316408' },
};

/**
 * Starts it and comes back when it answers: `{ api, log, stop(), database, pid }`. `log` holds what it wrote, line by line.
 * Every purpose has a database of its own in every checkout. With `fresh` it begins empty, otherwise it keeps what it had.
 */
export async function startServer({ purpose, fresh = false, port, env = {} }) {
  await startDatabase();
  const database = `sim_${CHECKOUT}_${purpose}`.toLowerCase().replace(/\W/g, '_');
  port ??= await freePort();
  const api = `http://127.0.0.1:${port}`;
  if (await answers(api)) throw new Error(`Another server is running on port ${port} already`);
  const settings = {
    ...process.env,
    APP_ENV: 'development',
    HOST: '0.0.0.0', // a phone in the emulator or in the same Wi-Fi reaches it too
    PORT: String(port),
    API_URL: api,
    DATABASE_URL: `postgres://fambrella@127.0.0.1:${DATABASE_PORT}/${database}`,
    MEDIA_DIR: join(tmpdir(), `${database}-media`),
    CLIENT_IP_HEADER: 'x-real-ip', // every virtual phone names its own address
    MAIL_REPLY_TO: 'fambrella@example.com', // that is us: reports come here
    MAIL_DAILY_LIMIT: '1000000',
    MAIL_MONTHLY_LIMIT: '1000000',
    REVIEW_ACCOUNTS: `${REVIEWERS.play.email}:${REVIEWERS.play.code},${REVIEWERS.buy.email}:${REVIEWERS.buy.code}:ended`,
    LOG_LEVEL: 'info',
    ...env,
  };

  const tables = spawn(process.execPath, ['scripts/db.ts', fresh ? 'reset' : 'push'], {
    cwd: FOLDER, env: settings, stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true,
  });
  const [failed] = await once(tables, 'exit');
  if (failed) throw new Error(`The tables of ${database} could not be made`);

  const log = [];
  const child = spawn(process.execPath, [...POLITE, 'src/main.ts'], {
    cwd: FOLDER, env: settings, stdio: ['ignore', 'pipe', 'pipe', ...(POLITE.length ? ['ipc'] : [])], windowsHide: true,
  });
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      log.push(...lines.filter(Boolean));
    });
  }

  const stop = async () => {
    if (child.exitCode !== null || child.signalCode) return;
    if (child.connected) child.send('SIGTERM');
    else child.kill('SIGTERM');
    await once(child, 'exit');
  };
  process.once('exit', () => child.kill());

  const end = Date.now() + ms('90 s'); // on a PC where others test too it takes a while
  while (!(await answers(api))) {
    if (child.exitCode !== null) throw new Error(`The server did not start:\n${log.slice(-15).join('\n')}`);
    if (Date.now() > end) {
      await stop();
      throw new Error(`The server did not answer within 90 s:\n${log.slice(-15).join('\n')}`);
    }
    await sleep(100);
  }
  return { api, log, stop, database, pid: child.pid };
}
