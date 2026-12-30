// What stands in front of the server at Railway: one address that stays, while the servers behind it change.

import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';

export class Edge {
  /** The ports of the servers that get new requests and connections, in turn. What stands already stays where it is. */
  ports = [];
  /** What it had to answer itself, because no server did. */
  sorry = 0;
  #turn = 0;
  #sockets = new Set();
  #server = createServer((incoming, outgoing) => this.#pass(incoming, outgoing));

  async open() {
    this.#server.on('upgrade', (incoming, socket, head) => this.#join(incoming, socket, head));
    this.#server.listen(0, '127.0.0.1');
    await once(this.#server, 'listening');
    this.api = `http://127.0.0.1:${this.#server.address().port}`;
    return this;
  }

  close() {
    for (const socket of this.#sockets) socket.destroy();
    this.#server.closeAllConnections();
    this.#server.close();
  }

  #next() {
    return this.ports[this.#turn++ % this.ports.length];
  }

  #pass(incoming, outgoing) {
    const { method, url: path, headers } = incoming;
    const forward = request({ host: '127.0.0.1', port: this.#next(), method, path, headers, agent: false });
    forward.on('response', (answer) => {
      outgoing.writeHead(answer.statusCode, answer.headers);
      answer.pipe(outgoing);
    });
    forward.on('error', () => {
      this.sorry++;
      if (outgoing.headersSent) outgoing.destroy();
      else outgoing.writeHead(502, { 'content-type': 'text/html' }).end('<h1>Application failed to respond</h1>');
    });
    incoming.pipe(forward);
  }

  #join({ method, url, rawHeaders }, socket, head) {
    const other = connect(this.#next(), '127.0.0.1', () => {
      const lines = rawHeaders.map((text, i) => (i % 2 ? `${text}\r\n` : `${text}: `)).join('');
      other.write(`${method} ${url} HTTP/1.1\r\n${lines}\r\n`);
      other.write(head);
      socket.pipe(other).pipe(socket);
    });
    for (const [one, two] of [[socket, other], [other, socket]]) {
      this.#sockets.add(one);
      one.on('error', () => two.destroy());
      one.on('close', () => {
        this.#sockets.delete(one);
        two.destroy();
      });
    }
  }
}
