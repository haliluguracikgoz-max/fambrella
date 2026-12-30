import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const folder = join(import.meta.dirname, '../src/styles');

test('only logical properties, so Arabic mirrors by itself', () => {
  const physical = /(?<![\w-])(left|right|top|bottom|width|height|(min|max)-(width|height)|(margin|padding|border)-(left|right|top|bottom)[\w-]*|border-(top|bottom)-(left|right)-radius|float|clear)\s*:/;
  for (const name of readdirSync(folder)) {
    const css = readFileSync(join(folder, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*/g, '');
    for (const line of css.split('\n')) {
      assert.doesNotMatch(line, physical, `${name}: ${line.trim()}`);
      assert.doesNotMatch(line, /text-align:\s*(left|right)/, `${name}: ${line.trim()}`);
    }
  }
});

test('nothing is loaded from another host', () => {
  for (const name of readdirSync(folder)) {
    for (const [, address] of readFileSync(join(folder, name), 'utf8').matchAll(/url\(([^)]+)\)/g)) assert.match(address, /^\/fonts\//, name);
  }
});
