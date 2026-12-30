// Files and styles are read once at start. Each file has a plain address and one with a fingerprint of its content; pages use
// the second, so browsers may keep it for good and still see a replaced logo at once.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const TYPES = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export const digest = (body, length = 10) => createHash('sha256').update(body).digest('base64url').slice(0, length);

function* walk(folder, prefix = '') {
  for (const name of readdirSync(folder).sort()) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) yield* walk(path, `${prefix}/${name}`);
    else yield [`${prefix}/${name}`, path];
  }
}

export function loadFiles(folder) {
  const files = new Map();
  const names = new Map();
  for (const [address, path] of walk(folder)) {
    const type = TYPES[extname(path)];
    if (!type) continue;
    const body = readFileSync(path);
    const tag = digest(body);
    const marked = address.replace(/(\.\w+)$/, `.${tag}$1`);
    files.set(address, { body, type, tag, forever: false });
    files.set(marked, { body, type, tag, forever: true });
    names.set(address, marked);
  }
  return {
    get: (address) => files.get(address),
    has: (address) => names.has(address),
    /** The address with the fingerprint. */
    url(address) {
      const marked = names.get(address);
      if (!marked) throw new Error(`${address} is not in public/`);
      return marked;
    },
  };
}

function minify(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?([{};,]) ?/g, '$1')
    .replace(/: /g, ':')
    .replaceAll(';}', '}')
    .trim();
}

/** Joins style sheets into one block for the head of a page, with the hash that allows it in the security policy. */
export function loadStyles(folder, files) {
  const source = (name) => readFileSync(join(folder, `${name}.css`), 'utf8');
  return (names, extra = '') => {
    const css = minify(names.map(source).join('\n') + extra).replace(/url\((\/[^)]+)\)/g, (_, address) => `url(${files.url(address)})`);
    return { css, hash: `sha256-${createHash('sha256').update(css).digest('base64')}` };
  };
}
