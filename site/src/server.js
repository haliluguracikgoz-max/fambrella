import { createServer } from 'node:http';
import { createApp } from './app.js';
import { readConfig } from './config.js';

const config = readConfig();
const handle = createApp(config);

const server = createServer({ keepAliveTimeout: 65_000, headersTimeout: 20_000, requestTimeout: 20_000, maxHeaderSize: 16 * 1024 }, (request, response) => {
  handle(request, response).catch((error) => {
    // The address is left out on purpose: it may hold an invitation code.
    console.error('[site] a request failed:', error);
    if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    response.end();
  });
});

server.listen(config.port, () => {
  console.log(`[site] ready on port ${config.port} as ${config.publicUrl}`);
  if (!config.controller.name || !config.controller.address) console.warn('[site] CONTROLLER_NAME and CONTROLLER_ADDRESS are missing: the legal pages show a gap');
  if (config.fingerprints.length === 0) console.warn('[site] ASSETLINKS_SHA256 is missing: Android will not open links in the app by itself');
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    // Longer than the slowest step of deleting an account. Railway waits 15 seconds, see "Deploy" in the README.
    setTimeout(() => process.exit(0), 13_000).unref();
  });
}
