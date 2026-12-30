#!/usr/bin/env node
// A day against a server on the internet: does the connection hold, does everything arrive, and how fast?
//
//   REVIEW_CODE=... node tool/sim/far.mjs                             a day against https://api.fambrella.online
//   REVIEW_CODE=... node tool/sim/far.mjs --hours 1 --every "5 min"   shorter
//
// There are no development calls there and every code is a real mail, so it signs in as an account of the testers of a
// shop and lives with the simulated member of that family. Not while a shop is testing: all testers share this family.
// The code comes from the environment, so that it stands in no list of processes. Ctrl+C ends it with the table.

import { parseArgs } from 'node:util';
import { shift } from './lib/geo.mjs';
import { Run } from './lib/people.mjs';
import { World, ms, sleep } from './lib/time.mjs';
import { Times } from './load/gauge.mjs';

const { values: options } = parseArgs({
  options: {
    api: { type: 'string', default: 'https://api.fambrella.online' }, email: { type: 'string', default: 'play@review.fambrella.online' },
    hours: { type: 'string', default: '24' }, every: { type: 'string', default: '15 min' },
  },
});
const code = process.env.REVIEW_CODE;
if (!code) {
  console.error('REVIEW_CODE is missing: the code of six digits that belongs to this account.');
  process.exit(2);
}

const CENTRE = { lat: 53.3445, lng: -6.2595 }; // of Dublin, not far from him
const TIME_TO_LOCK = ms('15 s'); // so long he waits before he does what he was asked for
const times = new Times();
const lost = [];
const clock = () => new Date().toISOString().slice(5, 19).replace('T', ' ');
const say = (text) => console.log(`${clock()}  ${text}`);

const run = new Run({ api: options.api, patience: 1 });
run.world = new World({ zone: 'Europe/Dublin' }); // nobody can move this clock
const kate = run.person({ name: 'Kate', lang: 'en', email: options.email, code });

/** What he is asked for in the chat, and what has to arrive on the phone. */
const WORDS = {
  siren: async (within) => {
    await kate.phone.alarms.next('siren.start', { within });
    return () => kate.phone.answerSiren();
  },
  ask: async (within) => {
    await kate.phone.envelopes.next('checkin.ask', { within });
    return () => kate.phone.ok();
  },
  sos: async (within) => {
    await kate.phone.alarms.next('sos.start', { within });
    return () => kate.phone.envelopes.next('sos.end', { within: '4 min' });
  },
  go: async (within) => {
    await kate.phone.envelopes.next(({ type, data }) => type === 'place.event' && data.kind === 'leave', { within, what: 'that he has left' });
    return () => kate.phone.envelopes.next(({ type, data }) => type === 'place.event' && data.kind === 'arrive', { within: '12 min', what: 'that he has arrived' });
  },
};

async function asks(word) {
  await times.of('a message to him', () => kate.post(`/conversations/${kate.fid}/messages`, { id: crypto.randomUUID(), kind: 'text', body: word }));
  const written = performance.now();
  const answer = await WORDS[word](word === 'go' ? '12 min' : '45 s'); // still on his way, he finishes it first
  times.add(`"${word}" on the phone, from the moment it was due`, performance.now() - written - TIME_TO_LOCK);
  await answer();
}

/** Her own SOS: he says that he is coming, ten seconds later. */
async function calls() {
  await times.of('her SOS until the server has it', () => kate.phone.sos());
  await kate.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.coming.length > 0, { within: '40 s', what: 'that he is coming' });
  await kate.phone.safe();
}

async function looks() {
  await times.of('opening the app', () => Promise.all(['', '/locations', '/feed', '/today'].map((path) => kate.get(path))));
  await kate.phone.goTo(shift(CENTRE, Math.random() * 400, Math.random() * 400), { motion: 'walking' });
}

const ROUND = [() => asks('siren'), () => asks('ask'), calls, () => asks('go'), () => asks('sos')];

await kate.signIn({ timezone: 'Europe/Dublin' });
const { memberships: [mine] } = await kate.app.get('/me');
Object.assign(kate, { fid: mine.family.id, id: mine.memberId });
await kate.screen.open();
await kate.phone.link.diary.next('welcome', { within: '20 s' });
say(`Signed in at ${options.api}.`);

let over = false;
process.once('SIGINT', () => (over = true));
const ends = Date.now() + ms(`${options.hours} h`);
const heart = setInterval(() => kate.phone.tick().catch((error) => lost.push(`${clock()}  a sign of life: ${error.message}`)), 15_000);

for (let round = 0; !over && Date.now() < ends; round++) {
  const next = Date.now() + ms(options.every);
  for (const [what, work] of [['looking', looks], ['asking', ROUND[round % ROUND.length]]]) {
    try {
      await work();
    } catch (error) {
      lost.push(`${clock()}  ${what}: ${error.message}`);
      say(lost.at(-1).slice(16));
      if (kate.phone.emergency) await kate.phone.safe().catch(() => {});
    }
  }
  if (round % 8 === 7) say(`${round + 1} rounds, ${lost.length} things went wrong, the connection was closed ${closings()} times.`);
  while (!over && Date.now() < Math.min(next, ends)) await sleep(500);
}
clearInterval(heart);

function closings() {
  return kate.phone.link.diary.all('closed').length;
}

console.log(`\n${''.padEnd(62)}${['count', 'half under', '95 % under', 'slowest'].map((cell) => cell.padStart(12)).join('')}`);
for (const { kind, count, half, most, worst } of times.read()) {
  console.log(`   ${kind.padEnd(59)}${String(count).padStart(12)}${[half, most, worst].map((value) => `${Math.round(value)} ms`.padStart(12)).join('')}`);
}
const refused = kate.phone.refusals;
console.log(`\nThe connection was closed ${closings()} times. ${lost.length} things did not arrive or failed, ${refused.length} calls of the phone were refused.`);
for (const line of [...lost, ...refused]) console.log(`   ${line}`);
await kate.app.signOut().catch(() => {});
run.end();
process.exitCode = lost.length + refused.length ? 1 : 0;
