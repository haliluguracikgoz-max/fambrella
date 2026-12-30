// How much can one server carry? Families whose members are all on their way at the same moment, on a server of its own.
//
//   node tool/sim/load.mjs                             200 families of five for five minutes, then more until it gives way
//   node tool/sim/load.mjs --families 20 --minutes 1   smaller
//   node tool/sim/load.mjs --steady                    without the second part
//
// Meant for a machine that has nothing else to do: `bash tool/check.sh load`. The virtual phones run in this process and
// need a processor of their own, and so does PostgreSQL.

import { randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { setTimeout as timer } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { SPOTS } from './family/tracks.mjs';
import { shift } from './lib/geo.mjs';
import { Run } from './lib/people.mjs';
import { startServer } from './lib/server.mjs';
import { ms } from './lib/time.mjs';
import { Database, Times, processOf } from './load/gauge.mjs';

const { values: options } = parseArgs({
  options: { families: { type: 'string', default: '200' }, minutes: { type: 'string', default: '5' }, steady: { type: 'boolean' } },
});
const FAMILIES = Number(options.families);
const ROLES = { ayse: 'owner', mehmet: 'admin', zeynep: 'child', can: 'child', nermin: 'elder' };
const WATCHING = 0.1; //         so many families have somebody looking at the map
const TOO_SLOW = 1000; //        ms, for 95 of 100 calls: from here on it has given way

/** How the five are on their way: metres in a second, and seconds between two reports (45 s or 75 m, as in device.md). */
const ON_FOOT = { motion: 'walking', speed: 1.4, every: 45 };
const BY_BUS = { motion: 'vehicle', speed: 8, every: 10 };
const HOW = { ayse: ON_FOOT, mehmet: BY_BUS, zeynep: ON_FOOT, can: BY_BUS, nermin: ON_FOOT };

const random = (from, to) => from + Math.random() * (to - from);
const one = (list) => list[Math.floor(Math.random() * list.length)];
const round = (value, digits = 0) => value.toFixed(digits);

/** Does this for every item, so many at the same time. */
async function forAll(items, atOnce, work) {
  const waiting = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (waiting.length) await work(waiting.shift());
  }));
}

const calls = new Times(); //      what a phone or an app waits for
const arrivals = new Times(); //   from the tap of one person to the phone of another
const count = () => calls.read().reduce((sum, kind) => sum + kind.count, 0);
const tapped = new Map();
const tap = (key, what) => tapped.set(key, { what, at: performance.now(), phones: new Set() });
const failed = new Map();
const limited = new Map(); //      refused because one person did something too often, which is as it should be
const plain = (text) => text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').slice(0, 110);
function note(error) {
  const list = error.status === 429 ? limited : failed;
  list.set(plain(error.message), (list.get(plain(error.message)) ?? 0) + 1);
}

let server = await startServer({ purpose: 'load', fresh: true });
const port = Number(new URL(server.api).port);
const database = await new Database(server.database).open();
const run = new Run({ api: server.api, patience: 1 });
await run.world.meet();
const life = new AbortController();
const log = []; //                 what the server wrote before it was started again
let pace = 1; //                   how many times as often as in real life

try {
  const families = await moveIn();
  const lives = Promise.all(families.map(live));
  console.log(`\nFor ${options.minutes} minutes everybody is on their way\n`);
  const stages = [await stage(ms(`${options.minutes} min`))];
  printCalls();
  while (!options.steady && stages.at(-1).most < TOO_SLOW && pace < 64) {
    pace *= 2;
    calls.clear();
    stages.push(await stage(ms('40 s')));
  }
  pace = 1;
  life.abort();
  await lives;
  printStages(stages);
  await printTables();
  await deploy();
  for (const [title, list] of [['Did not work', failed], ['Refused, because somebody did it too often', limited]]) {
    if (list.size) console.log(`\n${title}\n${[...list].map(([what, many]) => `${String(many).padStart(7)}  ${what}`).join('\n')}`);
  }
  const errors = [...log, ...server.log].filter((line) => line.includes('"level":"error"'));
  if (errors.length) console.log(`\nThe server logged ${errors.length} errors, first: ${errors[0].slice(0, 500)}`);
  process.exitCode = failed.size || errors.length ? 1 : 0;
} finally {
  life.abort();
  run.end();
  await database.close();
  await server.stop();
}

/** Waits, but not longer than life goes on. */
async function rest(seconds) {
  await timer(seconds * 1000, null, { signal: life.signal }).catch(() => {});
}

