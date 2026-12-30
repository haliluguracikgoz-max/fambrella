// Walks through a running site like a visitor:  node tool/check.js https://www.fambrella.online
// Without an address it starts the site itself, with an API that knows one invitation.
// Checks every page of the sitemap, the invitation, the form for deleting an account and the 404 page in every language:
// status, security headers, links, anchors, requests to other hosts and size. With VNU_JAR (the jar of the npm package
// vnu-jar) it also validates the HTML.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { pathOf } from '../src/languages.js';

const CODE = 'K7M4QX';
const problems = [];
const problem = (where, text) => problems.push(`${where}: ${text}`);

let base = process.argv[2]?.replace(/\/+$/, '');
let server;
if (!base) {
  const invite = { valid: true, familyName: 'Yılmaz Ailesi', inviterName: 'Ayşe', role: 'elder', memberName: 'Nermin' };
  const refuse = (status, code, details) => Response.json({ error: { code, message: '', details } }, { status });
  const api = async (url, { body }) => {
    if (!body) return Response.json(invite);
    const { code, families } = JSON.parse(body);
    if (code === '111111') return refuse(422, 'code_invalid', { triesLeft: 3 });
    if (code === '222222' && !families) return refuse(409, 'conflict', { families: [{ id: '1', name: 'Yılmaz Ailesi' }] });
    return new Response(null, { status: 204 });
  };
  const handle = createApp(readConfig({ ...process.env, PUBLIC_URL: 'https://www.fambrella.online', API_BASE: 'http://api.test' }), { fetch: api });
  server = createServer((request, response) => handle(request, response));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
}

/** Loads a path like a click inside the site, so that the start page does not send us to another language. `form` is sent to it. */
const known = new Map();
async function load(path, form) {
  const key = form ? `${path} ${JSON.stringify(form)}` : path;
  if (!known.has(key)) {
    const answer = await fetch(base + path, {
      method: form ? 'POST' : 'GET',
      body: form && new URLSearchParams(form),
      headers: {
        'sec-fetch-site': 'same-origin',
        'user-agent': 'Mozilla/5.0 (Linux; Android 16) Mobile',
        // Every request from another address, or the limit for one visitor would be reached.
        'x-real-ip': `192.0.2.${known.size % 250}`,
      },
    });
    known.set(key, { status: answer.status, headers: answer.headers, body: Buffer.from(await answer.arrayBuffer()) });
  }
  return known.get(key);
}

const attribute = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1].replaceAll('&amp;', '&'));

const map = (await load('/sitemap.xml')).body.toString();
const paths = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname);
const codes = [...new Set([...map.matchAll(/hreflang="(\w+)"/g)].map((match) => match[1]))];
if (paths.length === 0) problem('/sitemap.xml', 'names no pages');

const pages = [
  ...paths.map((path) => ({ path, status: 200 })),
  ...codes.map((code) => ({ path: `/i/${CODE}?lang=${code}`, status: null })),
  ...codes.map((code) => ({ path: `/${code}/-`, status: 404 })),
];

// The steps of the form. A running site only gets an address that is none, which never reaches the API.
const email = 'someone@example.com';
for (const code of codes) {
  const step = (form, status) => pages.push({ path: pathOf('delete', code), form, status });
  step({ email: 'someone' }, 422);
  if (!server) continue;
  step({ email }, 200);
  step({ email, code: '111111' }, 422);
  step({ email, code: '222222' }, 200);
  step({ email, code: '333333' }, 200);
}

/** A running site asks the real API, which does not know our invitation. */
const isInvite = (status) => status === 200 || status === 404;

const folder = mkdtempSync(join(tmpdir(), 'fambrella-site-'));
const names = new Map();
let largest = { size: 0 };
for (const { path, form, status } of pages) {
  const page = await load(path, form);
  const where = form ? `${path} ${Object.values(form).join(' ')}` : path;
  const html = page.body.toString();
  if (status ? page.status !== status : !isInvite(page.status)) problem(where, `answers ${page.status}`);
  if (form?.email === 'someone' && !attribute(html, 'value').includes('someone')) problem(where, 'the form does not arrive');

  const policy = page.headers.get('content-security-policy') ?? '';
  if (!policy.includes("default-src 'none'") || /unsafe|https?:|\*/.test(policy)) problem(where, `weak security policy: ${policy}`);
  if (page.headers.get('x-content-type-options') !== 'nosniff') problem(where, 'x-content-type-options is missing');

  // Everything a browser loads by itself must come from here.
  const loaded = [
    ...attribute(html, 'src'),
    ...attribute(html, 'srcset').flatMap((set) => set.split(',').map((part) => part.trim().split(' ')[0])),
    ...[...html.matchAll(/<link rel="(?:stylesheet|preload|icon|apple-touch-icon|manifest)"[^>]*\shref="([^"]+)"/g)].map((match) => match[1]),
    ...[...html.matchAll(/url\(([^)]+)\)/g)].map((match) => match[1].replace(/["']/g, '')),
  ];
  let weight = brotliCompressSync(page.body).length;
  for (const address of new Set(loaded)) {
    if (/^(data:|#)/.test(address)) continue;
    if (!/^\/(?!\/)/.test(address)) problem(where, `loads ${address} from another host`);
    else if ((await load(address)).status !== 200) problem(where, `${address} answers ${(await load(address)).status}`);
  }
  for (const [, address] of html.matchAll(/<(?:link rel="preload"|img|script)[^>]*\s(?:href|src)="(\/[^"]+)"/g)) weight += (await load(address)).body.length;
  if (weight > largest.size) largest = { size: weight, path: where };

  for (const href of new Set(attribute(html, 'href'))) {
    if (/^(mailto|intent):/.test(href)) continue;
    const url = new URL(href, base + path);
    if (url.origin !== new URL(base).origin) continue;
    const target = await load(url.pathname + url.search);
    const isFine = url.pathname === `/i/${CODE}` ? isInvite(target.status) : target.status === 200;
    if (target !== page && !isFine) problem(where, `links to ${href}, which answers ${target.status}`);
    else if (url.hash && !target.body.includes(`id="${url.hash.slice(1)}"`)) problem(where, `links to ${href}, but there is no such place`);
  }

  const name = `${String(names.size).padStart(3, '0')}.html`;
  names.set(name, where);
  writeFileSync(join(folder, name), page.body);
}

if (process.env.VNU_JAR) {
  const run = spawnSync('java', ['-jar', process.env.VNU_JAR, '--format', 'json', '--exit-zero-always', folder], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.error || !run.stderr.includes('"messages"')) problem('validator', run.error?.message ?? (run.stderr || 'no answer'));
  else {
    for (const { type, url, lastLine, message, extract } of JSON.parse(run.stderr).messages) {
      problem(`${names.get(url.split('/').pop())} line ${lastLine}`, `${type}: ${message} … ${extract?.trim().slice(0, 100)}`);
    }
    console.log(`validated ${names.size} pages`);
  }
} else console.log('HTML not validated: VNU_JAR is not set');

rmSync(folder, { recursive: true, force: true });
server?.close();
console.log(`${pages.length} pages in ${codes.length} languages, ${known.size} addresses, the heaviest page is ${largest.path} with ${Math.round(largest.size / 1024)} KB`);
console.log(problems.length ? `${problems.length} problems\n  ${[...new Set(problems)].join('\n  ')}` : 'no problems');
process.exitCode = problems.length ? 1 : 0;
