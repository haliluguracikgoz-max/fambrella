// Proves the features from the outside, with virtual phones against a real server:
//
//   node tool/sim/accept.mjs              everything, on a server of its own
//   node tool/sim/accept.mjs 11 15-17     only these numbers; 0 is signing in, from 24 on what concerns all features
//   node tool/sim/accept.mjs 3 --only 60  only the tests with these words
//   node tool/sim/accept.mjs 30 --tell    also what everybody in the long stories reads and hears, minute by minute
//   node tool/sim/accept.mjs --servers 4  the same on four servers at once, for a machine that has nothing else to do
//   node tool/sim/accept.mjs --open       lists the sentences nobody tests yet and the quotes that no longer stand in the
//                                         documents, without running anything
//   node tool/sim/accept.mjs --api http://localhost:8787     a server in development that runs already; its clock is moved
//
// Every test has a family of its own. On one server they run one after the other, because they all move the same clock. A
// test in which weeks go by has a server to itself, which otherwise lives through them for the families of all others.

import { parseArgs } from 'node:util';
import { allFeatures, prove } from './lib/accept.mjs';
import { Dev } from './lib/dev.mjs';
import { startServer } from './lib/server.mjs';

const START = '2027-03-01T09:00:00.000Z'; // a Monday, noon in Istanbul

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    api: { type: 'string' }, only: { type: 'string' }, servers: { type: 'string', default: '1' },
    open: { type: 'boolean' }, trace: { type: 'boolean' }, tell: { type: 'boolean' },
  },
});
const wanted = positionals.flatMap((text) => {
  const [from, to = from] = text.split('-').map(Number);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
});
const features = (await allFeatures()).filter(({ number }) => !wanted.length || wanted.includes(number));

const MARK = { proven: '✓', failed: '✗', missing: '○', onPhone: '·' };
const cut = (text, width) => (text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width));
const indent = (text, by) => text.split('\n').map((line) => ' '.repeat(by) + line).join('\n');

if (options.open) {
  for (const { number, title, open, gone } of features) {
    const lines = [...open.map((words) => `   untested    ${words}`), ...gone.map((words) => `   not there   ${words}`)];
    if (lines.length) console.log(`\n${number}  ${title}\n${lines.join('\n')}`);
  }
  process.exit();
}

const results = [];
const waiting = [...features];
const ends = await Promise.allSettled(Array.from({ length: options.api ? 1 : Number(options.servers) }, (_, i) => work(i)));
const broken = ends.find(({ status }) => status === 'rejected');
if (broken) throw broken.reason;
process.exitCode = table(results.sort((a, b) => a.number - b.number)) ? 0 : 1;
// Nothing may keep this process alive now, and with it the place of somebody else who waits for this machine.
setTimeout(() => {
  console.error(`Something was still open: ${process.getActiveResourcesInfo().join(', ')}`);
  process.exit();
}, 10_000).unref();

/** Takes one feature after the other, on a server of its own. */
async function work(i) {
  const purpose = `accept${i || ''}`;
  const server = options.api ? null : await startServer({ purpose, fresh: true });
  try {
    const api = options.api ?? server.api;
    const dev = new Dev(api);
    if (!(await dev.there())) throw new Error(`${api} has no development calls. Is it running with APP_ENV=development?`);
    if (server) await dev.setClock(START);
    while (waiting.length) await proveFeature(waiting.shift(), { api, server, purpose });
  } finally {
    await server?.stop();
  }
}

async function proveAlone(test, { purpose }) {
  const { env, today = false } = test.alone;
  const server = await startServer({ purpose: `${purpose}_alone`, fresh: true, env });
  try {
    if (!today) await new Dev(server.api).setClock(START);
    return await prove(test, { api: server.api, server });
  } finally {
    await server.stop();
  }
}

async function proveFeature({ number, title, tests, open }, where) {
  const count = { proven: 0, onPhone: 0, missing: 0, failed: 0, open: open.length };
  const lines = [`\n${number}  ${title}`];
  for (const test of tests.filter(({ words }) => !options.only || words.includes(options.only))) {
    const began = performance.now();
    const { state, reason, trace, told } = await (test.alone && where.server ? proveAlone(test, where) : prove(test, where));
    count[state]++;
    const seconds = (performance.now() - began) / 1000;
    lines.push(`   ${MARK[state]} ${cut(test.words.replace(/\*/g, ''), 110)}${seconds > 1 ? ` ${seconds.toFixed(0)} s` : ''}`);
    if (options.tell && told) lines.push(indent(told.join('\n'), 7), '');
    if (state === 'failed' || state === 'missing') {
      lines.push(indent(reason, 7));
      if (options.trace) lines.push(indent(trace?.join('\n') ?? '', 9));
      results.push({ number, words: test.words, state, reason });
    }
    if (options.servers === '1') console.log(lines.splice(0).join('\n')); // otherwise a whole feature at once
  }
  if (lines.length) console.log(lines.join('\n'));
  results.push({ number, title, count });
}

function table(results) {
  const rows = results.filter(({ count }) => count);
  const line = (number, title, ...cells) => `${String(number).padStart(3)}  ${cut(title, 52)}${cells.map((cell) => String(cell).padStart(11)).join('')}`;
  const sum = (state) => rows.reduce((total, { count }) => total + count[state], 0);
  const cells = (count) => ['proven', 'onPhone', 'missing', 'failed', 'open'].map((state) => count[state] || '');
  console.log(`\n${line('', '', 'proven', 'on a phone', 'not built', 'failed', 'untested')}`);
  for (const { number, title, count } of rows) console.log(line(number, title, ...cells(count)));
  console.log(line('', 'together', ...['proven', 'onPhone', 'missing', 'failed', 'open'].map(sum)));

  const failed = results.filter(({ state }) => state === 'failed');
  if (failed.length) {
    console.log('\nFailed');
    for (const { number, words, reason } of failed) console.log(`${String(number).padStart(3)}  ${words.replace(/\*/g, '')}\n${indent(reason.split('\n')[0], 5)}`);
  }
  console.log(`\n✓ proven   · only a phone can show it   ○ the server does not have it yet   ✗ failed\n"untested" are sentences of docs/FEATURES.md without a test: --open lists them.`);
  return failed.length === 0;
}
