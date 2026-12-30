// What becomes of an emergency while a new version of the server takes over? Two servers on one database, in front of them
// what stands in front of them at Railway, and in every half second of the change somebody who calls for help.
//
//   node tool/sim/handover.mjs                     somebody every half second, with the times measured at Railway
//   node tool/sim/handover.mjs --every 1500        fewer of them, for a PC on which others work too
//   node tool/sim/handover.mjs --edge both         while both run, new connections go to the one or the other

import { randomUUID } from 'node:crypto';
import { setTimeout as timer } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { Edge } from './lib/edge.mjs';
import { errorsIn } from './lib/logged.mjs';
import { Run } from './lib/people.mjs';
import { startServer } from './lib/server.mjs';
import { Times } from './load/gauge.mjs';

const { values: options } = parseArgs({
  options: { every: { type: 'string', default: '500' }, edge: { type: 'string', default: 'new' }, overlap: { type: 'string', default: '5000' } },
});
const EVERY = Number(options.every);
const OVERLAP = Number(options.overlap); // from "ready" to SIGTERM: 5.0 to 5.4 s in the log of Railway
const AFTER = 25_000; //                    so long after SIGTERM the last one calls
const PATIENCE = 45_000; //                 whatever has not arrived by then counts as lost

const sos = { name: 'an SOS on the phones of the others', late: 1500, rings: true };
const coming = { name: '"Geliyorum" on the phone in danger', late: 1500 };
const report = { name: 'who was not reached, due after 10 s', late: 3500 }; // jobs are looked for every 2 s
const siren = { name: 'a siren on the phone it is for', late: 1500, rings: true };
const found = { name: '"Buradayım" on the screen of who rang it', late: 1500 };
const seen = new Map([sos, coming, report, siren, found].map((what) => [what, []]));

