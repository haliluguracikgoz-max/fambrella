#!/usr/bin/env node
// A family that lives next to your own phone or emulator: `node tool/sim/family.mjs`, then type `help`.

import { once } from 'node:events';
import { connect } from 'node:net';
import { clearLine, createInterface, cursorTo } from 'node:readline';
import { parseArgs } from 'node:util';
import { arrive, comeBack, moveIn } from './family/begin.mjs';
import { obey, understand } from './family/commands.mjs';
import { ZONE } from './family/days.mjs';
import { GUEST, Guests } from './family/guests.mjs';
import { within } from './family/life.mjs';
import { Dev } from './lib/dev.mjs';
import { startServer } from './lib/server.mjs';
import { addDays, dayOf, momentOf, ms, sleep, timeOf } from './lib/time.mjs';

const PORT = 8787; // where the app in the emulator looks for its server
const WEEK = ms('7 d');

const USAGE = `node tool/sim/family.mjs [options]

Without options it starts a server of its own on port ${PORT}. The first time the family has just lived through a week,
later it goes on where it was.

  --fresh           begins anew
  --at <hh:mm>      lets the day begin at another time, only on its own server
  --api <address>   moves into a server that is running already, without a past
  --history         gives it a week there too and moves the clock of that server for it`;

/** Something to be said instead of an error with its stack. */
class Halt extends Error {}

/** What has to be ended. */
const at = { server: null, family: null, life: null, prompt: null };

/** Above the line that is being typed. */
function print(text) {
  if (process.stdout.isTTY) {
    cursorTo(process.stdout, 0);
    clearLine(process.stdout, 0);
  }
  console.log(text);
  at.prompt?.prompt(true);
}

const calendar = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONE });
const dayName = (moment) => calendar.format(moment);

/** One quiet line that says how far time has run ahead. */
let shown = '';
function progress(moment) {
  if (process.stdout.isTTY) {
    cursorTo(process.stdout, 0);
    process.stdout.write(`${dayName(moment)}, ${timeOf(moment, ZONE)}`);
    clearLine(process.stdout, 1);
  } else if (shown !== dayName(moment)) {
    console.log(shown = dayName(moment));
  }
}

async function taken(port) {
  const socket = connect(port, '127.0.0.1');
  const answer = await Promise.race([once(socket, 'connect').then(() => true), sleep('2 s')]).catch(() => false);
  socket.destroy();
  return !!answer;
}

/** On a server of its own, which keeps the family from one start to the next. */
async function atHome({ fresh = false, at: time }) {
  if (await taken(PORT)) {
    throw new Halt(`Port ${PORT} is in use. If that is our server, the family can move in there:
node tool/sim/family.mjs --api http://localhost:${PORT}`);
  }
  const open = async (options) => {
    at.server = await startServer({ purpose: 'family', port: PORT, ...options });
    at.family = await arrive(at.server.api, print);
  };
  await open({ fresh });
  const before = fresh ? null : await at.family.look();
  if (before && before.seen - before.since > 0.9 * WEEK) return again(before, time);

  if (!fresh) { //          the clock may only go back while the database is empty
    if (before) print('The last start was stopped in the middle of the week, so it begins anew.');
    at.family.run.end();
    await at.server.stop();
    await open({ fresh: true });
  }
  print('The family moves in seven days ago and lives through the week. That takes a few minutes.');
  const end = time ? () => momentOf(dayOf(Date.now(), ZONE), time, ZONE) : Date.now;
  await at.family.run.world.start(end() - WEEK);
  return moveIn(at.family, { tell: print, end, progress });
}

/** The family of an earlier start goes on, if need be later than it is: its clock may have been moved ahead. */
async function again({ seen }, time) {
  const { world } = at.family.run;
  if (seen > world.now()) await world.start(seen + ms('1 s'));
  const life = await comeBack(at.family, { tell: print, seen });
  if (time) {
    const today = dayOf(life.now(), ZONE);
    const later = momentOf(today, time, ZONE);
    await life.pass(later > life.now() ? later : momentOf(addDays(today, 1), time, ZONE), progress);
  }
  return life;
}

