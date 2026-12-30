// All texts, by language. A missing or extra piece stops the start instead of showing a hole to a reader.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES, DEFAULT } from './languages.js';
import { parse, shape } from './markdown.js';
import { ALL_ON, pick, sift } from './switches.js';

export const JSON_FILES = ['site', 'home', 'invite', 'form'];
export const TEXT_FILES = ['help', 'privacy', 'terms', 'delete'];

/** A number stays on the line of the word it counts: no "30" at the end of one line and "days" on the next. */
const read = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/(\d) (?=\p{L})/gu, '$1\u00a0');

/** Lists what differs in structure between two values: missing keys, other lengths, other placeholders. */
export function differences(master, other, path = '') {
  if (typeof master === 'string' && typeof other === 'string') {
    const marks = (text) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
    if (other.trim() === '' && master.trim() !== '') return [`${path} is empty`];
    return marks(master) === marks(other) ? [] : [`${path} has other placeholders`];
  }
  if (typeof master !== typeof other || Array.isArray(master) !== Array.isArray(other)) return [`${path} has another type`];
  if (master === null || typeof master !== 'object') return [];
  if (Array.isArray(master) && master.length !== other.length) return [`${path} has ${other.length} entries instead of ${master.length}`];
  const keys = new Set([...Object.keys(master), ...Object.keys(other)]);
  return [...keys].flatMap((key) => {
    const at = path ? `${path}.${key}` : key;
    if (!(key in other)) return [`${at} is missing`];
    if (!(key in master)) return [`${at} is not in the Turkish text`];
    return differences(master[key], other[key], at);
  });
}

/** `on` says which parts the texts have; see switches.js. */
export function loadContent(folder, codes = LANGUAGES.map((language) => language.code), on = ALL_ON) {
  const all = {};
  for (const code of codes) {
    all[code] = {};
    const load = (file, prepare) => {
      try {
        return prepare(read(join(folder, code, file)));
      } catch (error) {
        throw new Error(`${code}/${file}: ${error.message}`, { cause: error });
      }
    };
    for (const name of JSON_FILES) all[code][name] = load(`${name}.json`, (text) => sift(JSON.parse(text), on));
    for (const name of TEXT_FILES) all[code][name] = load(`${name}.md`, (text) => parse(pick(text, on)));
  }

  const problems = [];
  const master = all[DEFAULT];
  for (const code of codes.filter((c) => c !== DEFAULT)) {
    for (const name of JSON_FILES) problems.push(...differences(master[name], all[code][name]).map((p) => `${code}/${name}.json: ${p}`));
    for (const name of TEXT_FILES) {
      const [a, b] = [shape(master[name].blocks), shape(all[code][name].blocks)];
      const at = a.findIndex((block, i) => block !== b[i]);
      if (at !== -1 || a.length !== b.length) {
        const i = at === -1 ? a.length : at;
        problems.push(`${code}/${name}.md: block ${i + 1} is ${b[i] ?? 'missing'} but ${a[i] ?? 'nothing'} in Turkish`);
      }
    }
  }
  if (problems.length > 0) throw new Error(`The texts do not match:\n  ${problems.join('\n  ')}`);
  return all;
}
