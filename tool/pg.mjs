// Local PostgreSQL for development and tests, from the `embedded-postgres` binaries.
//
//   node tool/pg.mjs start    installs it on first use, starts it if it is not running
//   node tool/pg.mjs status   exit code 0 when it answers
//   node tool/pg.mjs stop
//
// It runs detached and is shared by every worktree on this PC. Nothing runs from node_modules,
// so `npm ci` is never blocked by a running database.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const VERSION = '18.7.0-beta.19';
const INTEGRITY = {
  'windows-x64': 'sha512-kDpdkqevQukNc6SLj4X0C97RaDFz2OM5JhxDiDXoAv5R9+AdYZjdNED56aZPuE0z46cCTchna++RBnQph5i7gQ==',
  'linux-x64': 'sha512-AtioykrKVZ5N+LNJWnxt1GW3p7yol7/s5nfcvnIpYR6jlCk+c3hHyHgc2c4tK5yeXC/+0uS1Wt53giu22C2yOA==',
  'darwin-arm64': 'sha512-cUehAUPzwxweDYLrzYDvAQSV7Ie9+19RbT7m+jhOCQoykjjWFInPu0FB+58k/nlyQ8xIkjEzFg/OTMQg4wgRdw==',
};

export const PORT = Number(process.env.FB_PG_PORT ?? 54329);
export const USER = 'fambrella';
const windows = process.platform === 'win32';
const root = process.env.FB_PG_DIR ?? (windows ? 'C:\\src\\fb-build\\pg' : join(homedir(), '.cache', 'fambrella-pg'));
const dist = join(root, 'dist');
const data = join(root, 'data');
const log = join(root, 'server.log');

const SETTINGS = `
# Fambrella: a throw-away server for one PC, fast rather than crash-safe.
listen_addresses = '127.0.0.1'
max_connections = 300
shared_buffers = 128MB
fsync = off
synchronous_commit = off
full_page_writes = off
wal_level = minimal
max_wal_senders = 0
max_wal_size = 512MB
timezone = 'UTC'
log_timezone = 'UTC'
log_min_messages = warning
`;

function platformName() {
  const name = `${windows ? 'windows' : process.platform}-${process.arch}`;
  if (!INTEGRITY[name]) throw new Error(`No PostgreSQL binaries are pinned for ${name}.`);
  return name;
}

function answers(timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port: PORT });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, ...options });
  if (result.status !== 0) {
    const reason = result.error?.message ?? `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    throw new Error(`${command} failed: ${reason}`);
  }
  return result.stdout;
}

/** Installs the pinned binaries once. The lockfile names npmjs.org, so npm uses whatever registry this PC is set to. */
function install() {
  const name = `@embedded-postgres/${platformName()}`;
  const home = join(dist, 'node_modules', ...name.split('/'));
  if (!existsSync(join(home, 'package.json'))) {
    console.log(`Installing PostgreSQL ${VERSION} into ${dist}`);
    mkdirSync(dist, { recursive: true });
    const manifest = { name: 'fambrella-local-postgres', version: '1.0.0', private: true, dependencies: { [name]: VERSION } };
    const file = `${name.split('/')[1]}-${VERSION}.tgz`;
    const lock = {
      name: manifest.name,
      version: manifest.version,
      lockfileVersion: 3,
      requires: true,
      packages: {
        '': manifest,
        [`node_modules/${name}`]: {
          version: VERSION,
          resolved: `https://registry.npmjs.org/${name}/-/${file}`,
          integrity: INTEGRITY[platformName()],
        },
      },
    };
    writeFileSync(join(dist, 'package.json'), JSON.stringify(manifest, null, 2));
    writeFileSync(join(dist, 'package-lock.json'), JSON.stringify(lock, null, 2));
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dist, shell: windows });
    const links = join(home, 'scripts', 'hydrate-symlinks.js');
    if (!windows && existsSync(links)) run(process.execPath, [links], { cwd: home });
  }
  return import(pathToFileURL(join(home, 'dist', 'index.js')).href);
}

function initialise(initdb) {
  if (existsSync(join(data, 'PG_VERSION'))) return;
  rmSync(data, { recursive: true, force: true });
  run(initdb, [
    `--pgdata=${data}`,
    `--username=${USER}`,
    '--auth=trust',
    '--encoding=UTF8',
    '--locale=C',
    '--locale-provider=builtin',
    '--builtin-locale=C.UTF-8',
    '--no-sync',
  ]);
  appendFileSync(join(data, 'postgresql.conf'), SETTINGS);
}

export async function start() {
  if (await answers()) return 'already running';
  const { initdb, pg_ctl: pgCtl } = await install();
  initialise(initdb);
  const args = ['start', '-W', '-D', data, '-l', log, '-o', `-p ${PORT}`];
  spawn(pgCtl, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 120; i += 1) {
    if (await answers(250)) return 'started';
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const tail = existsSync(log) ? readFileSync(log, 'utf8').split('\n').slice(-15).join('\n') : '';
  throw new Error(`PostgreSQL did not start. Last lines of ${log}:\n${tail}`);
}

export async function stop() {
  if (!(await answers())) return 'not running';
  const { pg_ctl: pgCtl } = await install();
  run(pgCtl, ['stop', '-D', data, '-m', 'fast', '-w']);
  return 'stopped';
}

if (import.meta.main ?? process.argv[1]?.endsWith('pg.mjs')) {
  const command = process.argv[2];
  if (command === 'start') console.log(`PostgreSQL ${await start()} on 127.0.0.1:${PORT}`);
  else if (command === 'stop') console.log(`PostgreSQL ${await stop()}`);
  else if (command === 'status') {
    const up = await answers();
    console.log(up ? `PostgreSQL answers on 127.0.0.1:${PORT}` : 'PostgreSQL is not running');
    process.exitCode = up ? 0 : 1;
  } else {
    console.error('usage: node tool/pg.mjs start|status|stop');
    process.exitCode = 64;
  }
}
