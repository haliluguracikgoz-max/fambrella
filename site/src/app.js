// Turns a request into an answer. Pages are rendered once and kept, compressed, in memory; only invitations and the steps of
// deleting an account are made per visit.

import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { digest, loadFiles, loadStyles } from './assets.js';
import { seats } from './canopy.js';
import { APP_ID } from './config.js';
import { loadContent } from './content.js';
import { accountDeleter } from './deletion.js';
import { inviteReader } from './invites.js';
import { choose, isLanguage, LANGUAGES, PAGES, pathOf } from './languages.js';
import { deletion } from './pages/deletion.js';
import { help } from './pages/help.js';
import { home } from './pages/home.js';
import { invitation, notFound, readCode } from './pages/invite.js';
import { legal } from './pages/legal.js';

const br = promisify(brotliCompress);
const gz = promisify(gzip);

const ROOT = join(import.meta.dirname, '..');
const YEAR = 365 * 24 * 60 * 60;
/** More than the longest form this site has. */
const LONGEST_FORM = 4096;

/** Paths that belong to the app; the same list as in docs/api/device.md. */
const APP_PATHS = [
  '/home', '/today', '/mood', '/protection', '/sharing', '/devices', '/licence', '/i/*', '/member/*', '/family', '/family/person/*', '/sos/*', '/checkins/*',
  '/chat/*', '/meds/*', '/calendar/*', '/lists/*', '/places/*', '/trips/*', '/timers/*', '/health', '/consent/health',
];

