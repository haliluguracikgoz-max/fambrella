// A static server that lives as long as the script: fonts and modules do not load from file://.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { APP, BRAND, DESIGN, MAPLIBRE, OUT } from './paths.mjs';

const ROOTS = { design: DESIGN, brand: BRAND, app: APP, maplibre: MAPLIBRE, out: OUT };
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json',
};

/** `pages` maps a path like "/page/home" to its HTML. */
export async function serve(pages) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pages.has(url)) return res.writeHead(200, { 'content-type': TYPES['.html'] }).end(pages.get(url));
    const [, root, ...rest] = url.split('/');
    const file = ROOTS[root] && path.join(ROOTS[root], ...rest);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
