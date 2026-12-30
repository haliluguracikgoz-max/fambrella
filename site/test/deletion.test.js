import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDigits } from '../src/deletion.js';
import { LANGUAGES, pathOf } from '../src/languages.js';
import { json, start } from './server.js';

const PAGE = '/en/delete-account';
const EMAIL = 'someone@example.com';
const nothing = () => new Response(null, { status: 204 });
const refuse = (status, code, details) => json({ error: { code, message: '', details } }, status);
/** The words of the page for this language, to see which step it shows. */
const words = async (code) => (await import(`../content/${code}/form.json`, { with: { type: 'json' } })).default;

async function open(t, api, env) {
  const site = await start(env, { api });
  t.after(site.close);
  return site;
}

test('the page asks for the address and names nothing in its own address', async (t) => {
  const site = await open(t);
  for (const { code } of LANGUAGES) {
    const path = pathOf('delete', code);
    const { text } = await site.get(path, { 'sec-fetch-site': 'same-origin' });
    assert.ok(text.includes(`<form class="form" method="post" action="${path}">`), path);
    assert.match(text, /<input id="address" name="email" type="email" value=""/);
  }
});

test('address, code, done', async (t) => {
  const site = await open(t, async () => nothing());
  const t9n = await words('en');

  const code = await site.post(PAGE, { email: ` ${EMAIL} ` }, { 'x-real-ip': '203.0.113.7' });
  assert.equal(code.status, 200);
  assert.ok(code.text.includes(t9n.code.title));
  assert.ok(code.text.includes(`<bdi>${EMAIL}</bdi>`));
  // Coming back from reading the mail must show this page again, which "no-store" would forbid.
  assert.equal(code.header('cache-control'), 'private, no-cache');
  assert.match(code.header('content-security-policy'), /form-action 'self'/);
  assert.deepEqual(site.asked[0].body, { email: EMAIL, lang: 'en' });
  assert.equal(site.asked[0].url, 'http://api.test/v1/auth/otp');
  assert.equal(site.asked[0].headers['x-real-ip'], '203.0.113.7');

  const done = await site.post(PAGE, { email: EMAIL, code: ' 123 456 ' });
  assert.equal(done.status, 200);
  assert.ok(done.text.includes(t9n.done.title));
  assert.equal(done.header('cache-control'), 'no-store');
  assert.equal(site.asked[1].url, 'http://api.test/v1/auth/delete');
  assert.deepEqual(site.asked[1].body, { email: EMAIL, code: '123456' });
});

