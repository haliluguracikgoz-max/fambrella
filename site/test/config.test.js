import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprints, readConfig } from '../src/config.js';

const HEX = 'ab'.repeat(32);
const COLONS = Array(32).fill('AB').join(':');

test('fingerprints may be written with or without colons', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.deepEqual(fingerprints(undefined), []);
  assert.deepEqual(fingerprints(HEX), [COLONS]);
  assert.deepEqual(fingerprints(`${COLONS}, ${HEX}\n${'cd'.repeat(32)}`), [COLONS, Array(32).fill('CD').join(':')]);
  assert.deepEqual(fingerprints('not a fingerprint'), []);
});

test('addresses come from the environment and lose their last slash', (t) => {
  t.mock.method(console, 'warn', () => {});
  const config = readConfig({ PUBLIC_URL: 'https://www.fambrella.online/', API_BASE: 'http://api.railway.internal:8080', PLAY_URL: 'javascript:alert(1)', PORT: '8080' });
  assert.equal(config.publicUrl, 'https://www.fambrella.online');
  assert.equal(config.host, 'www.fambrella.online');
  assert.equal(config.apiBase, 'http://api.railway.internal:8080');
  assert.equal(config.playUrl, null);
  assert.equal(config.port, 8080);
  assert.equal(config.temporary, false);
});

test('the site has every part unless a variable says false, like the app', () => {
  assert.deepEqual(readConfig({}).has, { health: true, billing: true, alarms: true, sms: true });
  assert.deepEqual(readConfig({ FB_HEALTH: 'false', FB_BILLING: 'true', LICENCE_ALARMS: 'closed', FB_SEND_SMS: ' FALSE ' }).has, { health: false, billing: true, alarms: false, sms: false });
});

test('the support address can be changed in one place', () => {
  assert.equal(readConfig({}).support, 'support@fambrella.online');
  assert.equal(readConfig({ SUPPORT_EMAIL: 'help@example.com' }).support, 'help@example.com');
});

test('on Railway the address is found without help and kept out of search engines', () => {
  const config = readConfig({ RAILWAY_PUBLIC_DOMAIN: 'web-production-1234.up.railway.app' });
  assert.equal(config.publicUrl, 'https://web-production-1234.up.railway.app');
  assert.equal(config.temporary, true);
});
