// The texts for every build of the app: with and without health features, payment and SMS.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../src/content.js';
import { LANGUAGES } from '../src/languages.js';
import { ALL_ON, pick, sift, SWITCHES } from '../src/switches.js';
import { start } from './server.js';
import { GONE } from './words.js';

const codes = LANGUAGES.map((language) => language.code);
const off = (...names) => ({ ...ALL_ON, ...Object.fromEntries(names.map((name) => [name, false])) });
const load = (on) => loadContent(join(import.meta.dirname, '../content'), codes, on);
/** Everything a reader may see: the texts, not the names of the keys. */
const words = (value) => (typeof value === 'string' ? value : Object.values(value ?? {}).map(words).join('\n'));

test('marks keep or drop a part of a text', () => {
  const text = 'a{{#health}}, b{{#billing}} and c{{/billing}}{{/health}}{{^health}} or d{{/health}}.';
  assert.equal(pick(text, ALL_ON), 'a, b and c.');
  assert.equal(pick(text, off('billing')), 'a, b.');
  assert.equal(pick(text, off('health')), 'a or d.');
});

test('marks on their own lines leave no gap in lists and tables', () => {
  const list = '- 1\n{{#billing}}\n- 2\n{{/billing}}\n- 3\n\n{{#health}}\n## H {#h}\n\nx\n\n{{/health}}\n## I {#i}';
  assert.equal(pick(list, ALL_ON), '- 1\n- 2\n- 3\n\n## H {#h}\n\nx\n\n## I {#i}');
  assert.equal(pick(list, off('billing', 'health')), '- 1\n- 3\n\n## I {#i}');
});

test('mistakes in marks are found at the start, not by a reader', () => {
  assert.throws(() => pick('{{#health}}x', ALL_ON), /has no partner/);
  assert.throws(() => pick('x{{/health}}', ALL_ON), /has no partner/);
  assert.throws(() => pick('{{#health}}x{{/billing}}', ALL_ON), /has no partner/);
  assert.throws(() => pick('{{#helth}}x{{/helth}}', ALL_ON), /no switch/);
  assert.throws(() => sift([{ only: 'helth' }], ALL_ON), /no switch/);
});

test('in JSON whole entries go', () => {
  const json = { a: { only: 'billing', x: '1' }, b: [{ only: 'health', x: '2' }, { x: '3{{^billing}}!{{/billing}}' }], c: null, d: true };
  assert.deepEqual(sift(json, ALL_ON), { a: { x: '1' }, b: [{ x: '2' }, { x: '3' }], c: null, d: true });
  assert.deepEqual(sift(json, off('billing', 'health')), { b: [{ x: '3!' }], c: null, d: true });
});

test('every build has complete texts in all languages, and nothing about what it lacks', () => {
  const names = Object.keys(SWITCHES);
  for (let bits = 0; bits < 2 ** names.length; bits++) {
    const without = names.filter((_, i) => bits & (1 << i));
    const content = load(off(...without));
    for (const code of codes) {
      const text = words(content[code]);
      assert.doesNotMatch(text, /\{\{[#^/]| {2}| [,.;]|\(\)|,[,.]/, `${code} without ${without}: a leftover of a mark`);
      for (const name of without) {
        const found = GONE[name]?.[code].exec(text);
        assert.ok(!found, `${code} without ${name}: "${text.slice(Math.max(0, (found?.index ?? 0) - 60), (found?.index ?? 0) + 40)}"`);
      }
    }
  }
});

test('the words that must go are there when the switch is on', () => {
  const content = load(ALL_ON);
  for (const code of codes) for (const name of Object.keys(GONE)) assert.match(words(content[code]), GONE[name][code], `${code}: ${name}`);
});

test('variables turn parts of the site off, everything else stays', async () => {
  const site = await start({ FB_HEALTH: 'false', FB_BILLING: 'false', FB_SEND_SMS: 'true' });
  try {
    for (const path of ['/', '/gizlilik', '/kosullar', '/hesap-sil', '/yardim', '/en/', '/en/privacy', '/en/terms', '/en/delete-account', '/en/help']) {
      const { status, text } = await site.get(path, { 'accept-language': path.startsWith('/en') ? 'en' : 'tr' });
      const seen = text.replace(/<style>[\s\S]*?<\/style>/, '');
      assert.equal(status, 200, path);
      for (const name of ['health', 'billing']) assert.doesNotMatch(seen, GONE[name][path.startsWith('/en') ? 'en' : 'tr'], `${path}: ${name}`);
    }
    assert.doesNotMatch((await site.get('/gizlilik')).text, /id="health"/);
    assert.match((await site.get('/gizlilik')).text, /SMS, telefon numarası kayıtlı aile üyelerine/);
  } finally {
    await site.close();
  }
});
