// The phone engineers' stand-in for the server (packages/harness/mock-server.mjs), started on a free port.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Network } from '../lib/net.mjs';
import { Phone } from '../lib/phone.mjs';
import { World, ms } from '../lib/time.mjs';

const SERVER = fileURLToPath(new URL('../../../packages/harness/mock-server.mjs', import.meta.url));

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  return port;
}

export async function mockServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(child.stdout, 'data');
  child.stdout.resume();
  const api = `http://127.0.0.1:${port}`;
  const control = async (what, body) => {
    const response = await fetch(`${api}/mock/${what}`, body && { method: 'POST', body: JSON.stringify(body) });
    return response.json();
  };
  return {
    api,
    control,
    /** What the phone called, newest last. */
    calls: (path) => control(`calls?n=5000&path=${path}`),
    stop: async () => {
      child.kill();
      await once(child, 'exit');
    },
  };
}

/** A clock that can be moved without a server. */
export function world() {
  let ahead = 0;
  const clock = async () => Date.now() + ahead;
  const advance = async (duration) => {
    ahead += ms(duration);
    return clock();
  };
  return new World({ dev: { clock, advance } });
}

/** A phone that is on and knows its configuration. */
export async function newPhone({ api }, { world: time = world(), ...options } = {}) {
  const phone = new Phone({ world: time, api, network: new Network(), deviceId: 'd-1', deviceToken: 'token', patience: 0.05, ...options });
  phone.switchOn();
  await phone.link.diary.next('welcome');
  await phone.settled();
  return phone;
}