/** Everybody signs in and joins, as people do. That is a test of its own. */
async function moveIn() {
  const people = FAMILIES * Object.keys(ROLES).length;
  console.log(`${FAMILIES} families with ${people} people sign in and join`);
  const began = performance.now();
  const families = [];
  await forAll(Array.from({ length: FAMILIES }), 8, async () => {
    const family = await run.household(ROLES, { fresh: true });
    for (const person of Object.values(family)) measure(person);
    const corner = shift(one(Object.values(SPOTS).map(([lat, lng]) => ({ lat, lng }))), random(-6000, 6000), random(-6000, 6000));
    for (const [i, [kind, name]] of [['home', 'Ev'], ['school', 'Okul'], ['work', 'İş']].entries()) {
      await family.ayse.make('/places', { name, kind, ...shift(corner, i * 700, i * 400), radiusM: 150 });
    }
    for (const { phone } of Object.values(family)) phone.put(shift(corner, random(-900, 900), random(-900, 900)));
    families.push(family);
  });
  console.log(`   after ${round((performance.now() - began) / 1000)} s, ${round(people / ((performance.now() - began) / 1000), 1)} people in a second`);
  return families;
}

/** Notes how long every call takes, and when a message of somebody else arrives. */
function measure({ app, phone }) {
  const name = (path) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\?.*/, '');
  for (const caller of [app, phone]) {
    const ask = caller.ask.bind(caller);
    caller.ask = (method, path, body) => calls.of(`${method} ${name(path)}`, () => ask(method, path, body));
  }
  const add = phone.envelopes.add.bind(phone.envelopes);
  phone.envelopes.add = (envelope) => {
    const { type, data, notify } = envelope;
    const key = { 'chat.message': notify?.body?.match(/№\w+/)?.[0], 'sos.start': data?.sosId, 'siren.start': data?.sirenId }[type];
    const sent = tapped.get(key);
    if (sent && !sent.phones.has(phone)) {
      sent.phones.add(phone); // an alert may come once more, for example with who is coming
      arrivals.add(sent.what, performance.now() - sent.at);
    }
    add(envelope);
  };
}
/** One family until the end: everybody moves, somebody writes, looks at the map, asks, and now and then there is an alarm. */
async function live(family) {
  const people = Object.values(family);
  const again = async (seconds, work) => {
    await rest(random(0, seconds));
    while (!life.signal.aborted) {
      const began = performance.now();
      await work().catch(note);
      await rest(Math.max(0, seconds / pace - (performance.now() - began) / 1000));
    }
  };
  await Promise.all([
    ...Object.entries(HOW).map(([name, how]) => {
      let heading = random(0, 2 * Math.PI);
      return again(how.every, async () => {
        heading += random(-0.7, 0.7);
        const { phone } = family[name];
        const metres = how.speed * how.every;
        await phone.goTo(shift(phone.place, Math.cos(heading) * metres, Math.sin(heading) * metres), how);
      });
    }),
    again(60, async () => {
      const text = `Yoldayım №${randomUUID().slice(0, 8)}`;
      tap(text.match(/№\w+/)[0], 'a message');
      const writer = one(people);
      await writer.post(`/conversations/${writer.fid}/messages`, { id: randomUUID(), kind: 'text', body: text });
    }),
    again(240, () => openApp(one(people))),
    again(300, () => family.ayse.make('/checkins', { memberIds: [family.nermin.id] })),
    ...(Math.random() < WATCHING ? [watch(family.ayse)] : []),
    ...(Math.random() < 0.1 ? [again(150, () => sound(family))] : []),
    ...(Math.random() < 0.05 ? [again(200, () => emergency(family.zeynep))] : []),
  ]);
}

/** What the app loads when somebody opens it. */
async function openApp(person) {
  await calls.of('opening the app', () => Promise.all(
    ['', '/locations', '/feed', '/today', '/conversations'].map((path) => person.get(path)),
  ));
}

/** Holds the map open, so that the phones of the others report every few seconds. */
async function watch({ screen, fid }) {
  await screen.open().catch(note);
  screen.watch(fid);
}

async function sound({ mehmet, can }) {
  const id = randomUUID();
  tap(id, 'a siren');
  await mehmet.post('/sirens', { id, memberIds: [can.id], message: 'Telefona bak' });
  await can.phone.envelopes.next(({ data }) => data.sirenId === id, { within: '20 s', what: 'the siren' });
  if (can.phone.siren) await can.phone.answerSiren();
}

async function emergency({ phone }) {
  const id = randomUUID();
  tap(id, 'an SOS');
  await phone.sos({ id });
  await rest(30);
  await phone.safe();
}

