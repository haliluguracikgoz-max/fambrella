import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appLink, readCode } from '../src/pages/invite.js';
import { inviteReader } from '../src/invites.js';
import { json, start } from './server.js';

const ANDROID = { 'user-agent': 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36' };
const VALID = { valid: true, familyName: 'Yılmaz Ailesi', inviterName: 'Ayşe', role: 'elder', memberName: 'Nermin' };

test('a code is read however people write it, and nothing else is', () => {
  assert.equal(readCode('k7m4qx'), 'K7M4QX');
  assert.equal(readCode('K7M 4QX'), 'K7M4QX');
  assert.equal(readCode('K7M-4QX'), 'K7M4QX');
  for (const wrong of ['', 'K7M4Q', 'K7M4QXX', 'K7M4Q0', 'K7M4QI', '../../', '<b>abc']) assert.equal(readCode(wrong), null, wrong);
});

test('a valid invitation says who invites whom to which family', async (t) => {
  const site = await start({}, { api: async () => json(VALID) });
  t.after(site.close);
  const answer = await site.get('/i/K7M4QX', { 'accept-language': 'tr', 'x-real-ip': '203.0.113.7', ...ANDROID });
  assert.equal(answer.status, 200);
  assert.match(answer.header('cache-control'), /no-store/);
  assert.match(answer.header('x-robots-tag'), /noindex/);
  assert.equal(site.asked[0].url, 'http://api.test/v1/invites/K7M4QX');
  assert.equal(site.asked[0].headers['x-real-ip'], '203.0.113.7');
  for (const text of ['Ayşe', 'Nermin', 'Yılmaz Ailesi', 'data-copy="K7M4QX"']) assert.ok(answer.text.includes(text), text);
  assert.ok(answer.text.includes('href="intent://www.fambrella.online/i/K7M4QX#Intent;scheme=https;package=online.fambrella.app;'));
});

test('the page speaks the language of the browser or of the address', async (t) => {
  const site = await start({}, { api: async () => json(VALID) });
  t.after(site.close);
  assert.match((await site.get('/i/K7M4QX', { 'accept-language': 'ar-EG' })).text, /<html lang="ar" dir="rtl">/);
  const picked = await site.get('/i/K7M4QX?lang=de', { 'accept-language': 'ar-EG' });
  assert.match(picked.text, /<html lang="de" dir="ltr">/);
  assert.match(picked.header('set-cookie'), /^lang=de; /);
});

test('names from the API cannot become markup', async (t) => {
  const site = await start({}, { api: async () => json({ ...VALID, familyName: '<script>alert(1)</script>', inviterName: '"><img src=x onerror=1>', role: '<b>' }) });
  t.after(site.close);
  const { text } = await site.get('/i/K7M4QX');
  assert.doesNotMatch(text, /<script>alert|<img src=x|<b>/);
  assert.ok(text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('an expired, used or misspelled code gets a clear answer', async (t) => {
  const site = await start({}, { api: async () => json({ valid: false }) });
  t.after(site.close);
  for (const [path, asked] of [['/i/K7M4QX', 1], ['/i/hello', 1], ['/i/', 1]]) {
    const answer = await site.get(path, { 'accept-language': 'en' });
    assert.equal(answer.status, 404);
    assert.doesNotMatch(answer.text, /data-copy|intent:/);
    assert.equal(site.asked.length, asked, `${path}: only what can be a code reaches the API`);
  }
});

test('when the API is down or cannot say, the code and the button are still there', async (t) => {
  for (const api of [
    async () => Promise.reject(new Error('down')),
    async () => json({ error: { code: 'internal' } }, 500),
    // An API that does not know this question yet. A code it does not know would be { valid: false }.
    async () => json({ error: { code: 'not_found' } }, 404),
    async () => json({ error: { code: 'rate_limited' } }, 429),
    // Railway's own answer while no server runs behind the address.
    async () => json({ status: 'error', code: 404, message: 'Application not found' }, 404),
    async () => new Response('<html>not json</html>'),
    async () => json({ valid: true, familyName: '' }),
  ]) {
    const site = await start({}, { api });
    t.after(site.close);
    const answer = await site.get('/i/K7M4QX', ANDROID);
    assert.equal(answer.status, 200);
    assert.ok(answer.text.includes('data-copy="K7M4QX"') && answer.text.includes('intent://'));
  }
});

test('a slow API does not hold the page', async (t) => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const site = await start({}, { api: hang });
  t.after(site.close);
  const began = Date.now();
  assert.equal((await site.get('/i/K7M4QX')).status, 200);
  assert.ok(Date.now() - began < 4000);
});

test('one visitor cannot try codes without end', async () => {
  let calls = 0;
  let time = 0;
  const read = inviteReader({ apiBase: 'http://api.test' }, { fetch: async () => (calls++, json({ valid: false })), now: () => time });
  for (let i = 0; i < 30; i++) await read('K7M4QX', '203.0.113.7', 'tr');
  assert.equal(calls, 12);
  assert.equal((await read('K7M4QX', '203.0.113.7', 'tr')).state, 'unknown');
  assert.equal((await read('K7M4QX', '203.0.113.8', 'tr')).state, 'invalid');
  time = 61_000;
  assert.equal((await read('K7M4QX', '203.0.113.7', 'tr')).state, 'invalid');
});

test('the way to the app and to the store', async (t) => {
  const PLAY = 'https://play.google.com/store/apps/details?id=online.fambrella.app';
  const bare = { publicUrl: 'https://www.fambrella.online', host: 'www.fambrella.online', playUrl: null };
  assert.match(appLink(bare, 'K7M4QX', 'fr'), new RegExp(`fallback_url=${encodeURIComponent('https://www.fambrella.online/i/K7M4QX?lang=fr&app=missing')};end$`));
  assert.match(appLink({ ...bare, playUrl: PLAY }, 'K7M4QX', 'fr'), new RegExp(`fallback_url=${encodeURIComponent(PLAY)};end$`));

  const site = await start({ PLAY_URL: PLAY }, { api: async () => json(VALID) });
  t.after(site.close);
  assert.ok((await site.get('/i/K7M4QX')).text.includes(`href="${PLAY}"`));
  const soon = await start({}, { api: async () => json(VALID) });
  t.after(soon.close);
  assert.doesNotMatch((await soon.get('/i/K7M4QX')).text, /play\.google\.com/);
});