export function createApp(config, options = {}) {
  const files = loadFiles(join(ROOT, 'public'));
  const styles = loadStyles(join(ROOT, 'src/styles'), files);
  const content = loadContent(join(ROOT, 'content'), options.languages, config.has);
  const codes = Object.keys(content);
  const site = { config, files, content, year: options.year ?? new Date().getUTCFullYear() };
  const readInvite = inviteReader(config, options);
  const deleteAccount = accountDeleter(config, options);

  /** The styles of one kind of page, by language. */
  const sheet = (names) => {
    const made = new Map(codes.map((code) => [code, styles(['base', ...(code === 'ar' ? ['arabic'] : []), ...names, 'small'], names.includes('canopy') ? seats() : '')]));
    return (code) => made.get(code);
  };
  const homeStyle = sheet(['canopy', 'home']);
  const legalStyle = sheet(['legal']);
  const helpStyle = sheet(['legal', 'help']);
  const deleteStyle = sheet(['legal', 'form']);
  const inviteStyle = sheet(['canopy', 'invite']);

  // Every fixed page, ready to send.
  const pages = new Map();
  for (const code of codes) {
    for (const page of Object.keys(PAGES)) {
      const style = ({ home: homeStyle, help: helpStyle, delete: deleteStyle }[page] ?? legalStyle)(code);
      const body = ({ home, help }[page] ?? legal)({ site, code, name: page, style });
      pages.set(pathOf(page, code), document(String(body), style.hash, { page, code, form: page === 'delete' }));
    }
  }
  const lost = new Map(codes.map((code) => [code, document(String(notFound({ site, code, style: inviteStyle(code), self: pathOf('home', code) })), inviteStyle(code).hash)]));

  const plain = (body, type, extra = {}) => ({ body: Buffer.from(body), type, tag: digest(body, 20), headers: { 'cache-control': 'public, max-age=3600', ...extra } });
  const fixed = new Map([
    ['/robots.txt', plain(robots(config), 'text/plain; charset=utf-8')],
    ['/sitemap.xml', plain(sitemap(config, content), 'application/xml; charset=utf-8')],
    ['/.well-known/assetlinks.json', plain(assetLinks(config), 'application/json')],
    ...(config.appleTeamId ? [['/.well-known/apple-app-site-association', plain(appleLinks(config), 'application/json')]] : []),
    ['/healthz', plain('ok\n', 'text/plain; charset=utf-8', { 'cache-control': 'no-store' })],
  ]);

  return async function handle(request, response) {
    const respond = sender(config, request, response);

    let url;
    try {
      // Put together by hand: given separately, "//example.com" would count as another host.
      url = new URL(`http://site${request.url}`);
      url.path = decodeURIComponent(url.pathname);
    } catch {
      return respond({ status: 400, body: Buffer.from('Bad request\n'), type: 'text/plain; charset=utf-8' });
    }
    const path = url.path;
    const page = pages.get(path);

    // Forms exist only on the page for deleting an account.
    if (request.method === 'POST' && page?.form) {
      // A form on another site must not send codes to people in our name.
      if (!fromHere(request)) return respond.redirect(path, 303);
      const form = await readForm(request);
      const state = await deleteAccount(form, visitor(request), page.code);
      const style = deleteStyle(page.code);
      return respond({
        status: { email: 422, code: 422, expired: 422, wait: 429, often: 429, down: 503 }[state.error] ?? 200,
        ...document(String(deletion({ site, code: page.code, style, state })), style.hash, { form: true }),
        // Whoever comes back from reading their mail must find the field for the code again. That page holds only the address.
        headers: { 'cache-control': state.step === 'code' ? 'private, no-cache' : 'no-store', 'x-robots-tag': 'noindex' },
        quick: true,
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return respond({ status: 405, body: Buffer.from(''), type: 'text/plain; charset=utf-8', headers: { allow: page?.form ? 'GET, HEAD, POST' : 'GET, HEAD' } });
    }

    if (fixed.has(path)) return respond(fixed.get(path));

    // fambrella.online leads to www.fambrella.online. Other hosts, such as the Railway address, keep working.
    const host = (request.headers['x-forwarded-host'] ?? request.headers.host ?? '').toLowerCase();
    if (host && config.host === `www.${host}`) return respond.redirect(`${config.publicUrl}${request.url}`, 301);

    // Some programs ask for the icon at this address without looking at the page.
    const file = files.get(path === '/favicon.ico' ? '/brand/favicon.ico' : path);
    if (file) {
      return respond({
        body: file.body,
        type: file.type,
        tag: file.tag,
        compress: /^(text|image\/svg)/.test(file.type),
        headers: {
          'cache-control': file.forever ? `public, max-age=${YEAR}, immutable` : 'public, max-age=3600',
          'cross-origin-resource-policy': 'cross-origin',
          'access-control-allow-origin': '*',
          // A drawing opened on its own may use its own styles and nothing else.
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
      });
    }

    const wish = { query: url.searchParams.get('lang'), cookie: cookie(request, 'lang'), header: request.headers['accept-language'] };
    const known = (code) => [code, 'en', 'tr'].find((c) => codes.includes(c));

    // Invitation: one address for all languages, never stored anywhere.
    const invited = /^\/i(?:\/([^/]*))?\/?$/.exec(path);
    if (invited) {
      const code = known(choose(wish));
      const inviteCode = readCode(invited[1] ?? '');
      const agent = `${request.headers['sec-ch-ua-platform'] ?? ''} ${request.headers['user-agent'] ?? ''}`;
      const invite = inviteCode ? await readInvite(inviteCode, visitor(request), code) : { state: 'invalid' };
      const style = inviteStyle(code);
      const body = invitation({
        site,
        code,
        style,
        script: '/copy.js',
        inviteCode,
        invite,
        android: /android/i.test(agent),
        missing: url.searchParams.get('app') === 'missing',
      });
      return respond({
        status: invite.state === 'invalid' ? 404 : 200,
        ...document(String(body), style.hash, { script: invite.state !== 'invalid' }),
        headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow', ...remember(url, config) },
        quick: true,
      });
    }

    if (page) {
      // A choice from the language list arrives as ?lang=; it is remembered and the address stays clean.
      const picked = url.searchParams.get('lang');
      if (picked !== null) {
        const target = isLanguage(picked) && codes.includes(picked) ? picked : page.code;
        return respond.redirect(pathOf(page.page, target), 302, { 'cache-control': 'no-store', ...remember(url, config) });
      }
      // The bare address greets people in their own language. Coming from another page of this site is a choice, not a first visit.
      if (path === '/') {
        const code = known(choose(wish));
        const headers = { 'cache-control': 'private, no-cache', vary: 'Accept-Language, Cookie, Sec-Fetch-Site' };
        if (code !== 'tr' && request.headers['sec-fetch-site'] !== 'same-origin') return respond.redirect(pathOf('home', code), 302, headers);
        return respond({ ...page, headers });
      }
      return respond({ ...page, headers: { 'cache-control': 'public, max-age=300, stale-while-revalidate=86400' } });
    }

    const moved = redirect(path, wish, known);
    // The right address looks at ?lang= itself.
    if (moved?.status === 301) return respond.redirect(moved.to + url.search, 301);
    if (moved) return respond.redirect(moved.to, 302, { 'cache-control': 'no-store', vary: 'Accept-Language, Cookie', ...remember(url, config) });

    const first = path.split('/')[1];
    const code = known(isLanguage(first) ? first : choose(wish));
    return respond({ ...lost.get(code), status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  };
}

function document(text, hash, extra = {}) {
  const body = Buffer.from(text.replace(/\n{2,}/g, '\n'));
  return { body, type: 'text/html; charset=utf-8', tag: digest(body, 20), style: hash, compress: true, ...extra };
}

/** Addresses that lead somewhere else: /privacy and /delete to the reader's language, /tr/… to the root, small spelling differences. */
export function redirect(path, wish, known = (code) => code) {
  // None of ours is that long, and thousands of slashes would keep the search for the last ones busy.
  if (path.length > 100) return null;
  const low = path.toLowerCase().replace(/\/+$/, '') || '/';
  // The bare address greets people in their own language, so Turkish has to be asked for.
  if (low === '/tr') return { to: '/?lang=tr', status: 302 };
  for (const page of Object.keys(PAGES)) {
    const { slug, tr, also } = PAGES[page];
    if (slug && (low === `/${slug}` || low === also)) return { to: pathOf(page, known(choose(wish, 'en'))), status: 302 };
    if (low === `/tr/${slug}` || low === `/tr${tr}`) return { to: tr, status: 301 };
    for (const { code } of LANGUAGES) {
      const target = pathOf(page, code);
      if (target !== path && target.replace(/\/$/, '') === low && known(code) === code) return { to: target, status: 301 };
    }
  }
  return null;
}

function remember(url, config) {
  const picked = url.searchParams.get('lang');
  if (!isLanguage(picked)) return {};
  const secure = config.publicUrl.startsWith('https:') ? '; Secure' : '';
  return { 'set-cookie': `lang=${picked}; Path=/; Max-Age=${YEAR}; SameSite=Lax; HttpOnly${secure}` };
}

function cookie(request, name) {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

/** Browsers say where a form was sent from. */
function fromHere(request) {
  const { 'sec-fetch-site': from, origin } = request.headers;
  if (from) return from === 'same-origin';
  return !origin || origin.endsWith(`//${request.headers['x-forwarded-host'] ?? request.headers.host}`);
}

/** What a form sent, or an empty form if this was no form of ours. */
async function readForm(request) {
  const length = Number(request.headers['content-length']);
  const known = /^application\/x-www-form-urlencoded\b/i.test(request.headers['content-type'] ?? '');
  if (!known || !(length <= LONGEST_FORM)) return new URLSearchParams();
  const parts = [];
  for await (const part of request) parts.push(part);
  return new URLSearchParams(Buffer.concat(parts).toString());
}

/** The address Railway saw, only used to limit how often one visitor may ask the API. */
function visitor(request) {
  return request.headers['x-real-ip'] ?? request.headers['x-forwarded-for']?.split(',')[0].trim() ?? request.socket.remoteAddress ?? '';
}

function robots(config) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${config.publicUrl}/sitemap.xml\n`;
}

function sitemap(config, content) {
  const at = (page, code) => `${config.publicUrl}${pathOf(page, code)}`;
  const codes = Object.keys(content);
  const entries = Object.keys(PAGES).flatMap((page) =>
    codes.map((code) => {
      const links = [...codes.map((c) => [c, at(page, c)]), ['x-default', at(page, codes.includes('en') ? 'en' : 'tr')]];
      const updated = page === 'home' ? '' : `<lastmod>${content[code][page].meta.updated}</lastmod>`;
      return `<url><loc>${at(page, code)}</loc>${updated}${links.map(([c, href]) => `<xhtml:link rel="alternate" hreflang="${c}" href="${href}"/>`).join('')}</url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
}

/** Proof for Android that the app may open links of this address. Empty until a fingerprint is configured. */
function assetLinks(config) {
  const statements = config.fingerprints.length
    ? [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: config.fingerprints },
        },
      ]
    : [];
  return `${JSON.stringify(statements, null, 2)}\n`;
}

/** The same for iOS, served once APPLE_TEAM_ID is set. The website's own pages stay in the browser. */
function appleLinks(config) {
  const components = APP_PATHS.map((path) => ({ '/': path }));
  return `${JSON.stringify({ applinks: { details: [{ appIDs: [`${config.appleTeamId}.${APP_ID}`], components }] } }, null, 2)}\n`;
}

/** Sends one answer with the headers every answer carries. */
function sender(config, request, response) {
  const secure = config.publicUrl.startsWith('https:');

  function security({ style, script, form } = {}) {
    const policy = [
      "default-src 'none'",
      `style-src ${style ? `'${style}'` : "'none'"}`,
      "img-src 'self'",
      "font-src 'self'",
      `script-src ${script ? "'self'" : "'none'"}`,
      "base-uri 'none'",
      `form-action ${form ? "'self'" : "'none'"}`,
      "frame-ancestors 'none'",
      "require-trusted-types-for 'script'",
      ...(secure ? ['upgrade-insecure-requests'] : []),
    ];
    return {
      'content-security-policy': policy.join('; '),
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'same-origin',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
      'permissions-policy': 'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()',
      ...(secure && { 'strict-transport-security': `max-age=${YEAR}` }),
      ...(config.temporary && { 'x-robots-tag': 'noindex' }),
    };
  }

  const respond = async (answer) => {
    const { status = 200, type, tag, compress = false, quick = false, headers = {} } = answer;
    const out = { ...security(answer), 'content-type': type, ...headers };
    let body = answer.body;
    if (compress) out.vary = [out.vary, 'Accept-Encoding'].filter(Boolean).join(', ');

    if (status === 200 && tag && !quick) {
      // Weak, because the same mark stands for the page and for its compressed forms.
      out.etag = `W/"${tag}"`;
      if (request.headers['if-none-match']?.split(',').some((known) => known.trim().replace(/^(?!W\/)/, 'W/') === out.etag)) {
        response.writeHead(304, out);
        return response.end();
      }
    }

    if (compress) {
      const accepted = request.headers['accept-encoding'] ?? '';
      const encoding = /\bbr\b/.test(accepted) ? 'br' : /\bgzip\b/.test(accepted) ? 'gzip' : null;
      if (encoding) {
        body = await packed(body, encoding, quick);
        out['content-encoding'] = encoding;
      }
    }
    out['content-length'] = body.length;
    response.writeHead(status, out);
    response.end(request.method === 'HEAD' ? undefined : body);
  };

  respond.redirect = (to, status, headers = {}) => {
    response.writeHead(status, { ...security(), ...headers, location: to, 'content-length': 0 });
    response.end();
  };
  return respond;
}

const packs = new WeakMap();

/** Compresses a body once per encoding and keeps the result; pages made for one visit are packed fast and forgotten. */
async function packed(body, encoding, quick) {
  const pack = () =>
    encoding === 'br'
      ? br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: quick ? 5 : 11, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } })
      : gz(body, { level: quick ? 6 : 9 });
  if (quick) return pack();
  if (!packs.has(body)) packs.set(body, {});
  const kept = packs.get(body);
  kept[encoding] ??= pack();
  return kept[encoding];
}
