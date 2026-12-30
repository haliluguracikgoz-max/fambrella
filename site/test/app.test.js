import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { LANGUAGES, language, PAGES, pathOf } from '../src/languages.js';
import { start } from './server.js';

const codes = LANGUAGES.map((l) => l.code);
const all = Object.keys(PAGES).flatMap((page) => codes.map((code) => ({ page, code, path: pathOf(page, code) })));
/** What a browser sends when someone clicks a link inside the site. */
const inside = { 'sec-fetch-site': 'same-origin' };
const attribute = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1].replaceAll('&amp;', '&'));
const styleOf = (html) => /<style>([\s\S]*?)<\/style>/.exec(html)[1];
/** Like assert.doesNotMatch, but shows only the place and not the whole page. */
const never = (text, pattern, where) => {
  const found = pattern.exec(text);
  assert.ok(!found, `${where}: ${found && text.slice(Math.max(0, found.index - 40), found.index + 60)}`);
};

let site;
const pages = new Map();
before(async () => {
  site = await start();
  for (const { path } of all) pages.set(path, await site.get(path, inside));
});
after(() => site.close());

test('every page exists in every language with its own head', () => {
  const titles = new Set();
  for (const { page, code, path } of all) {
    const { status, header, text } = pages.get(path);
    assert.equal(status, 200, path);
    assert.equal(header('content-type'), 'text/html; charset=utf-8');
    assert.ok(text.startsWith(`<!DOCTYPE html>\n<html lang="${language(code).tag}" dir="${language(code).dir}">`), path);
    assert.equal(text.match(/<h1/g).length, 1, `${path}: one h1`);
    const ids = attribute(text, 'id');
    assert.equal(new Set(ids).size, ids.length, `${path}: an id is used twice`);
    assert.ok(text.includes(`<link rel="canonical" href="https://www.fambrella.online${path}">`), path);
    const alternates = [...text.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(alternates, [...codes.map((c) => [c, `https://www.fambrella.online${pathOf(page, c)}`]), ['x-default', `https://www.fambrella.online${pathOf(page, 'en')}`]]);
    const title = `${code} ${/<title>([^<]+)<\/title>/.exec(text)[1]}`;
    assert.ok(!titles.has(title), `${title} is used twice`);
    never(title, /\u00AD/, path);
    titles.add(title);
    assert.ok(/<meta name="description" content="([^"]+)">/.exec(text)[1].length <= 170, `${path}: long description`);
    never(text.replace(styleOf(text), ''), /\{\{|\}\}|\bundefined\b|\[object|\bNaN\b/, path);
  }
});

test('all links and anchors inside the site lead somewhere', async () => {
  const seen = new Map();
  for (const { path } of all) {
    for (const href of attribute(pages.get(path).text, 'href')) {
      if (/^(https?|mailto):/.test(href)) continue;
      const [target, anchor] = (href.startsWith('#') ? path + href : href).split('#');
      if (!seen.has(target)) {
        let answer = await site.get(target, inside);
        for (let i = 0; i < 2 && [301, 302].includes(answer.status); i++) answer = await site.get(answer.header('location'), inside);
        seen.set(target, answer);
      }
      assert.equal(seen.get(target).status, 200, `${path} links to ${href}`);
      if (anchor) assert.ok(seen.get(target).text.includes(`id="${anchor}"`), `${path} links to ${href}`);
    }
  }
  assert.ok(seen.size > 40);
});

test('help opens its answers without a script and is linked from every page', () => {
  for (const code of codes) {
    const { text } = pages.get(pathOf('help', code));
    const answers = [...text.matchAll(/<details>\n<summary><h3>[^<]+<\/h3><svg[\s\S]*?<\/svg><\/summary>\n<div class="answer" id="([a-z-]+)">\n<p>/g)].map((match) => match[1]);
    assert.ok(answers.length >= 10, `${code}: ${answers}`);
    assert.equal(text.match(/<details>/g).length, answers.length, code);
    assert.ok(text.includes('mailto:support@fambrella.online'), code);
    for (const { page } of all) assert.ok(pages.get(pathOf(page, code)).text.includes(`<li><a href="${pathOf('help', code)}"`), `${code}: ${page}`);
  }
});

test('nothing is loaded from another host, and other hosts are only linked where they must be', () => {
  for (const { path } of all) {
    const { text } = pages.get(path);
    for (const src of [...attribute(text, 'src'), ...attribute(text, 'srcset')]) assert.match(src, /^\//, path);
    for (const [, tag] of text.matchAll(/<(link rel="(?:preload|icon|apple-touch-icon)"[^>]*)>/g)) assert.match(tag, /href="\//, path);
    for (const href of attribute(text, 'href').filter((h) => /^https?:/.test(h))) {
      assert.match(href, /^https:\/\/(www\.fambrella\.online\/|play\.google\.com\/store\/account\/subscriptions$|www\.kvkk\.gov\.tr$)/, path);
    }
  }
});

test('the security policy allows exactly the styles of the page', () => {
  for (const { page, path } of all) {
    const { header, text } = pages.get(path);
    const policy = header('content-security-policy');
    assert.ok(policy.includes(`style-src 'sha256-${createHash('sha256').update(styleOf(text)).digest('base64')}'`), path);
    for (const rule of ["default-src 'none'", "script-src 'none'", "frame-ancestors 'none'", `form-action '${page === 'delete' ? 'self' : 'none'}'`]) assert.ok(policy.includes(rule), `${path}: ${rule}`);
    assert.equal(header('x-content-type-options'), 'nosniff');
    assert.match(header('strict-transport-security'), /max-age=\d{8}/);
    never(text, /\sstyle="|\son\w+="|<script/, path);
  }
});

test('the first visit goes to the reader’s language, a click does not', async () => {
  const go = async (headers) => {
    const answer = await site.get('/', headers);
    return answer.status === 200 ? 'tr' : answer.header('location');
  };
  assert.equal(await go({}), 'tr');
  assert.equal(await go({ 'accept-language': 'tr-TR,tr;q=0.9,en;q=0.8' }), 'tr');
  assert.equal(await go({ 'accept-language': 'de-DE,de;q=0.9' }), '/de/');
  assert.equal(await go({ 'accept-language': 'nl' }), '/en/');
  assert.equal(await go({ 'accept-language': 'de', cookie: 'a=1; lang=ar' }), '/ar/');
  assert.equal(await go({ 'accept-language': 'de', ...inside }), 'tr');
});

test('a choice from the list is remembered and the address stays clean', async () => {
  const picked = await site.get('/fr/privacy?lang=es', inside);
  assert.equal(picked.status, 302);
  assert.equal(picked.header('location'), '/es/privacy');
  assert.equal(picked.header('set-cookie'), 'lang=es; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly; Secure');
  const nonsense = await site.get('/fr/privacy?lang=%0d%0aset-cookie:x', inside);
  assert.equal(nonsense.header('location'), '/fr/privacy');
  assert.equal(nonsense.header('set-cookie'), null);
});

test('short addresses find the right page', async () => {
  const to = async (path, headers) => {
    const answer = await site.get(path, headers);
    return `${answer.status} ${answer.header('location')}`;
  };
  assert.equal(await to('/privacy'), '302 /en/privacy');
  assert.equal(await to('/privacy', { 'accept-language': 'tr' }), '302 /gizlilik');
  assert.equal(await to('/delete-account', { 'accept-language': 'ar' }), '302 /ar/delete-account');
  assert.equal(await to('/delete', { 'accept-language': 'tr' }), '302 /hesap-sil');
  assert.equal(await to('/help?lang=fr'), '302 /fr/help');
  assert.equal(await to('/help', { 'accept-language': 'tr' }), '302 /yardim');
  assert.equal(await to('/tr', { 'accept-language': 'de' }), '302 /?lang=tr');
  assert.equal(await to('/tr/privacy'), '301 /gizlilik');
  assert.equal(await to('/en'), '301 /en/');
  assert.equal(await to('/Gizlilik/'), '301 /gizlilik');
  assert.equal(await to('/de/terms/'), '301 /de/terms');
  assert.equal(await to('/en/privacy/?lang=de'), '301 /en/privacy?lang=de');
  assert.equal(await to(`/de/terms${'/'.repeat(200)}`), '404 null', 'looking at such an address would only take time');
});

test('the bare domain leads to www, the Railway address works by itself', async (t) => {
  const answer = await site.get('/en/terms?x=1', { host: 'fambrella.online' });
  assert.equal(answer.status, 301);
  assert.equal(answer.header('location'), 'https://www.fambrella.online/en/terms?x=1');
  assert.equal((await site.get('/en/terms', { host: 'web-x.up.railway.app' })).status, 200);

  const temporary = await start({ PUBLIC_URL: undefined, RAILWAY_PUBLIC_DOMAIN: 'web-x.up.railway.app' });
  t.after(temporary.close);
  const page = await temporary.get('/en/');
  assert.equal(page.status, 200);
  assert.equal(page.header('x-robots-tag'), 'noindex');
});

test('a wrong address gets a page in the right language, and no file outside public', async () => {
  const lost = await site.get('/ar/nichts', { 'accept-language': 'de' });
  assert.equal(lost.status, 404);
  assert.match(lost.text, /<html lang="ar" dir="rtl">/);
  assert.match((await site.get('/sos/123', { 'accept-language': 'de' })).text, /<html lang="de"/);
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/src/app.js', '/brand/', '/brand/..%2f..%2fpackage.json', '//example.com']) {
    assert.equal((await site.get(path)).status, 404, path);
  }
  assert.equal((await site.get('/%ff')).status, 400);
});

test('only reading is allowed', async () => {
  const answer = await site.get('/', {}, 'POST');
  assert.equal(answer.status, 405);
  assert.equal(answer.header('allow'), 'GET, HEAD');
  const head = await site.get('/en/', {}, 'HEAD');
  assert.equal(head.status, 200);
  assert.ok(Number(head.header('content-length')) > 1000);
  assert.equal(head.text, '');
});

test('pages are compressed, and a known page is not sent twice', async () => {
  const plain = pages.get('/en/').text;
  const best = await site.get('/en/', { 'accept-encoding': 'gzip, deflate, br' });
  assert.equal(best.header('content-encoding'), 'br');
  assert.equal(brotliDecompressSync(best.body).toString(), plain);
  assert.equal(gunzipSync((await site.get('/en/', { 'accept-encoding': 'gzip' })).body).toString(), plain);
  const again = await site.get('/en/', { 'if-none-match': best.header('etag') });
  assert.equal(again.status, 304);
  assert.equal(again.text, '');
  assert.equal((await site.get('/en/', { 'if-none-match': `"other" , ${best.header('etag')}` })).status, 304);
});

test('files with a fingerprint may be kept for good', async () => {
  const font = /href="(\/fonts\/figtree\.[\w-]+\.woff2)"/.exec(pages.get('/').text)[1];
  const answer = await site.get(font);
  assert.equal(answer.header('content-type'), 'font/woff2');
  assert.match(answer.header('cache-control'), /immutable/);
  assert.match((await site.get('/fonts/figtree.woff2')).header('cache-control'), /max-age=3600$/);
  assert.equal((await site.get('/favicon.ico')).header('content-type'), 'image/x-icon');
});

test('files for search engines and for the phones', async (t) => {
  assert.match((await site.get('/robots.txt')).text, /Sitemap: https:\/\/www\.fambrella\.online\/sitemap\.xml/);
  assert.equal((await site.get('/sitemap.xml')).text.match(/<url>/g).length, all.length);
  assert.equal((await site.get('/healthz')).text, 'ok\n');
  assert.deepEqual(JSON.parse((await site.get('/.well-known/assetlinks.json')).text), []);
  assert.equal((await site.get('/.well-known/apple-app-site-association')).status, 404);

  const ready = await start({ ASSETLINKS_SHA256: 'ab'.repeat(32), APPLE_TEAM_ID: 'A1B2C3D4E5' });
  t.after(ready.close);
  const android = await ready.get('/.well-known/assetlinks.json');
  assert.equal(android.header('content-type'), 'application/json');
  assert.deepEqual(JSON.parse(android.text), [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'online.fambrella.app', sha256_cert_fingerprints: [Array(32).fill('AB').join(':')] },
    },
  ]);
  const apple = await ready.get('/.well-known/apple-app-site-association');
  assert.equal(apple.header('content-type'), 'application/json');
  const [details] = JSON.parse(apple.text).applinks.details;
  assert.deepEqual(details.appIDs, ['A1B2C3D4E5.online.fambrella.app']);
  const paths = details.components.map((component) => component['/']);
  assert.ok(paths.includes('/i/*') && !paths.includes('/*'));
});

test('the person behind Fambrella comes from the environment', async (t) => {
  assert.match(pages.get('/gizlilik').text, /<mark class="open">\[/);
  const filled = await start({ CONTROLLER_NAME: 'A & B', CONTROLLER_ADDRESS: 'Street 1' });
  t.after(filled.close);
  const { text } = await filled.get('/gizlilik');
  never(text, /class="open"/, '/gizlilik');
  assert.ok(text.includes('A &amp; B') && text.includes('Street 1'));
});

test('the store link appears once it is configured', async (t) => {
  const PLAY_URL = 'https://play.google.com/store/apps/details?id=online.fambrella.app';
  never(pages.get('/en/').text, /play\.google\.com/, '/en/');
  const live = await start({ PLAY_URL });
  t.after(live.close);
  assert.equal((await live.get('/en/')).text.split(`href="${PLAY_URL}"`).length - 1, 2);
});
