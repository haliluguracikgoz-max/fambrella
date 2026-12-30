import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { text } from 'node:stream/consumers';
import { expect, test, vi } from 'vitest';
import { createKit, type Json, type TestUser } from '../testing/kit.ts';

// The rules of both connections are tested without a network. Here is what only a real one can show.

// Every 30 seconds the server asks the open apps whether they are there. Here the test says when.
vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
const askTheScreens = () => vi.advanceTimersByTime(30_000);

const kit = await createKit();
await kit.app.listen({ host: '127.0.0.1', port: 0 });
const { port } = kit.app.server.address() as AddressInfo;

const HELLO = {
  type: 'hello',
  v: 1,
  network: 'wifi',
  keepaliveSec: 240,
  configVersion: null,
  timezone: 'Europe/Istanbul',
  battery: null,
  protection: {},
};

/** A connection as an app has it. */
async function connect(path: string, headers: Record<string, string> = {}) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/v1${path}`, { headers });
  const frames: Json[] = [];
  socket.addEventListener('message', ({ data }) => frames.push(JSON.parse(String(data))));
  const closed = new Promise<number>((done) => socket.addEventListener('close', ({ code }) => done(code)));
  await new Promise((done, failed) => {
    socket.addEventListener('open', done);
    socket.addEventListener('error', failed);
  });
  return {
    closed,
    say: (frame: unknown) => socket.send(JSON.stringify(frame)),
    sendRaw: (data: string | Uint8Array<ArrayBuffer>) => socket.send(data),
    hears: (type: string): Promise<Json> =>
      vi.waitFor(() => {
        const frame = frames.find((one) => one.type === type);
        if (!frame) throw new Error(`No ${type}, only ${frames.map((one) => one.type).join(', ')}`);
        return frame;
      }, 5000),
  };
}
const asPhone = async ({ tokens }: TestUser) => {
  const phone = await connect('/device/ws', { authorization: `Device ${tokens.deviceToken}` });
  phone.say(HELLO);
  await phone.hears('welcome');
  return phone;
};
const asScreen = async ({ tokens }: TestUser) => {
  const screen = await connect('/ws');
  screen.say({ type: 'auth', token: tokens.accessToken });
  await screen.hears('ready');
  return screen;
};

/** Asks for a connection by hand: what comes back is an answer, or the bare socket if the server agrees. */
async function knock(path: string, headers: Record<string, string> = {}) {
  const asked = request({
    host: '127.0.0.1',
    port,
    path: `/v1${path}`,
    headers: {
      connection: 'Upgrade',
      upgrade: 'websocket',
      'sec-websocket-version': '13',
      'sec-websocket-key': randomBytes(16).toString('base64'),
      ...headers,
    },
  });
  asked.end();
  return new Promise<{ status: number; body: string } | { status: 101; socket: Socket }>((done, failed) => {
    asked.on('error', failed);
    asked.on('upgrade', (_answer, socket) => done({ status: 101, socket: socket as Socket }));
    asked.on('response', async (answer) =>
      done({ status: answer.statusCode ?? 0, body: await text(answer) }),
    );
  });
}
/** A short text frame as a client sends it: masked, here with zeros. */
const masked = (frame: unknown) => {
  const payload = Buffer.from(JSON.stringify(frame));
  const head = Buffer.from([0x81, 0x80 | 126, payload.length >> 8, payload.length & 255, 0, 0, 0, 0]);
  return Buffer.concat([head, payload]);
};

test('a phone connects, gets what is for it, confirms it and asks over the same connection', async () => {
  const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'admin' } });
  await mehmet.phone.offline();
  await ayse.post('/sirens', { id: crypto.randomUUID(), memberIds: [mehmet.id], message: null });

  const phone = await asPhone(mehmet.user);
  const { envelope } = await phone.hears('envelope');
  expect(envelope).toMatchObject({ type: 'siren.start', priority: 'critical' });

  const device = { id: mehmet.phone.deviceId, userId: mehmet.userId };
  phone.say({ type: 'receipts', items: [{ id: envelope.id, state: 'delivered', at: envelope.at }] });
  await vi.waitFor(async () => expect(await kit.ctx.link.waiting(device, 10)).toEqual([]), 5000);

  phone.say({ type: 'call', id: 'one', method: 'GET', path: '/device/config' });
  expect(await phone.hears('result')).toMatchObject({ id: 'one', status: 200, body: { reminders: [] } });
});

test('a phone whose token is over is refused in our own words, before anything opens', async () => {
  const { tokens } = await kit.user('Ayşe');
  for (const authorization of ['Device wrong', `Bearer ${tokens.accessToken}`, '']) {
    const answer = await knock('/device/ws', { authorization, 'accept-language': 'tr' });
    expect(answer.status).toBe(401);
    // Without this body a phone takes it for the page of a hotel and keeps trying.
    expect(JSON.parse('body' in answer ? answer.body : '')).toMatchObject({
      error: { code: 'unauthorized' },
    });
  }
});

test('the newest connection of a phone counts', async () => {
  const ayse = await kit.user('Ayşe');
  const first = await asPhone(ayse);
  expect(ayse.phone.closeCode).toBe(4409);
  const second = await asPhone(ayse);
  expect(await first.hears('bye')).toMatchObject({ reason: 'replaced' });
  expect(await first.closed).toBe(4409);
  second.say({ type: 'call', id: 'still', method: 'GET', path: '/device/config' });
  expect(await second.hears('result')).toMatchObject({ status: 200 });
});

test('signing out ends both connections at once', async () => {
  const ayse = await kit.user('Ayşe');
  const phone = await asPhone(ayse);
  const screen = await asScreen(ayse);
  await ayse.post('/auth/logout', { refreshToken: ayse.tokens.refreshToken });
  expect(await phone.hears('bye')).toMatchObject({ reason: 'revoked' });
  expect(await phone.closed).toBe(4401);
  expect(await screen.closed).toBe(4401);
});

test('what is too large, not text or not understood ends only this connection', async () => {
  const [ayse, can] = [await kit.user('Ayşe'), await kit.user('Can')];
  const other = await asPhone(can);

  const tooLarge = await asPhone(ayse);
  tooLarge.sendRaw(JSON.stringify({ type: 'receipts', items: 'x'.repeat(300 * 1024) }));
  expect(await tooLarge.closed).toBe(1009);

  const binary = await asPhone(ayse);
  binary.sendRaw(new Uint8Array([1, 2, 3]));
  expect(await binary.closed).toBe(1003);

  const broken = await asPhone(ayse);
  broken.sendRaw('{"type":');
  expect(await broken.closed).toBe(4400);

  other.say({ type: 'call', id: 'here', method: 'GET', path: '/device/config' });
  expect(await other.hears('result')).toMatchObject({ status: 200 });
});

test('whoever does not read is cut off before it fills the memory', async () => {
  const { ayse } = await kit.family({ members: { ayse: 'owner' } });
  const answer = await knock('/ws');
  if (!('socket' in answer)) throw new Error('refused');
  const { socket } = answer;
  socket.write(masked({ type: 'auth', token: ayse.user.tokens.accessToken }));
  await once(socket, 'data');
  socket.pause();
  const connected = kit.server.screens.connected();

  const data = { text: 'x'.repeat(64 * 1024) };
  let sent = 0;
  while (kit.server.screens.connected() === connected && sent < 1000) {
    kit.ctx.ws.toMembers([ayse.id], { type: 'member.changed', familyId: ayse.familyId, data });
    sent += 1;
    await new Promise(setImmediate);
  }
  // The systems at both ends take some megabytes before we have to keep anything.
  expect(sent).toBeLessThan(1000);
  expect(kit.server.screens.connected()).toBe(connected - 1);
  socket.destroy();
});

test('an open app that no longer answers is gone after a minute, the others stay', async () => {
  const ayse = await kit.user('Ayşe');
  const screen = await asScreen(ayse);
  const answer = await knock('/ws');
  if (!('socket' in answer)) throw new Error('refused');
  const { socket } = answer;
  socket.write(masked({ type: 'auth', token: ayse.tokens.accessToken }));
  await once(socket, 'data');
  const connected = kit.server.screens.connected();
  const gone = once(socket, 'close');

  askTheScreens();
  await once(socket, 'data'); // the question, which nobody answers here
  screen.say({ type: 'ping' });
  await screen.hears('pong'); // by now the answer of the app to the question is there as well
  askTheScreens();
  await gone;
  await vi.waitFor(() => expect(kit.server.screens.connected()).toBe(connected - 1));
});

test('before a new version starts everybody is told to come back', async () => {
  const ayse = await kit.user('Ayşe');
  const phone = await asPhone(ayse);
  const screen = await asScreen(ayse);
  kit.server.link.shutdown();
  kit.server.screens.shutdown();
  expect(await phone.hears('bye')).toMatchObject({ reason: 'restart' });
  expect(await phone.closed).toBe(1012);
  expect(await screen.closed).toBe(1012);
});
