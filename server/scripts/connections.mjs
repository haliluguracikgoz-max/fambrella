// What one more phone costs that only holds its connection, and how long all of them need to come back after a restart.
//
//   node scripts/connections.mjs        5,000 phones
//   node scripts/connections.mjs 500    fewer
//
// Meant for a machine that has nothing else to do: `bash tool/check.sh load`. The phones run in this process.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { PORT as DATABASE_PORT } from '../../tool/pg.mjs';
import { startServer } from '../../tool/sim/lib/server.mjs';
import { processOf } from '../../tool/sim/load/gauge.mjs';

const PHONES = Number(process.argv[2] ?? 5000);
/** After `bye: restart` a phone waits a random moment, and after a failure so many seconds (`docs/api/device.md`). */
const SPREAD = 20_000;
const BACK_OFF = [1, 2, 5, 10, 30, 60];
/** The least a phone may ask for. Real ones are asked every 4 to 8 minutes. */
const KEEPALIVE_SEC = 60;

const tokens = Array.from({ length: PHONES }, () => randomBytes(32).toString('base64url'));
const connected = new Set();
const asked = new Set();
const closed = new Map();
const waits = [];
const log = [];

const purpose = 'connections';
let server = await startServer({ purpose, fresh: true });
const port = Number(new URL(server.api).port);
const url = `${server.api.replace('http', 'ws')}/v1/device/ws`;
const allConnected = () => until(() => connected.size === PHONES, 'all of them are connected');
await moveIn(server.database);
await sleep(10_000);
const before = await processOf(server.pid);

for (const token of tokens) void live(token);
await allConnected();
const greeted = waits.toSorted((a, b) => a - b);
await until(() => asked.size === PHONES, 'every one of them was asked whether it is there');
const [quiet, from] = [await processOf(server.pid), performance.now()];
await sleep(KEEPALIVE_SEC * 1000);
const after = await processOf(server.pid);
const processors = (after.processor - quiet.processor) / ((performance.now() - from) / 1000);

const goodbye = performance.now();
await server.stop();
log.push(...server.log);
server = await startServer({ purpose, port });
const answered = performance.now();
await allConnected();
const back = performance.now();
await server.stop();
log.push(...server.log);

const at = (part) => `${greeted[Math.floor((greeted.length - 1) * part)].toFixed(0)} ms`;
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const errors = log.filter((line) => line.includes('"level":"error"'));
const rows = {
  'memory without them': `${before.memory.toFixed(0)} MB`,
  'memory with all of them': `${after.memory.toFixed(0)} MB`,
  'for each of them': `${(((after.memory - before.memory) * 1024) / PHONES).toFixed(1)} KB`,
  'processors used while they are only there': processors.toFixed(3),
  'until a phone was greeted, half under': at(0.5),
  'until a phone was greeted, 95 % under': at(0.95),
  'a new server answered after': seconds(answered - goodbye),
  'all of them were back after': seconds(back - goodbye),
  'how connections ended': [...closed].map(([code, count]) => `${count} × ${code}`).join(', '),
  'errors in the log': `${errors.length} ${errors[0]?.slice(0, 300) ?? ''}`,
};
process.stdout.write(`${PHONES} phones that only hold their connection\n`);
for (const [name, value] of Object.entries(rows)) process.stdout.write(`   ${name.padEnd(44)}${value}\n`);
process.exit(errors.length > 0 ? 1 : 0);

/** People who are in no family, each with one phone and a licence without an end. */
async function moveIn(database) {
  const client = new pg.Client({
    connectionString: `postgres://fambrella@127.0.0.1:${DATABASE_PORT}/${database}`,
  });
  await client.connect();
  const ids = tokens.map(() => randomUUID());
  await client.query(
    `insert into licences (id, trial_started_at, gives_access)
     select id, now(), true from unnest($1::uuid[]) as id`,
    [ids],
  );
  await client.query(
    `insert into users (id, email, lang, timezone, grid_secret, licence_id, created_at)
     select id, id || '@example.com', 'tr', 'Europe/Istanbul', id, id, now() from unnest($1::uuid[]) as id`,
    [ids],
  );
  await client.query(
    `insert into devices (id, user_id, install_id, kind, platform, model, os_version, app_version, token_hash, created_at, signed_in_at)
     select gen_random_uuid(), id, gen_random_uuid(), 'phone', 'android', 'Pixel 9', '16', '1.0.0', hash, now(), now()
     from unnest($1::uuid[], $2::text[]) as phone (id, hash)`,
    [ids, tokens.map((token) => createHash('sha256').update(token).digest('base64url'))],
  );
  await client.query('analyze');
  await client.end();
}

/** A phone connects, holds the connection, and comes back when it has ended. */
async function live(token) {
  let failures = 0;
  await sleep(Math.random() * SPREAD);
  while (true) {
    if (await hold(token)) {
      failures = 0;
      await sleep(Math.random() * SPREAD);
    } else {
      await sleep(BACK_OFF[Math.min(failures, BACK_OFF.length - 1)] * 1000);
      failures += 1;
    }
  }
}

/** One connection until its end. Returns whether the server had greeted the phone. */
function hold(token) {
  const began = performance.now();
  const socket = new WebSocket(url, { headers: { authorization: `Device ${token}` } });
  const say = (frame) => socket.send(JSON.stringify(frame));
  socket.addEventListener('open', () =>
    say({
      type: 'hello',
      v: 1,
      network: 'cellular',
      keepaliveSec: KEEPALIVE_SEC,
      configVersion: null,
      timezone: 'Europe/Istanbul',
      battery: { pct: 80, charging: false },
      protection: {},
    }),
  );
  socket.addEventListener('message', ({ data }) => {
    const { type } = JSON.parse(data);
    if (type === 'welcome') {
      waits.push(performance.now() - began);
      connected.add(token);
    }
    if (type === 'ping') {
      asked.add(token);
      say({ type: 'pong' });
    }
  });
  socket.addEventListener('error', () => {}); // 'close' follows
  return new Promise((done) => {
    socket.addEventListener('close', ({ code }) => {
      const greeted = connected.delete(token);
      if (greeted) closed.set(code, (closed.get(code) ?? 0) + 1);
      done(greeted);
    });
  });
}

async function until(isTrue, what) {
  const end = Date.now() + 5 * 60_000;
  while (!isTrue()) {
    if (Date.now() > end) throw new Error(`Not within five minutes: ${what}`);
    await sleep(200);
  }
}
