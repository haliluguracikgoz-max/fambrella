import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The fields of an object and how their types are written. One that may be missing ends with `?`. */
export type Fields = Record<string, string>;

const SOURCES = join(import.meta.dirname, '..');

/** The text from the brace at `start` to the one that closes it, without both. */
function inside(text: string, start: number): string {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(start + 1, i);
  }
  throw new Error('A brace is never closed');
}

/** `a: string; b?: { c: number }` as `{ a: 'string', 'b?': '{ c: number }' }` */
function fieldsOf(body: string): Fields {
  const fields: Fields = {};
  let depth = 0;
  let part = '';
  for (const letter of `${body};`) {
    if ('{([<'.includes(letter)) depth++;
    if ('})]>'.includes(letter)) depth--;
    if (letter !== ';' || depth > 0) {
      part += letter;
      continue;
    }
    const [, name, optional = '', type = ''] = /^\s*'?([\w.]+)'?(\?)?:\s*(.*)$/s.exec(part) ?? [];
    if (name) fields[`${name}${optional}`] = type.replaceAll(/\s+/g, ' ').trim();
    part = '';
  }
  return fields;
}

/**
 * What lives only as a type, read from the source: the entries that all modules add to the interface of this name,
 * each with the fields of its data. Null where the data is described somewhere else, by a schema for example.
 */
export function declared(name: string): Record<string, Fields | null> {
  const files = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.startsWith('testing'),
  );
  const text = files
    .map((file) => readFileSync(join(SOURCES, file), 'utf8'))
    .join('\n')
    .replaceAll(/\/\*.*?\*\/|\/\/[^\n]*/gs, '');

  const dataOf = (type: string): Fields | null => {
    if (/^Record<(never|string), never>/.test(type)) return {};
    if (type.startsWith('{')) return fieldsOf(inside(type, 0));
    const known = new RegExp(`(interface ${type}|type ${type} =) \\{`).exec(text);
    return known ? fieldsOf(inside(text, known.index + known[0].length - 1)) : null;
  };
  const entries = [...text.matchAll(new RegExp(`interface ${name} \\{`, 'g'))].flatMap((found) =>
    Object.entries(fieldsOf(inside(text, found.index + found[0].length - 1))),
  );
  return Object.fromEntries(
    entries.toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([key, type]) => [key, dataOf(type)]),
  );
}