test('an owner is asked about the families first', async (t) => {
  const site = await open(t, async (url, { body }) =>
    JSON.parse(body).families ? nothing() : refuse(409, 'conflict', { families: [{ id: '1', name: 'Yılmaz <b>' }, { id: '2', name: 'Bizimkiler' }] }),
  );
  const t9n = await words('en');
  const asked = await site.post(PAGE, { email: EMAIL, code: '123456' });
  assert.ok(asked.text.includes(t9n.families.title));
  assert.equal(asked.header('cache-control'), 'no-store');
  assert.ok(asked.text.includes('<bdi>Yılmaz &lt;b&gt;</bdi>') && asked.text.includes('<bdi>Bizimkiler</bdi>'));
  const form = Object.fromEntries([...asked.text.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)">/g)].map((match) => [match[1], match[2]]));
  assert.deepEqual(form, { email: EMAIL, code: '123456', families: 'delete' });
  assert.ok((await site.post(PAGE, form)).text.includes(t9n.done.title));
  assert.deepEqual(site.asked[1].body, { email: EMAIL, code: '123456', families: 'delete' });
});

test('every mistake says what to do and leads on', async (t) => {
  const t9n = await words('en');
  const often = t9n.errors.often.split('{support}')[0];
  const notAsked = null;
  for (const [form, api, status, step, message] of [
    [{ email: 'someone' }, notAsked, 422, 'address', t9n.errors.email],
    [{}, notAsked, 422, 'address', t9n.errors.email],
    [{ email: EMAIL }, () => refuse(400, 'invalid_request'), 422, 'address', t9n.errors.email],
    [{ email: EMAIL }, () => refuse(429, 'rate_limited', { retryAfterSec: 40 }), 429, 'code', t9n.errors.wait],
    // The limit for a day: no code was sent, so nobody may be asked for one.
    [{ email: EMAIL }, () => refuse(429, 'rate_limited', { retryAfterSec: 8640 }), 429, 'address', often],
    [{ email: EMAIL }, () => refuse(503, 'mail_unavailable'), 503, 'address', 'mailto:support@fambrella.online'],
    [{ email: EMAIL }, () => Promise.reject(new Error('down')), 503, 'address', 'mailto:support@fambrella.online'],
    // Railway's own answer while no server runs behind the address.
    [{ email: EMAIL }, () => json({ status: 'error', code: 404, message: 'Application not found' }, 404), 503, 'address', 'mailto:'],
    [{ email: EMAIL, code: '12' }, notAsked, 422, 'code', t9n.errors.code],
    [{ email: EMAIL, code: '123456' }, () => refuse(422, 'code_invalid', { triesLeft: 3 }), 422, 'code', '<bdi>3</bdi>'],
    [{ email: EMAIL, code: '123456' }, () => refuse(422, 'code_invalid', { triesLeft: 0 }), 422, 'code', t9n.errors.expired],
    [{ email: EMAIL, code: '123456' }, () => refuse(422, 'code_expired'), 422, 'code', t9n.errors.expired],
    [{ email: EMAIL, code: '123456' }, () => refuse(429, 'rate_limited', { retryAfterSec: 60 }), 429, 'code', t9n.errors.wait],
    [{ email: EMAIL, code: '123456' }, () => refuse(429, 'rate_limited', { retryAfterSec: 400 }), 429, 'code', often],
    [{ email: EMAIL, code: '123456' }, () => refuse(409, 'conflict'), 503, 'code', 'mailto:'],
    [{ email: EMAIL, code: '123456' }, () => refuse(500, 'internal'), 503, 'code', 'mailto:'],
  ]) {
    const site = await open(t, async () => api());
    const answer = await site.post(PAGE, form);
    const where = JSON.stringify([form, status]);
    assert.equal(answer.status, status, where);
    assert.match(answer.text, new RegExp(`<input[^>]* id="${step}"|<input id="${step}"`), where);
    assert.match(answer.text, /<p class="wrong" id="wrong" role="alert">/, where);
    assert.ok(answer.text.includes(message), where);
    assert.equal(site.asked.length, api === notAsked ? 0 : 1, where);
  }
});

test('a second click on the button is no mistake: the code is on its way', async (t) => {
  const answers = [nothing(), refuse(429, 'rate_limited', { retryAfterSec: 60 })];
  const site = await open(t, async () => answers.shift());
  const [first, second] = [await site.post(PAGE, { email: EMAIL }), await site.post(PAGE, { email: EMAIL })];
  assert.equal(second.status, 200);
  assert.equal(second.text, first.text);
});

test('what was typed cannot become markup', async (t) => {
  const site = await open(t, async () => nothing());
  const { text } = await site.post(PAGE, { email: '"><script>x</script>@example.com' });
  assert.doesNotMatch(text, /<script>x/);
});

test('digits from any keyboard', () => {
  assert.equal(readDigits(' 12 34-56 '), '123456');
  assert.equal(readDigits('١٢٣٤٥٦'), '123456');
  assert.equal(readDigits('۱۲۳۴۵۶'), '123456');
});

test('no other site can send codes in our name, and the form exists only there', async (t) => {
  const site = await open(t, async () => nothing());
  for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': '', origin: 'https://example.com' }]) {
    const answer = await site.post(PAGE, { email: EMAIL }, headers);
    assert.equal(answer.status, 303);
    assert.equal(answer.header('location'), PAGE);
  }
  assert.equal((await site.post('/en/privacy', { email: EMAIL })).status, 405);
  assert.equal((await site.get(PAGE, {}, 'DELETE')).header('allow'), 'GET, HEAD, POST');
  assert.equal(site.asked.length, 0);
});

test('a form that is too long or no form at all is not read', async (t) => {
  const site = await open(t, async () => nothing());
  assert.equal((await site.post(PAGE, { email: EMAIL, more: 'x'.repeat(5000) })).status, 422);
  assert.equal((await site.post(PAGE, { email: EMAIL }, { 'content-type': 'application/json' })).status, 422);
  assert.equal(site.asked.length, 0);
});

test('one visitor cannot try codes without end', async (t) => {
  const site = await open(t, async () => refuse(422, 'code_invalid', { triesLeft: 4 }));
  const attempt = (visitor) => site.post(PAGE, { email: EMAIL, code: '123456' }, { 'x-real-ip': visitor });
  for (let i = 0; i < 20; i++) await attempt('203.0.113.7');
  assert.equal(site.asked.length, 12);
  assert.equal((await attempt('203.0.113.7')).status, 429);
  assert.equal((await attempt('203.0.113.8')).status, 422, 'somebody else may still try');
});
