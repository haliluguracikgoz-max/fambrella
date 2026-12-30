// Starts the site for a test, with a stand-in for the API.

import { createServer, request } from 'node:http';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** `env` are variables as on Railway, `api` answers like `fetch`. */
export async function start(env = {}, { api = async () => json({ valid: false }), now } = {}) {
  const config = readConfig({ PUBLIC_URL: 'https://www.fambrella.online', API_BASE: 'http://api.test', ...env });
  const asked = [];
  const fetch = (url, options) => {
    asked.push({ url, headers: options.headers, body: options.body && JSON.parse(options.body) });
    return api(url, options);
  };
  const handle = createApp(config, { fetch, ...(now && { now }) });
  const server = createServer((question, answer) => handle(question, answer));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  /** Sends exactly this path and these headers, follows nothing and unpacks nothing. */
  const send = (path, headers, method, content) =>
    new Promise((done, fail) => {
      const question = request({ host: '127.0.0.1', port, path, method, headers }, (answer) => {
        const parts = [];
        answer.on('data', (part) => parts.push(part));
        answer.on('end', () => {
          const body = Buffer.concat(parts);
          done({ status: answer.statusCode, header: (name) => answer.headers[name]?.toString() ?? null, body, text: body.toString() });
        });
      });
      question.on('error', fail);
      question.end(content);
    });
  return {
    asked,
    get: (path, headers = {}, method = 'GET') => send(path, headers, method),
    /** Sends a form like a browser does from a page of the site. */
    post: (path, form, headers = {}) => {
      const content = new URLSearchParams(form).toString();
      return send(path, { 'content-type': 'application/x-www-form-urlencoded', 'content-length': content.length, 'sec-fetch-site': 'same-origin', ...headers }, 'POST', content);
    },
    close: () => new Promise((done) => server.close(done).closeAllConnections()),
  };
}
