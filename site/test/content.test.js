// Rules every text follows, whoever writes it next.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { differences, JSON_FILES, loadContent, TEXT_FILES } from '../src/content.js';
import { LANGUAGES } from '../src/languages.js';

const content = loadContent(join(import.meta.dirname, '../content'));
const codes = LANGUAGES.map((language) => language.code);

/** Calls `visit(text, where)` for every text of a language. */
function each(code, visit) {
  const walk = (value, path) => {
    if (typeof value === 'string') visit(value, `${code}/${path}`);
    else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
  };
  for (const name of [...JSON_FILES, ...TEXT_FILES]) walk(content[code][name], name);
}

test('all seven languages are complete and have the same structure', () => {
  assert.deepEqual(Object.keys(content), codes);
});

test('a hole in a translation is found', () => {
  assert.deepEqual(differences({ a: 'x {name}', b: ['1', '2'] }, { a: 'y', b: ['1'], c: 1 }), [
    'a has other placeholders',
    'b has 1 entries instead of 2',
    'c is not in the Turkish text',
  ]);
  assert.deepEqual(differences({ a: 'x' }, { a: ' ' }), ['a is empty']);
});

test('typographic marks, no shouting, no dashes between clauses', () => {
  for (const code of codes) {
    each(code, (text, where) => {
      assert.doesNotMatch(text, /["']|\.\.\./, `${where}: straight quote, straight apostrophe or three dots`);
      assert.doesNotMatch(text, /!/, `${where}: exclamation mark`);
      assert.doesNotMatch(text, / [-–—] /, `${where}: dash between words`);
      assert.doesNotMatch(text, / {2}/, `${where}: double space`);
    });
  }
});

test('French keeps its marks together with the word before', () => {
  each('fr', (text, where) => {
    assert.doesNotMatch(text.replace(/https?:\S+|mailto:\S+|page:\S+/g, ''), /[^\s\u00a0\u202f] ?[?!;:](?=\s|$)|« | »/, `${where}: needs a no-break space`);
  });
});

test('numbers stay with the word they count', () => {
  assert.match(content.tr.home.sos.text, /2\u00a0saniye/);
  assert.doesNotMatch(JSON.stringify(content), /\d \p{L}/u);
});

test('Arabic uses Western digits', () => {
  each('ar', (text, where) => assert.doesNotMatch(text, /[\u0660-\u0669\u06f0-\u06f9]/, where));
});

test('five people with five different letters, and the picture knows them', () => {
  for (const code of codes) {
    const { hero, mutual, daily, where, sos, care } = content[code].home;
    const names = hero.people.map((person) => person.name);
    assert.equal(names.length, 5);
    assert.equal(new Set([...names.map((name) => name[0]), mutual.figure.you[0]]).size, 6, `${code}: ${names}`);
    for (const name of names) assert.ok(name.length <= 8, `${code}: ${name} is too long for a panel`);
    assert.equal(mutual.figure.other, names[2]);
    assert.ok(mutual.figure.switch.includes(names[2]) && care.figure.from.includes(names[2]), `${code}: the mother`);
    assert.ok(where.figure.title.includes(names[3]), `${code}: the son`);
    assert.ok(sos.figure.title.includes(names[4]), `${code}: the daughter`);
    for (const item of daily.figure.items) assert.ok(item.who === '' || names.includes(item.who), `${code}: ${item.who}`);
  }
});

test('long texts carry the same date, links and gaps in every language', () => {
  const links = (blocks) => [...JSON.stringify(blocks).matchAll(/\]\(([^)]+)\)|\{\{(\w+)\}\}/g)].map((match) => match[1] ?? match[2]).sort();
  for (const name of TEXT_FILES) {
    const master = content.tr[name];
    for (const code of codes) {
      const { meta, blocks } = content[code][name];
      assert.equal(meta.updated, master.meta.updated, `${code}/${name}`);
      assert.deepEqual(links(blocks), links(master.blocks), `${code}/${name}`);
      for (const key of ['title', 'description', ...(name === 'help' ? [] : ['controllerMissing', 'addressMissing'])]) assert.ok(meta[key], `${code}/${name}: ${key}`);
      assert.equal(Boolean(meta.binding), code !== 'tr' && /privacy|terms/.test(name), `${code}/${name}: only translations say that the Turkish text is binding`);
    }
  }
});

test('the terms have the date that the app sends when somebody accepts them', () => {
  const app = join(import.meta.dirname, '../../app/lib/domain/session/consent.dart');
  // The image and a copy of this folder alone have no app next to them.
  if (!existsSync(app)) return;
  assert.equal(/\bterms\('([\d-]+)'\)/.exec(readFileSync(app, 'utf8'))?.[1], content.tr.terms.meta.updated);
});

test('there is one licence for everything, no second plan', () => {
  for (const code of codes) each(code, (text, where) => assert.doesNotMatch(text, /Fambrella\sPlus/i, where));
});

test('the rule of the silent SOS is public, in the same words everywhere', () => {
  for (const name of ['help', 'privacy', 'terms']) {
    assert.match(JSON.stringify(content.tr[name]), /Bir üye, acil durumda ailede kimin haber alacağını kendisi seçebilir\./, name);
    assert.match(JSON.stringify(content.en[name]), /In an emergency a member can choose who in the family is told\./, name);
  }
});