/** On a server somebody else has started. Its clock stays as it is, unless a past is wanted. */
async function asGuest({ api, fresh, history, at: time }) {
  if (time) throw new Halt('--at moves the clock, which is only possible on its own server.');
  const address = api.replace(/\/$/, '');
  if (!(await new Dev(address).there().catch(() => false))) {
    throw new Halt(`There is no server at ${address}, or it does not run with APP_ENV=development.`);
  }
  at.family = await arrive(address, print);
  const before = await at.family.look();
  if (before && fresh) await at.family.leaveNothing();
  if (before && !fresh) {
    if (history) throw new Halt('The family lives there already. With --fresh as well it begins anew.');
    return comeBack(at.family, { tell: print, seen: before.seen });
  }
  if (!history) return moveIn(at.family, { tell: print });

  print(`The clock of ${address} goes back by seven days now, and the family lives through them.
Only an empty database stands that: whatever else is there will see time jump. Ctrl+C within 5 seconds stops it.`);
  await sleep('5 s');
  const { world } = at.family.run;
  const ahead = world.now() - Date.now();
  await world.start(world.now() - WEEK);
  return moveIn(at.family, { tell: print, end: () => Date.now() + ahead, progress });
}

async function greeting({ family, now, troubles }) {
  const { api } = family.run;
  const { code } = await family.invite();
  const emulator = api.endsWith(`:${PORT}`) ? `, for the emulator http://10.0.2.2:${PORT}` : '';
  return `
The Yılmaz family lives at ${api}${emulator}. It is ${dayName(now)}, ${timeOf(now, ZONE)}.
${troubles.length ? `\nThe server did not accept ${troubles.length} things on the way, first of all: ${troubles[0]}\n` : ''}
Take part with a real phone or an emulator:
  as somebody new   sign in with ${GUEST}, the code appears here; then take the invitation ${code}
  as one of them    play ayse, and back ayse afterwards

help shows what else can be typed. Ctrl+C ends it.
`;
}

let ending = false;
async function end(code = 0) {
  if (ending) process.exit(1); // pressed twice
  ending = true;
  if (at.life) at.life.over = true;
  at.prompt?.close();
  at.family?.run.end();
  await at.server?.stop();
  process.exit(code);
}

async function main() {
  let options;
  try {
    const flag = { type: 'boolean' };
    const text = { type: 'string' };
    options = parseArgs({ options: { api: text, history: flag, fresh: flag, at: text, help: flag } }).values;
    const isTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(options.at ?? '00:00');
    if (!isTime) throw new Error(`--at needs a time such as 14:05, not ${options.at}`);
  } catch (error) {
    throw new Halt(`${error.message}\n\n${USAGE}`);
  }
  if (options.help) return console.log(USAGE);

  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => end());
  const life = at.life = await (options.api ? asGuest(options) : atHome(options));
  const guests = new Guests({ life, tell: print });
  await guests.begin();
  print(await greeting({ family: life.family, now: life.now(), troubles: life.troubles }));

  const context = { life, guests, own: !options.api, progress };
  at.prompt = createInterface({ input: process.stdin, output: process.stdout, prompt: process.stdout.isTTY ? '> ' : '' });
  at.prompt.on('SIGINT', () => end());
  at.prompt.on('close', () => process.stdin.isTTY && end());
  at.prompt.on('line', async (line) => {
    if (understand(line).command === 'quit') {
      await within('5 s', life.turn(() => {})); // what was typed before is still done, unless the server is away
      await end();
    } else if (line.trim()) print(await life.turn(() => obey(context, line)));
    else at.prompt.prompt();
  });
  at.prompt.prompt();
  life.aloud = true;
  await life.live(() => guests.look());
}

main().catch(async (error) => {
  if (ending) return;
  print(error instanceof Halt ? error.message : error.stack);
  await end(1);
});
