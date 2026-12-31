// The real server with a database of its own, so that nobody else on this PC notices when its clock moves.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT as DATABASE_PORT, start as startDatabase } from '../../pg.mjs';
import { ms, sleep } from './time.mjs';

const pg = createRequire(new URL('../../../server/package.json', import.meta.url))('pg');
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

/**
 * Windows knows no polite way to end a program from outside, it would be gone at once. So the server gets a message.
 * While it is still starting nobody listens to the signal, and it simply ends.
 */
const POLITE = process.platform === 'win32' ? ['--import', `data:text/javascript,process.once('message', (signal) => {
  process.disconnect();
  if (!process.emit(signal)) process.exit();
})`] : [];

const answers = async (api) => (await fetch(`${api}/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null))?.ok;

/** For testers of the shops (core.md, "Review accounts"). The real codes stand only in the server's own settings. */
export const REVIEWERS = {
  play: { email: 'play@review.fambrella.online', code: '204816' },
  buy: { email: 'play-buy@review.fambrella.online', code: '316408' },
};

async function askDatabases(work) {
  const client = new pg.Client({ connectionString: `postgres://fambrella@127.0.0.1:${DATABASE_PORT}/postgres` });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** A database can only be copied while nobody uses it. */
const copyDatabase = (from, to) => askDatabases(async (client) => {
  await client.query(`drop database if exists "${to}" with (force)`);
  if (from) await client.query(`create database "${to}" template "${from}"`);
});

/**
 * Two servers on one database have two clocks, and the one that is ahead does the work of the other too early. So a
 * second run in the same checkout is told to wait. A server that has just ended needs a moment to let go.
 */
const isFree = (database) => askDatabases(async (client) => {
  for (let tries = 0; tries < 50; tries++) {
    const { rows } = await client.query('select 1 from pg_stat_activity where datname = $1 limit 1', [database]);
    if (!rows.length) return true;
    await sleep(100);
  }
  return false;
});

/**
 * Starts it and comes back when it answers. `log` holds what it wrote, line by line, also before a restart. Every purpose
 * has a database and files of its own in every checkout. With `fresh` it begins empty, otherwise it keeps what it had.
 *
 *   restart(meanwhile)     a new version goes online, or something happens to the database while it is away
 *   backup(), putBack()    the database is lost, and an old copy takes its place; the files stay as they are
 *   script(name, …)        what we do ourselves on the server: `script('reports', 'remove', id, '--yes')`; what it printed
 *   files()                all files it keeps: `[{ name, size }]`
 */
export async function startServer({ purpose, fresh = false, port, env = {} }) {
  await startDatabase();
  const database = `sim_${CHECKOUT}_${purpose}`.toLowerCase().replace(/\W/g, '_');
  const folder = join(tmpdir(), `${database}-media`);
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
    MEDIA_DIR: folder,
    CLIENT_IP_HEADER: 'x-real-ip', // every virtual phone names its own address
    MAIL_REPLY_TO: 'fambrella@example.com', // that is us: reports come here
    MAIL_DAILY_LIMIT: '1000000',
    MAIL_MONTHLY_LIMIT: '1000000',
    REVIEW_ACCOUNTS: `${REVIEWERS.play.email}:${REVIEWERS.play.code},${REVIEWERS.buy.email}:${REVIEWERS.buy.code}:ended`,
    LOG_LEVEL: 'info',
    ...env,
  };
  const log = [];
  let child;

  /** Runs one of the server's own scripts with its settings, and gives what it wrote. */
  const script = async (name, ...args) => {
    const running = spawn(process.execPath, [`scripts/${name}.ts`, ...args], {
      cwd: FOLDER, env: settings, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let [said, wrong] = ['', ''];
    running.stdout.setEncoding('utf8').on('data', (text) => (said += text));
    running.stderr.setEncoding('utf8').on('data', (text) => (wrong += text));
    const [failed] = await once(running, 'close');
    if (failed) throw new Error(`scripts/${name}.ts ${args.join(' ')} failed:\n${wrong.slice(-2000) || said.slice(-2000)}`);
    return said;
  };

  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode) return;
    if (child.connected) child.send('SIGTERM');
    else child.kill('SIGTERM');
    const patience = setTimeout(() => child.kill('SIGKILL'), ms('30 s'));
    await once(child, 'exit');
    clearTimeout(patience);
  };

  const start = async () => {
    const mine = spawn(process.execPath, [...POLITE, 'src/main.ts'], {
      cwd: FOLDER, env: settings, stdio: ['ignore', 'pipe', 'pipe', ...(POLITE.length ? ['ipc'] : [])], windowsHide: true,
    });
    child = mine;
    for (const stream of [mine.stdout, mine.stderr]) {
      let rest = '';
      stream.setEncoding('utf8').on('data', (text) => {
        const lines = (rest + text).split('\n');
        rest = lines.pop();
        log.push(...lines.filter(Boolean));
      });
    }
    const end = Date.now() + ms('3 min'); // on a PC where others test too it takes a while
    while (!(await answers(api))) {
      if (mine.exitCode !== null) throw new Error(`The server did not start:\n${log.slice(-15).join('\n')}`);
      if (Date.now() > end) {
        await stop();
        throw new Error(`The server did not answer within 3 min:\n${log.slice(-15).join('\n')}`);
      }
      await sleep(100);
    }
  };

  const restart = async (meanwhile) => {
    await stop();
    await meanwhile?.();
    await start();
  };

  if (fresh && !(await isFree(database))) throw new Error(`Another run in this checkout is using ${database}. Wait for it, or end its server.`);
  if (fresh) await rm(folder, { recursive: true, force: true });
  await script('db', fresh ? 'reset' : 'push');
  process.once('exit', () => child?.kill());
  await start();
  return {
    api, log, database, stop, restart, script,
    get pid() {
      return child.pid;
    },
    backup: () => restart(() => copyDatabase(database, `${database}_backup`)),
    putBack: () => restart(async () => {
      await copyDatabase(`${database}_backup`, database);
      await copyDatabase(null, `${database}_backup`);
    }),
    async files() {
      const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
      const paths = entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name));
      return Promise.all(paths.map(async (path) => ({ name: relative(folder, path).replaceAll('\\', '/'), size: (await stat(path)).size })));
    },
  };
}
