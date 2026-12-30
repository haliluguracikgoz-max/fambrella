// The frame of the acceptance tests: every test proves a sentence of the documents, quoted word for word. A sentence that
// changed there no longer fits its test, and one that nobody quotes is reported as open.

import { readFileSync, readdirSync } from 'node:fs';
import { errorsIn } from './logged.mjs';
import { Run } from './people.mjs';
import { ms, sleep } from './time.mjs';

const DOCS = new URL('../../../docs/', import.meta.url);
const TESTS = new URL('../accept/', import.meta.url);

/** Without the marks of Markdown, so that a quote is found however it is written there. */
const plain = (text) => text.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();

/** The chapters of FEATURES.md by their headings. What stands before the first one is '0'. */
const chapters = new Map(readFileSync(new URL('FEATURES.md', DOCS), 'utf8').split(/^## /m).map((text, i) => {
  const [heading, ...lines] = text.split('\n');
  return [i ? heading.trim() : '0', lines
    .map((line) => plain(line.replace(/^\s*(-|\d+\.|\|)\s+/, '')))
    .filter((line) => line && !/^\|?-{3}/.test(line))];
}));
/** The features have a number there, the subjects after them only a title. */
const headingOf = (number, title) => [...chapters.keys()].find((heading) => heading === title || heading.split('. ')[0] === String(number));
const others = readdirSync(new URL('api/', DOCS)).map((name) => plain(readFileSync(new URL(`api/${name}`, DOCS), 'utf8')))
  .concat(plain(readFileSync(new URL('ARCHITECTURE.md', DOCS), 'utf8')));

/** `[[start, end], …]` of the sentences in a line. */
function sentences(line) {
  const ends = [...line.matchAll(/[.!?:]"?(?=\s+["“(]?\p{Lu})/gu)].map((match) => match.index + match[0].length);
  return [0, ...ends].map((start, i) => [start, ends[i] ?? line.length]);
}

/** Whether these words stand in the documents. */
const isWritten = (quote) => [...chapters.values(), others].flat().some((text) => text.includes(quote));

/** The sentences of a chapter that none of these quotes touches. */
function open(heading, quotes) {
  return (chapters.get(heading) ?? []).flatMap((line) => {
    const touched = quotes.map((quote) => [line.indexOf(quote), quote.length]).filter(([at]) => at >= 0);
    return sentences(line)
      .filter(([start, end]) => !touched.some(([at, length]) => at < end - 2 && at + length > start + 2))
      .map(([start, end]) => line.slice(start, end).trim());
  });
}

/**
 * One chapter of the feature list, or a subject of its own from 25 on.
 *
 *   proves(sentence, async ({ household, newcomer, world, dev, … }) => …, { within: '2 min' })
 *   proves(sentence, async (…) => …, { alone: true })     on a server that has no other families: weeks go by
 *   proves(sentence, …, { alone: { env: { … }, today: true } })     with settings of its own, and with the time of today
 *   onPhone(sentence, reason)     cannot be seen from outside
 *   explains(sentence)            promises nothing that could be tested
 *   always(sentence)              is checked in every test, see `flaws`
 *   also(words, async (…) => …)   does not stand in the documents as such, but follows from them
 */
export function feature(number, title, write) {
  const tests = [];
  const add = (kind) => (words, work, { within = '90 s', alone = false } = {}) => tests.push({ kind, words, work, within, alone });
  const explained = [];
  write({ proves: add('proves'), onPhone: add('onPhone'), always: add('always'), also: add('also'), explains: (words) => explained.push(words) });
  const heading = headingOf(number, title);
  const quotes = tests.filter(({ kind }) => kind !== 'also').map(({ words }) => words).concat(explained).map(plain);
  return { number, title, tests, heading, open: open(heading, quotes), gone: quotes.filter((words) => !isWritten(words)) };
}

export async function allFeatures() {
  const names = readdirSync(TESTS).filter((name) => /^\d\d-.*\.mjs$/.test(name)).sort();
  const features = await Promise.all(names.map(async (name) => (await import(new URL(name, TESTS).href)).default));
  const forgotten = [...chapters.keys()].filter((heading) => !features.some((one) => one.heading === heading));
  if (forgotten.length) throw new Error(`Nobody tests ${forgotten.join(', ')} of FEATURES.md`);
  return features;
}

const EMERGENCIES = ['sos', 'siren', 'checkin', 'safety'];

