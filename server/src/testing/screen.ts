import type { Peer } from '../core/socket.ts';
import type { ScreenServer } from '../core/ws.ts';
import type { Json } from './client.ts';

export interface ScreenMessage {
  id: string;
  type: string;
  /** Null for what concerns the person and not one of their families. */
  familyId: string | null;
  at: string;
  data: Json;
}

/** The app is open: it hears what changes. */
export interface TestScreen {
  readonly events: ScreenMessage[];
  readonly connected: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  /** The server is gone, and with it the connection. */
  cut(): void;
  /** For example `{ type: 'watch', familyId, on: true }`. */
  say(frame: Json): Promise<void>;
}

export function createScreen(
  server: () => ScreenServer,
  token: () => Promise<string>,
  settle: () => Promise<void>,
): TestScreen {
  const events: ScreenMessage[] = [];
  let peer: Peer | null = null;
  let life = 0;
  const screen: TestScreen = {
    events,
    get connected() {
      return peer !== null;
    },
    async open() {
      const mine = life;
      peer = server().accept({
        send(text) {
          const frame = JSON.parse(text) as ScreenMessage;
          if (mine === life && frame.id) events.push(frame);
        },
        close() {
          if (mine === life) peer = null;
        },
      });
      await screen.say({ type: 'auth', token: await token() });
    },
    async close() {
      peer?.closed();
      peer = null;
      await settle();
    },
    cut() {
      life += 1;
      peer = null;
    },
    async say(frame) {
      peer?.message(JSON.stringify(frame));
      await settle();
    },
  };
  return screen;
}
