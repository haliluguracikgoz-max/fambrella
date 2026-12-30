// Just enough of the server for the session of the app: codes by mail, rotating refresh tokens, /me and /v1/ws.

import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

export async function stubServer() {
  const codes = new Map(); //      address → code
  const access = new Map(); //     token → until
  const refresh = new Map(); //    token → { next, used }
  const log = []; //               'POST /auth/refresh 200'
  const sockets = new Set();
  const lifetime = { ms: 30 * 60_000 };

  const issue = () => {
    const tokens = { accessToken: randomUUID(), refreshToken: randomUUID() };
    access.set(tokens.accessToken, Date.now() + lifetime.ms);
    refresh.set(tokens.refreshToken, { next: null, used: false });
    return { ...tokens, accessExpiresAt: new Date(Date.now() + lifetime.ms).toISOString() };
  };

  /** The old token works until the new one was used once. */
  const rotate = (token) => {
    const entry = refresh.get(token);
    if (!entry || (entry.next && refresh.get(entry.next)?.used)) return null;
    for (const other of refresh.values()) if (other.next === token) entry.used = true;
    const session = issue();
    entry.next = session.refreshToken;
    return session;
  };

  const routes = {
    'GET /v1/dev/mail': (_, url) => {
      const to = url.searchParams.get('to');
      return [200, { items: codes.has(to) ? [{ at: codes.get(to).at, to, kind: 'otp', code: codes.get(to).code }] : [] }];
    },
    'POST /v1/dev/licence': () => [204],
    'POST /v1/auth/otp': ({ email }) => {
      codes.set(email, { at: new Date().toISOString(), code: '123456' });
      return [204];
    },
    'POST /v1/auth/verify': ({ email, code }) => (codes.get(email)?.code === code
      ? [200, { ...issue(), deviceId: randomUUID(), deviceToken: randomUUID(), user: { id: randomUUID(), email }, isNewUser: true }]
      : [422, { error: { code: 'code_invalid', message: 'Kod yanlış', details: { triesLeft: 4 } } }]),
    'POST /v1/auth/refresh': ({ refreshToken }) => {
      const session = rotate(refreshToken);
      return session ? [200, session] : [401, { error: { code: 'unauthorized', message: 'Oturum bitti', details: {} } }];
    },
  };

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, 'http://stub');
    const key = `${req.method} ${url.pathname}`;
    const token = req.headers.authorization?.replace('Bearer ', '');
    let answer = routes[key]?.(JSON.parse(Buffer.concat(chunks).toString() || '{}'), url);
    answer ??= access.get(token) > Date.now() ? [200, { path: url.pathname }] : [401, { error: { code: 'unauthorized', message: '', details: {} } }];
    log.push(`${key.replace('/v1', '')} ${answer[0]}`);
    res.writeHead(answer[0], { 'content-type': 'application/json' });
    res.end(answer[1] && JSON.stringify(answer[1]));
  });

  // one unmasked text frame per message is enough for a test
  const frame = (object) => {
    const payload = Buffer.from(JSON.stringify(object));
    return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
  };
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(socket);
    socket.on('error', () => {});
    socket.once('data', () => socket.write(frame({ type: 'ready' })));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    api: `http://127.0.0.1:${server.address().port}`,
    log,
    /** From now on access tokens live this long. */
    shorten: (time) => (lifetime.ms = time),
    /** Signs everybody out, as when the device was removed. */
    end: () => refresh.clear() ?? access.clear(),
    live: (event) => [...sockets].forEach((socket) => socket.write(frame(event))),
    stop: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
      server.closeAllConnections();
    },
  };
}
