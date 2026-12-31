import websocket, { type WebSocket } from '@fastify/websocket';
import type { Server } from './context.ts';
import type { App } from './http.ts';
import { identifyDevice } from './identity.ts';
import type { Logger } from './log.ts';
import type { Peer, Socket } from './socket.ts';

const MAX_FRAME = 256 * 1024;
/** Somebody who does not read what we send is cut off before it fills our memory. */
const MAX_UNREAD = 1024 * 1024;
const SCREEN_CHECK_MS = 30_000;

function connect(ws: WebSocket, log: Logger, accept: (socket: Socket) => Peer): void {
  /** A mistake of ours ends this one connection. Thrown on, it would end the server and all of them. */
  const guarded = (work: () => void) => {
    try {
      work();
    } catch (error) {
      log.error({ err: error }, 'a connection was ended because of an error');
      ws.terminate();
    }
  };
  const socket: Socket = {
    send: (text) =>
      guarded(() => {
        if (ws.bufferedAmount > MAX_UNREAD) ws.terminate();
        else ws.send(text);
      }),
    close: (code, reason) =>
      guarded(() => {
        ws.close(code, reason);
        setTimeout(() => ws.terminate(), 5000).unref();
      }),
  };
  guarded(() => {
    const peer = accept(socket);
    ws.on('message', (data: Buffer, isBinary: boolean) =>
      guarded(() => {
        if (isBinary) ws.close(1003, 'text only');
        else peer.message(data.toString());
      }),
    );
    ws.on('close', () => guarded(() => peer.closed()));
  });
}

/** `/v1/device/ws` is the link to the phones, `/v1/ws` tells open screens what changed. */
export async function registerSockets(app: App, { ctx, link, screens }: Server): Promise<void> {
  await app.register(websocket, {
    options: { maxPayload: MAX_FRAME, perMessageDeflate: false },
    // After a frame that is too large or broken the other end is told so by the close code. The rest is closed already.
    errorHandler: () => {},
  });
  // Whoever is refused gets an answer instead of a connection, and after it nothing more comes. Without this word an app
  // keeps the dead connection for its next request, which then fails: on a phone that would be every second one.
  app.addHook('onSend', async (req, reply) => {
    if (req.ws) reply.header('connection', 'close');
  });

  await app.register(async (scope: App) => {
    scope.get(
      '/v1/device/ws',
      {
        websocket: true,
        onRequest: async (req) => {
          req.device = await identifyDevice(ctx, req.headers.authorization);
          req.reader = req.device;
        },
      },
      (ws, req) =>
        connect(ws, ctx.log, (socket) => link.accept(req.device, req.headers.authorization ?? '', socket)),
    );

    /** Screens answer protocol pings by themselves. One that did not since the last round is gone. */
    const answered = new Map<WebSocket, boolean>();
    scope.get('/v1/ws', { websocket: true }, (ws) => {
      answered.set(ws, true);
      ws.on('pong', () => answered.set(ws, true));
      ws.on('close', () => answered.delete(ws));
      connect(ws, ctx.log, (socket) => screens.accept(socket));
    });
    const check = setInterval(() => {
      for (const [ws, alive] of answered) {
        if (!alive) ws.terminate();
        else {
          answered.set(ws, false);
          ws.ping();
        }
      }
    }, SCREEN_CHECK_MS);
    check.unref();
    scope.addHook('onClose', () => clearInterval(check));
  });

  link.attach((options) => app.inject(options));
}
