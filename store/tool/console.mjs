// The texts for the Play Console: are they short enough, and does the app still say these words?
//
//   node store/tool/console.mjs check [--strict]
//
// In store/console/*.md, what is pasted into the console stands between ```text max=500 and ```.
// The number is the most characters the field takes. Words of the app stand in "straight quotation
// marks" there, and everywhere in videos.md. Each of them must be an English text of the app, of a
// native package or of the phone itself (PHONE below).
//
// The app is still being written, so a missing word is only a warning. With --strict it is an
// error: run that before every submission.

import { existsSync, globSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONSOLE = join(ROOT, 'store', 'console');
const ALL_WORDS = ['videos.md'];

/** Buttons of Android, in the words of a Pixel. */
const PHONE = ['Allow', 'Allow all the time', 'While using the app'];

/** Every block to paste: { file, line, max, text }. */
function blocks(file, content) {
  const found = [];
  let open = null;
  content.split('\n').forEach((line, index) => {
    if (open && line.trim() === '```') {
      found.push({ ...open, text: open.lines.join('\n') });
      open = null;
    } else if (open) {
      open.lines.push(line);
    } else {
      const max = /^```text max=(\d+)\s*$/.exec(line);
      if (max) open = { file, line: index + 1, max: Number(max[1]), lines: [] };
    }
  });
  if (open) throw new Error(`${file}:${open.line} is never closed`);
  return found;
}

const quoted = (value) => [...value.matchAll(/"([^"\n]+)"/g)].map((match) => match[1]);

/** The end of the brace that opens at `from`. */
function closing(value, from) {
  let depth = 0;
  for (let i = from; i < value.length; i++) {
    if (value[i] === '{') depth++;
    else if (value[i] === '}' && --depth === 0) return i;
  }
  throw new Error(`Unbalanced braces in ${value}`);
}

/** All sentences a message can become: plurals and choices give one each, a value becomes null. */
function variants(message) {
  const at = message.indexOf('{');
  if (at < 0) return [[message]];
  const end = closing(message, at);
  const inner = message.slice(at + 1, end);
  const choice = /^\s*\w+\s*,\s*(?:plural|select|selectordinal)\s*,/.exec(inner);
  const middles = [];
  if (choice) {
    for (let i = choice[0].length; i < inner.length; ) {
      const start = inner.indexOf('{', i);
      if (start < 0) break;
      const stop = closing(inner, start);
      middles.push(...variants(inner.slice(start + 1, stop)));
      i = stop + 1;
    }
  } else {
    middles.push([null]);
  }
  const rests = variants(message.slice(end + 1));
  return middles.flatMap((middle) => rests.map((rest) => [message.slice(0, at), ...middle, ...rest]));
}

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Without marks for links, with straight apostrophes and ordinary spaces. */
const bare = (part) => part.replace(/<[^>]+>/g, '').replaceAll('’', "'").replaceAll('\u00A0', ' ');

/** A sentence as a pattern. Without two letters of its own it would fit everything, so it does not count. */
function pattern(parts) {
  if (!/\p{L}.*\p{L}/u.test(parts.filter((part) => part !== null).map(bare).join(''))) return [];
  return [new RegExp(`^${parts.map((part) => (part === null ? '.+' : escape(bare(part)))).join('')}$`)];
}

/** The English texts of the app and of its native parts, as patterns. */
function appWords() {
  const words = [];
  const l10n = join(ROOT, 'app', 'l10n');
  for (const file of existsSync(l10n) ? readdirSync(l10n).filter((name) => name.endsWith('_en.arb')) : []) {
    for (const [key, value] of Object.entries(JSON.parse(readFileSync(join(l10n, file), 'utf8')))) {
      if (!key.startsWith('@') && typeof value === 'string') words.push(...variants(value).flatMap(pattern));
    }
  }
  const native = globSync(['packages/*/android/src/main/res/values/strings.xml', 'wear/app/src/main/res/values/strings.xml'], { cwd: ROOT });
  for (const file of native) {
    for (const [, value] of readFileSync(join(ROOT, file), 'utf8').matchAll(/<(?:string|item)\b[^>]*>([\s\S]*?)<\/(?:string|item)>/g)) {
      const text = value.replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => String.fromCharCode(parseInt(code, 16))).replace(/\\(['"])/g, '$1').replaceAll('&amp;', '&').replaceAll('&lt;', '<');
      words.push(...pattern(text.split(/%(?:\d+\$)?[sd]/).flatMap((part, index) => (index ? [null, part] : [part]))));
    }
  }
  return words;
}

function check({ strict }) {
  const problems = [];
  const missing = [];
  const rows = [];
  const words = appWords();
  const known = (word) => PHONE.includes(word) || words.some((one) => one.test(bare(word)));

  for (const file of readdirSync(CONSOLE).filter((name) => name.endsWith('.md')).sort()) {
    const content = readFileSync(join(CONSOLE, file), 'utf8');
    const pasted = blocks(file, content);
    for (const { line, max, text } of pasted) {
      if (text.length > max) problems.push(`${file}:${line} has ${text.length} characters, at most ${max}`);
      if (/\*\*|`|\]\(/.test(text)) problems.push(`${file}:${line} has Markdown in it, which the console shows as it is`);
      if (text !== text.trim() || text === '') problems.push(`${file}:${line} is empty or starts or ends with a gap`);
      rows.push({ file, line, characters: text.length, 'at most': max });
    }
    const spoken = ALL_WORDS.includes(file) ? quoted(content) : pasted.flatMap(({ text }) => quoted(text));
    for (const word of new Set(spoken)) if (!known(word)) missing.push(`${file}: "${word}"`);
  }

  console.table(rows);
  if (missing.length) {
    const say = strict ? console.error : console.warn;
    say(`The app does not say these words${words.length ? '' : ' (no texts of the app found)'}:\n  ${missing.join('\n  ')}`);
  }
  if (problems.length) console.error(problems.join('\n'));
  if (problems.length || (strict && missing.length)) process.exit(1);
  console.log(`${rows.length} texts are short enough${missing.length ? `, ${missing.length} words to look up` : ', and the app says every word in them'}.`);
}

const [command, ...flags] = process.argv.slice(2);
if (command !== 'check' || flags.some((flag) => flag !== '--strict')) {
  console.error('node store/tool/console.mjs check [--strict]');
  process.exit(2);
}
check({ strict: flags.includes('--strict') });