/** Looks on for a while. */
async function stage(duration) {
  const probe = new Times();
  const [server0, database0, began] = [await processOf(server.pid), await database.read(), performance.now()];
  const seen = { memory: 0, working: 0, waiting: 0, open: 0, looks: 0 };
  const before = count();
  while (performance.now() - began < duration) {
    await probe.of('health', () => fetch(`${server.api}/health`).then((response) => response.text())).catch(note);
    if (seen.looks++ % 10 === 0) {
      const { working, waiting, open } = await database.connections();
      seen.memory = Math.max(seen.memory, (await processOf(server.pid)).memory);
      Object.assign(seen, { working: Math.max(seen.working, working), waiting: Math.max(seen.waiting, waiting), open });
    }
    await timer(200);
  }
  const [server1, database1, seconds] = [await processOf(server.pid), await database.read(), (performance.now() - began) / 1000];
  const reports = calls.read().find(({ kind }) => kind === 'POST /device/locations');
  return {
    pace, calls: (count() - before) / seconds, half: reports?.half ?? 0, most: reports?.most ?? 0,
    health: probe.read()[0], memory: seen.memory, processor: (server1.processor - server0.processor) / seconds,
    busy: (database1.busy - database0.busy) / seconds, transactions: (database1.transactions - database0.transactions) / seconds,
    ...{ working: seen.working, waiting: seen.waiting, open: seen.open },
  };
}

function printCalls() {
  const table = (title, times) => {
    console.log(`${title.padEnd(48)}${['count', 'half under', '95 % under', 'slowest'].map((cell) => cell.padStart(12)).join('')}`);
    for (const { kind, count: many, half, most, worst } of times.read()) {
      console.log(`   ${kind.padEnd(45)}${String(many).padStart(12)}${[half, most, worst].map((value) => `${round(value)} ms`.padStart(12)).join('')}`);
    }
  };
  table('Until a call was answered', calls);
  console.log();
  table('From the tap to the other phone', arrivals);
}

function printStages(stages) {
  const rows = {
    'as often as in real life': ({ pace: times }) => `${times} ×`,
    'calls in a second': ({ calls: many }) => round(many),
    'a position, half under': ({ half }) => `${round(half)} ms`,
    'a position, 95 % under': ({ most }) => `${round(most)} ms`,
    'a call that does nothing, 95 % under': ({ health }) => `${round(health.most)} ms`,
    'processors the server used': ({ processor }) => round(processor, 2),
    'memory of the server': ({ memory }) => `${round(memory)} MB`,
    'queries at the same time, on average': ({ busy }) => round(busy, 1),
    'the most connections that worked': ({ working, open }) => `${working} of ${open}`,
    'the most that waited for a lock': ({ waiting }) => String(waiting),
    'transactions in a second': ({ transactions }) => round(transactions),
  };
  console.log(`\nWhat gives way first (${cpus().length} processors for everything together)`);
  for (const [name, read] of Object.entries(rows)) console.log(`   ${name.padEnd(40)}${stages.map((stage_) => read(stage_).padStart(10)).join('')}`);
}

/** Tables that are read from beginning to end get slower with every family that joins. */
async function printTables() {
  const { tables, size, deadlocks } = await database.read();
  const slow = Object.entries(tables).filter(([, { rows, scanned }]) => rows > 100 && scanned > rows * 50)
    .sort(([, a], [, b]) => b.scanned - a.scanned).slice(0, 8);
  console.log(`\nThe database holds ${round(size)} MB, ${deadlocks} deadlocks`);
  if (slow.length) console.log('Read from beginning to end');
  for (const [name, { rows, scans, scanned }] of slow) {
    console.log(`   ${name.padEnd(28)}${round(scans).padStart(10)} times${round(rows).padStart(10)} rows${round(scanned / 1e6, 1).padStart(10)} million rows read`);
  }
}

/** A new version goes online: every phone loses its connection and comes back. */
async function deploy() {
  const phones = [...run.world.phones];
  await server.stop();
  log.push(...server.log);
  const began = performance.now();
  server = await startServer({ purpose: 'load', port });
  const up = performance.now();
  const missing = () => phones.filter(({ link }) => !link.ready).length;
  const milestones = [];
  for (const part of [0.5, 0.95, 1]) {
    while (missing() > phones.length * (1 - part) && performance.now() - up < 180_000) await timer(100);
    milestones.push(`${part * 100} % after ${round((performance.now() - up) / 1000)} s`);
  }
  const { memory } = await processOf(server.pid);
  console.log(`\nA restart took ${round((up - began) / 1000)} s. Then all ${phones.length} phones came back: ${milestones.join(', ')}; ${missing()} are missing, ${round(memory)} MB`);
}