/** What must be true of everything that arrives anywhere, whatever a test is about. */
function flaws(person) {
  const found = [];
  for (const { phone } of person.handsets) {
    if (!phone) continue;
    found.push(...phone.refusals.map((message) => `was refused: ${message}`));
    found.push(...phone.betrayals.map(({ type }) => `got ${type} during a silent SOS`));
    for (const { type, priority, notify, ...rest } of phone.envelopes.all()) {
      if (JSON.stringify({ type, notify, ...rest }).length > 16_384) found.push(`got ${type} with more than 16 KB`);
      if (!notify) continue;
      const { title, body, actions = [], channel } = notify;
      const texts = [title, body, ...actions.map(({ label }) => label)].filter((text) => text !== null && text !== undefined);
      const broken = texts.find((text) => /\{\w+[},]|undefined|\[object|^[a-z]+\.[a-zA-Z.]+$/.test(text));
      if (broken !== undefined) found.push(`reads "${broken}" on ${type}`);
      if (actions.length > 3) found.push(`got ${actions.length} buttons on ${type}`);
      if (priority === 'critical' && !EMERGENCIES.includes(channel)) found.push(`was woken by ${type} on "${channel}"`);
    }
  }
  return found.map((flaw) => `${person.name} ${flaw}`);
}

/** What must never stand in the log of the server: who somebody is, where they are, what they read, and every key to it. */
function told(person, lines) {
  const words = [person.name, person.email, person.number];
  const spots = [];
  for (const { app, phone } of person.handsets) {
    words.push(app.session?.accessToken, app.session?.refreshToken, phone?.token);
    for (const { data, notify } of phone?.envelopes.all() ?? []) {
      words.push(notify?.title, notify?.body, ...Object.entries(data ?? {}).filter(([key]) => /token$/i.test(key)).map(([, token]) => token));
    }
    for (const { body } of phone?.calls ?? []) spots.push(...(body?.points ?? []), body?.point);
  }
  const secrets = [...new Set(words)].filter((word) => typeof word === 'string' && word.length > 2);
  const cut = (value) => (Math.trunc(value * 1000) / 1000).toFixed(3);
  const places = [...new Set(spots.filter(Boolean).map(({ lat, lng }) => `${cut(lat)} ${cut(lng)}`))].map((pair) => pair.split(' '));
  return lines.flatMap((line) => {
    const word = secrets.find((secret) => line.includes(secret));
    if (word) return `"${word}" stands in the log: ${line.slice(0, 300)}`;
    return places.some(([lat, lng]) => line.includes(lat) && line.includes(lng)) ? `A position of ${person.name} stands in the log: ${line.slice(0, 300)}` : [];
  });
}

/** The last things that happened between these people and the server, for whoever has to find out why a test failed. */
export function trace(run, count = 14) {
  const all = [];
  for (const { name, handsets } of run.people) {
    for (const { app, phone, screen } of handsets) {
      for (const { at, what, status, body } of app.seen) all.push({ at, text: `${name}: ${what} → ${status}${problem(body)}` });
      for (const { at, method, path, status, answer } of phone?.calls ?? []) {
        all.push({ at: Date.parse(at), text: `${name}'s phone: ${method} ${path} → ${status}${problem(answer)}` });
      }
      for (const { at, type } of phone?.deliveries ?? []) all.push({ at, text: `${name}'s phone got ${type}` });
      for (const { type, at } of screen?.events.all() ?? []) if (at) all.push({ at: Date.parse(at), text: `${name}'s screen heard ${type}` });
    }
  }
  const lines = [];
  for (const { at, text } of all.sort((a, b) => a.at - b.at)) {
    const last = lines.at(-1);
    if (last?.text === text) last.times += 1; // somebody who looks again and again
    else lines.push({ at, text, times: 1 });
  }
  return lines.slice(-count).map(({ at, text, times }) => `${new Date(at).toISOString().slice(5, 19)} ${text}${times > 1 ? ` (${times} times)` : ''}`);
}

const problem = (body) => (body?.error ? ` ${body.error.code}: ${body.error.message}` : '');

/** Runs one test with people of its own. `{ state: 'proven' | 'failed' | 'missing', reason, trace, told }`; `told` is a diary. */
export async function prove({ kind, words, work, within }, { api, server }) {
  const quote = plain(words);
  if (kind !== 'also' && !isWritten(quote)) return { state: 'failed', reason: 'The documents no longer say so. Which words does this test prove now?' };
  if (kind === 'onPhone') return { state: 'onPhone', reason: work };
  if (kind === 'always') return { state: 'proven' };

  const run = new Run({ api });
  const { world, dev } = run;
  const before = server?.log.length;
  /** What the server wrote during this test. The last lines are still on their way when it ends. */
  const written = async () => {
    await sleep('200 ms');
    return server?.log.slice(before) ?? [];
  };
  const expected = [];
  const errors = (log) => errorsIn(log).filter((reason) => !expected.some((words) => reason.includes(words)));
  let late;
  try {
    await world.meet();
    const context = {
      run, world, dev, api, server, settled: () => run.settled(),
      somebody: (key) => run.somebody(key), newcomer: (key) => run.newcomer(key), household: (...args) => run.household(...args),
      /** The server has to write an error with these words into its log. */
      reports: (words) => expected.push(words),
    };
    await Promise.race([
      work(context),
      new Promise((_, failed) => (late = setTimeout(() => failed(new Error(`Not done after ${ms(within) / 1000} s`)), ms(within)))),
    ]);
    const log = await written();
    const found = [...run.people].flatMap((person) => [...flaws(person), ...told(person, log)]);
    if (found.length) throw new Error(found.slice(0, 5).join('\n'));
    const missing = expected.find((words) => !log.some((line) => line.includes(words)));
    if (missing) throw new Error(`The log does not say "${missing}"`);
    if (errors(log).length) throw new Error('Everything went well, but not inside the server');
    return { state: 'proven', told: run.told };
  } catch (error) {
    const log = await written();
    const [wrong] = errors(log);
    const unknown = log.some((line) => line.includes('"route":"unknown"'));
    const where = error.stack?.split('\n').find((line) => line.includes('/accept/'))?.match(/([\w-]+\.mjs:\d+)/)?.[1];
    const reason = `${error.message}${where ? ` (${where})` : ''}${wrong ? `\nThe server logged: ${wrong}` : ''}`;
    return { state: unknown ? 'missing' : 'failed', reason, trace: trace(run), told: run.told };
  } finally {
    clearTimeout(late);
    run.end();
  }
}
