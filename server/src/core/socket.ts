/** The part of a WebSocket we use, so that the tests can connect a phone or a screen without a network. */
export interface Socket {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** What the server does with the other end's messages. */
export interface Peer {
  message(text: string): void;
  closed(): void;
}
