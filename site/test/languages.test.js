import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choose, fromHeader, pathOf } from '../src/languages.js';

test('the browser decides by weight, then by order', () => {
  assert.equal(fromHeader('de-AT,de;q=0.9,en;q=0.8'), 'de');
  assert.equal(fromHeader('en;q=0.5,fr;q=0.9'), 'fr');
  assert.equal(fromHeader('pt-PT,pt;q=0.9'), 'pt');
  assert.equal(fromHeader('AR-eg'), 'ar');
  assert.equal(fromHeader('nl-NL,nl;q=0.9,de;q=0.4'), 'de');
});

test('a reader whose languages we do not have gets English', () => {
  assert.equal(fromHeader('nl-NL,nl;q=0.9'), 'en');
  assert.equal(fromHeader('*'), 'en');
  assert.equal(fromHeader('de;q=0,ja'), 'en');
});

test('without a header nothing is guessed', () => {
  assert.equal(fromHeader(undefined), null);
  assert.equal(fromHeader(''), null);
  assert.equal(choose({}), 'tr');
  assert.equal(choose({}, 'en'), 'en');
});

test('the address beats the earlier choice, which beats the browser', () => {
  assert.equal(choose({ query: 'fr', cookie: 'de', header: 'es' }), 'fr');
  assert.equal(choose({ query: 'xx', cookie: 'de', header: 'es' }), 'de');
  assert.equal(choose({ query: null, cookie: 'zz', header: 'es' }), 'es');
});

test('Turkish lives at the root, the others under their code', () => {
  assert.equal(pathOf('home', 'tr'), '/');
  assert.equal(pathOf('privacy', 'tr'), '/gizlilik');
  assert.equal(pathOf('home', 'ar'), '/ar/');
  assert.equal(pathOf('delete', 'de'), '/de/delete-account');
});
