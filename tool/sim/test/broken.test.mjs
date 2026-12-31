// The real server and its database, which goes away and comes back. Every phone hangs on this one process, so nothing that
// breaks around it may end it. The tests of the server itself cannot see that: there an error ends no process.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openWire } from '../../../server/src/testing/wire.ts';
import { PORT, start as startDatabase } from '../../pg.mjs';
import { Run } from '../lib/people.mjs';
import { freePort, startServer } from '../lib/server.mjs';
import { sleep } from '../lib/time.mjs';

let wire;
let server;
let run;
before(async () => {
  await startDatabase();
  wire = await openWire(`postgres://fambrella@127.0.0.1:${PORT}/sim_broken_test`);
  server = await startServer({ purpose: 'broken', fresh: true, env: { DATABASE_URL: wire.url } });
  run = new Run({ api: server.api });
  await run.world.meet();
});
after(async () => {
  run?.end();
  wire?.mend();
  await server?.stop();
  wire?.close();
});

const health = async (api) => (await fetch(`${api}/health`).catch(() => null))?.status ?? null;
const lives = () => {
  try {
    return process.kill(server.pid, 0);
  } catch {
    return false;
  }
};

it('lives on when the database breaks off in the middle of its work, and an SOS right after that arrives', async () => {
  const { ayse, mehmet, can } = await run.household({ ayse: 'owner', mehmet: 'adult', can: 'child' });
  let isBusy = true;
  const works = async ({ phone }) => {
    while (isBusy) await phone.ask('POST', '/device/heartbeat', {
      at: phone.iso(), timezone: 'Europe/Istanbul', battery: { pct: 50 + Math.floor(Math.random() * 40), charging: false },
      lastActivityAt: null, ringer: 'normal', protection: {}, configVersion: 0,
    }).catch(() => {});
  };
  const work = [ayse, mehmet, can].flatMap((person) => [works(person), works(person)]);
  for (let times = 0; times < 3; times += 1) {
    await sleep('1 s');
    wire.cut();
    await sleep('1 s');
    assert.ok(lives(), `The server is gone: ${server.log.at(-1)}`);
    assert.equal(await health(server.api), 200, 'Railway must not start it anew because of a short outage');
    wire.mend();
  }
  isBusy = false;
  await Promise.all(work);
  await can.phone.sos();
  for (const { phone } of [ayse, mehmet]) await phone.alarms.next('sos.start', { within: '5 s' });
});

it('starts while the database is away, says so, and begins as soon as it is there', async () => {
  const port = await freePort();
  const api = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env, APP_ENV: 'development', HOST: '127.0.0.1', PORT: String(port), API_URL: api, DATABASE_URL: wire.url,
    MEDIA_DIR: join(tmpdir(), 'sim_broken_start-media'),
  };
  wire.cut();
  const child = spawn(process.execPath, ['src/main.ts'], {
    cwd: fileURLToPath(new URL('../../../server', import.meta.url)), env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  });
  let said = '';
  child.stdout.setEncoding('utf8').on('data', (text) => (said += text));
  try {
    const until = async (is, what) => {
      for (const end = Date.now() + 60_000; !(await is()); await sleep(100)) {
        assert.equal(child.exitCode, null, `It ended:\n${said.slice(-2000)}`);
        assert.ok(Date.now() < end, `Not ${what} after a minute:\n${said.slice(-2000)}`);
      }
    };
    await until(async () => (await health(api)) === 500, 'saying that it is not ready');
    await sleep('5 s');
    assert.equal(await health(api), 500);
    wire.mend();
    await until(async () => (await health(api)) === 200 && said.includes('"message":"ready"'), 'ready');
  } finally {
    child.kill();
  }
});

it('signs nobody out when SECRET is changed, and an SOS that runs goes on', async () => {
  const { ayse, mehmet, can } = await run.household({ ayse: 'owner', mehmet: 'adult', can: 'child' });
  await can.phone.sos();
  for (const { phone } of [ayse, mehmet]) await phone.alarms.next('sos.start', { within: '5 s' });

  const port = Number(new URL(server.api).port);
  await server.stop();
  const env = { DATABASE_URL: wire.url, SECRET: 'another one, as if the first had been seen by a stranger' };
  server = await startServer({ purpose: 'broken', port, env });

  for (const { app } of [ayse, mehmet, can]) assert.equal((await app.get('/me')).memberships.length, 1);
  await can.phone.safe();
  for (const { phone } of [ayse, mehmet]) await phone.envelopes.next('sos.end', { within: '30 s' });
  await can.phone.sos();
  for (const { phone } of [ayse, mehmet]) await phone.alarms.next('sos.start', { within: '5 s' });
});