const began = performance.now();
const say = (text) => console.log(`${((performance.now() - began) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const clock = () => performance.now();
let ended = null; // when the old server was told to stop
const wanted = Math.ceil((10_000 + OVERLAP + AFTER) / EVERY); // the new one needs up to ten seconds to start
const failed = []; // what somebody saw as an error in the app
const STORIES = [calls, callsInVain, rings];

const edge = await new Edge().open();
const old = await startServer({ purpose: 'handover', fresh: true, env: { API_URL: edge.api } });
edge.ports = [Number(new URL(old.api).port)];
const run = new Run({ api: edge.api, patience: 1 });
let young;
const watching = new AbortController();

try {
  await run.world.meet();
  say(`${wanted} families move in`);
  const families = [];
  let left = wanted;
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (left-- > 0) families.push(await run.household({ ayse: 'owner', mehmet: 'admin', zeynep: 'child' }, { fresh: true }));
  }));
  for (const { ayse, mehmet, zeynep } of families) {
    for (const { phone } of [ayse, mehmet, zeynep]) phone.put({ lat: 41.01, lng: 28.97 });
    await ayse.screen.open();
  }
  await run.settled();
  const gaps = [...run.world.phones].map(watchGap);
  const http = askAllTheTime();

  say('the new server starts');
  const change = (async () => {
    young = await startServer({ purpose: 'handover', env: { API_URL: edge.api } });
    say('the new one answers');
    const port = Number(new URL(young.api).port);
    edge.ports = options.edge === 'both' ? [...edge.ports, port] : [port];
    await timer(OVERLAP);
    say('SIGTERM');
    edge.ports = [port];
    ended = clock();
    await old.stop();
    say('the old one is gone');
    return clock() - ended;
  })();
  const stories = [];
  while (families.length && (ended === null || clock() < ended + AFTER)) {
    const story = STORIES[stories.length % STORIES.length];
    stories.push(story(families.pop()).catch((error) => say(`${story.name}: ${error.message}`)));
    await timer(EVERY);
  }
  if (!families.length) say('no family is left, the last seconds are not looked at');
  const gone = await change;
  await Promise.all(stories);
  watching.abort();
  print(gone, gaps.flatMap((gap) => gap()), await http);
} finally {
  watching.abort();
  run.end();
  await Promise.all([old.stop(), young?.stop()]);
  edge.close();
}

/** Notes how long it took until something arrived, and whether an alarm rang a second time. */
async function expect(what, inbox, match, since, due = 0) {
  const item = await inbox.next(match, { within: PATIENCE, what: what.name }).catch(() => null);
  const took = item ? clock() - since - due : null;
  if (item) await timer(6000);
  // That somebody is coming is a state, which may be said again. An alarm may not.
  const isTwice = what.rings && inbox.all(match).length > 1;
  seen.get(what).push({ at: since + due, took, isTwice });
}

/** Zeynep calls for help, and Mehmet comes. */
async function calls({ ayse, mehmet, zeynep }) {
  const id = randomUUID();
  const since = clock();
  const mine = ({ type, data }) => type === 'sos.start' && data.sosId === id;
  const heard = Promise.all([ayse, mehmet].map(({ phone }) => expect(sos, phone.envelopes, mine, since)));
  void zeynep.phone.sos({ id });
  const alert = await mehmet.phone.alarms.next(mine, { within: PATIENCE });
  await timer(Math.max(0, since + 11_000 - clock())); // hers hears nothing about the others in the first ten seconds
  const pressed = clock();
  const answer = expect(coming, zeynep.phone.envelopes,
    ({ type, data }) => type === 'sos.reach' && data.coming.length > 0, pressed);
  await mehmet.phone.press(alert, 'Geliyorum');
  await Promise.all([heard, answer]);
}

/** Zeynep calls for help while the phones of the others do not ring: after ten seconds hers has to know. */
async function callsInVain({ ayse, mehmet, zeynep }) {
  for (const { phone } of [ayse, mehmet]) phone.guards.silentOverride = 'missing';
  const id = randomUUID();
  const since = clock();
  void zeynep.phone.sos({ id });
  await expect(report, zeynep.phone.envelopes, ({ type }) => type === 'sos.reach', since, 10_000);
}

/** Ayşe makes the phone of Zeynep ring, with the app in her hand, and Zeynep answers. */
async function rings({ ayse, zeynep }) {
  const id = randomUUID();
  const since = clock();
  const mine = ({ data }) => data?.sirenId === id;
  const heard = expect(siren, zeynep.phone.envelopes, (one) => one.type === 'siren.start' && mine(one), since);
  for (;;) {
    const answer = await ayse.post('/sirens', { id, memberIds: [zeynep.id], message: 'Telefona bak' }).catch((error) => error);
    if (!(answer instanceof Error)) break;
    failed.push({ at: clock(), text: answer.message }); // she sees that it did not work and tries again
    await timer(1000);
  }
  await zeynep.phone.alarms.next(mine, { within: PATIENCE });
  const pressed = clock();
  await zeynep.phone.answerSiren();
  const isAnswered = async () => (await ayse.list('/sirens').catch(() => [])).some((one) => one.id === id && one.targets[0].state === 'answered');
  while (!(await isAnswered()) && clock() - pressed < PATIENCE) await timer(100);
  seen.get(found).push({ at: pressed, took: clock() - pressed < PATIENCE ? clock() - pressed : null });
  await heard;
}

/** Whenever the phone has no connection. Returns a function that says how long, each time. */
function watchGap({ link }) {
  const list = [];
  let since = null;
  const look = setInterval(() => {
    if (!link.ready) since ??= clock();
    else if (since !== null) {
      list.push(clock() - since);
      since = null;
    }
  }, 20);
  return () => {
    clearInterval(look);
    return since === null ? list : [...list, clock() - since];
  };
}

/** An app that asks something ten times a second. What it gets instead of an answer somebody would see on the screen. */
async function askAllTheTime() {
  const wrong = [];
  let count = 0;
  while (!watching.signal.aborted) {
    const at = clock();
    const status = await fetch(`${edge.api}/health`).then((response) => response.arrayBuffer().then(() => response.status), () => 'no answer');
    count++;
    if (status !== 200) wrong.push({ at, text: status });
    await timer(100);
  }
  return { count, wrong };
}

function print(gone, gaps, http) {
  const spread = (values) => {
    const times = new Times();
    for (const value of values) times.add('all', value);
    const [all] = times.read();
    return all ? [all.half, all.most, all.worst].map((value) => `${Math.round(value)} ms`.padStart(12)).join('') : '';
  };
  console.log(`\nThe old server took ${Math.round(gone)} ms to stop\n`);
  console.log(`${''.padEnd(46)}${['count', 'half under', '95 % under', 'slowest', 'late', 'twice', 'lost'].map((cell) => cell.padStart(12)).join('')}`);
  for (const [what, list] of seen) {
    const numbers = [
      list.filter(({ took }) => took > what.late).length, list.filter(({ isTwice }) => isTwice).length, list.filter(({ took }) => took === null).length,
    ];
    console.log(`   ${what.name.padEnd(43)}${String(list.length).padStart(12)}${spread(list.filter(({ took }) => took !== null).map(({ took }) => took)).padStart(36)}${numbers.map((number) => String(number).padStart(12)).join('')}`);
  }
  console.log(`   ${'a phone without connection'.padEnd(43)}${String(gaps.length).padStart(12)}${spread(gaps)}`);
  const late = [...seen].flatMap(([what, list]) => list.filter(({ took, isTwice }) => took === null || took > what.late || isTwice)
    .map(({ at, took, isTwice }) => ({ at, text: `${what.name}: ${took === null ? 'never' : `after ${Math.round(took)} ms`}${isTwice ? ', twice' : ''}` })));
  const inOrder = (list) => list.sort((a, b) => a.at - b.at)
    .map(({ at, text }) => `${`${Math.round(at - ended)}`.padStart(8)} ms  ${text}`).join('\n');
  if (late.length) console.log(`\nLate, twice or lost, by the time before or after SIGTERM\n${inOrder(late)}`);
  if (failed.length) console.log(`\nDid not work at once in the app\n${inOrder(failed)}`);
  console.log(`\n${http.wrong.length} of ${http.count} questions of an app had no good answer\n${inOrder(http.wrong.slice(0, 20))}`);
  const errors = errorsIn([...old.log, ...young.log]);
  if (errors.length) console.log(`\nThe servers logged ${errors.length} errors, first: ${errors[0]}`);
  const bad = [...seen].some(([, list]) => list.some(({ took, isTwice }) => took === null || isTwice));
  process.exitCode = bad || errors.length ? 1 : 0;
}
