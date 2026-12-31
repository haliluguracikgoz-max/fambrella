#!/usr/bin/env node
// Proves against the real server that an alert is never taken for a person: a phone lies there, locked and dark, an alert
// lights it up and opens its card, and nobody touches it. Then nothing may say that the person is well, and a question
// has to go on to the close contacts.
//
//   node packages/fb_alert/tool/nobody.mjs [question siren crash medicine]      all of them without a word
//
// The harness is on the phone already and may do everything (`prove.mjs <harness.apk> setup`). "crash" needs a debug
// build. ADB_SERIAL chooses the phone, PROOF_DIR where the pictures go. LOCK=none tries a phone without any lock screen;
// there Android says "unlocked" every time the screen lights up, also for our own alert. Otherwise the phone gets a PIN for
// as long as this takes. The clock of the server is moved, so the four quiet hours take a minute; from the moment an alert
// goes out the time is real.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { PORT as DATABASE_PORT } from '../../../tool/pg.mjs';
import { prescribe } from '../../../tool/sim/accept/stage.mjs';
import { Run } from '../../../tool/sim/lib/people.mjs';
import { startServer } from '../../../tool/sim/lib/server.mjs';
import { timeOf } from '../../../tool/sim/lib/time.mjs';

const pg = createRequire(new URL('../../../server/package.json', import.meta.url))('pg');
const APP = 'online.fambrella.harness';
const OUT = process.env.PROOF_DIR ?? fileURLToPath(new URL('../build/proof', import.meta.url));
/** What the harness signs in with. */
const TOKEN = 'mock-token';
/** How long nobody touches the phone after an alert, in seconds. */
const NOBODY = 25;
/** The one of all our proofs: `tool/clean-phone.sh` takes it away when a proof was cut short. */
const PIN = process.env.LOCK === 'none' ? null : '2580';
const wanted = process.argv.slice(2);

const adb = (args, options = {}) =>
  new Promise((done) => {
    const serial = process.env.ADB_SERIAL ? ['-s', process.env.ADB_SERIAL] : [];
    execFile('adb', [...serial, ...args], { timeout: 60_000, maxBuffer: 1 << 26, ...options }, (error, out, err) =>
      done(options.encoding ? out : `${out}${error ? err : ''}`.replaceAll('\r', '').trim()));
  });
const sh = (command) => adb(['shell', command]);
const tell = (what) => sh(`am broadcast -n ${APP}/.CommandReceiver --es do ${what}`);
const open = (path) => sh(`am start -W -a android.intent.action.VIEW -d 'fambrella://harness/${path}' ${APP}`);
const airplane = (on) => sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`);
const front = async () => (await sh('dumpsys activity activities')).match(/(?:topResumedActivity|ResumedActivity)[=:].*? (\S+\/\S+)/)?.[1] ?? '';
const isLit = async () => /mWakefulness=Awake/.test(await sh('dumpsys power'));
const isLocked = async () => /isKeyguardShowing=true|mKeyguardShowing=true/.test(await sh('dumpsys window | grep -i keyguard'));

async function until(check, ms, every = 300) {
  for (const end = Date.now() + ms; ;) {
    const value = await check();
    if (value || Date.now() > end) return value || null;
    await sleep(every);
  }
}

/** Keeps a picture and says how large it is: a black screen is no more than 20,000 bytes. */
async function picture(name) {
  mkdirSync(OUT, { recursive: true });
  const png = await adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' });
  writeFileSync(join(OUT, `${name}.png`), png);
  return png.length;
}

const begun = Date.now();
let failed = 0;
const say = (text) => console.log(`${String(Math.round((Date.now() - begun) / 1000)).padStart(4)} s  ${text}`);
function result(what, good, more = '') {
  if (!good) failed++;
  say(`${good ? 'ok  ' : 'FAIL'} ${what}${more && `: ${more}`}`);
}

// ------------------------------------------------------------------------------------------------ Nermin and her phone

const server = await startServer({ purpose: 'nobody', fresh: true });
const db = new pg.Client({ connectionString: `postgres://fambrella@127.0.0.1:${DATABASE_PORT}/${server.database}` });
await db.connect();
const run = new Run({ api: server.api });
const { world } = run;
const clock = (at) => (at ? timeOf(at, world.zone) + new Date(at).toISOString().slice(16, 19) : 'never');
const now = () => clock(world.now());

await world.meet();
const { ayse, mehmet, nermin } = await run.household({ ayse: 'owner', mehmet: 'adult', nermin: 'elder' });
await nermin.app.consent('health');
await world.until('08:50');
await nermin.setSafety(nermin, { inactivity: { enabled: true } });
await nermin.phone.use();
await run.settled();
// From here on the phone on the table is hers. Only the server's own copy of the token has to know.
nermin.phone.dispose();
const { deviceId } = nermin.phone;
await db.query('update devices set token_hash = $1 where id = $2', [createHash('sha256').update(TOKEN).digest('base64url'), deviceId]);

const state = async () => (await db.query('select last_activity_at as active, last_seen_at as seen, config_fetched_at as fetched from device_state where device_id = $1', [deviceId])).rows[0];
const question = async () => (await db.query('select * from checkins where to_id = $1 order by asked_at desc limit 1', [nermin.id])).rows[0];
/** How often a phone has told what its person does. The simulated ones of the others never do. */
const told = () => server.log.filter((line) => line.includes('/device/activity')).length;

/** Where the phone is, by its clock. The hours of a watch and the times of a medicine go by that. */
const zone = {
  before: await sh('getprop persist.sys.timezone'),
  set: (name) => sh(`settings put global auto_time_zone ${name === world.zone ? 0 : 1}; cmd alarm set-timezone ${name}`),
};

/** Locked and dark, with the app lying open below or not. */
async function lay({ below = false } = {}) {
  await sh('input keyevent WAKEUP; wm dismiss-keyguard');
  await sleep(1200);
  if (PIN && (await isLocked())) await sh(`input text ${PIN}; input keyevent ENTER`);
  await sleep(1500);
  if (below) await sh(`am start -W -n ${APP}/.MainActivity`);
  else await sh('input keyevent HOME');
  await sleep(1500);
  await sh('input keyevent SLEEP');
  await sleep(3000);
}

/** What the phone itself says of its connection. */
async function isConnected() {
  await tell('link');
  await sleep(300);
  return (await adb(['logcat', '-d', '-s', 'HARNESS:I'])).split('\n').findLast((line) => line.includes('link: LinkState('))?.includes('connected=true') ?? false;
}

/** The phone learns the time from the server when it connects. The clock has just been moved. */
async function setClock() {
  await airplane(true);
  await until(async () => !(await isConnected()), 15_000);
  await airplane(false);
  return until(isConnected, 60_000);
}

/** Waits for the card and then for some more time, and says whether anybody has taken the phone for a person. */
async function nobody(name, before, isThere) {
  const came = await until(isThere, 75_000);
  result(`${name}: it is on the phone`, came, `${now()}, ${(await front()).split('/').at(-1)}, screen ${(await isLit()) ? 'lit' : 'dark'}, ${(await isLocked()) ? 'lock screen below' : 'no lock screen'}`);
  const opened = Date.now();
  const isFilled = await until(async () => (await picture(`nobody-${name}${PIN ? '' : '-without-lock'}`)) > 30_000 || !(await isLit()), 15_000);
  result(`${name}: there is something to see`, isFilled, `${Date.now() - opened} ms later at the latest`);
  await sleep(NOBODY * 1000);
  await tell('life'); // the sign of life says when the person was last active, and would give it away as well
  await sleep(3000);
  const after = await state();
  result(`${name}: nobody has touched it, and no phone says otherwise`, told() === before.told, `${told() - before.told} × /device/activity`);
  result(`${name}: last active is still the same`, +after.active === +before.active, `${clock(before.active)} before, ${clock(after.active)} at ${now()}`);
}

const card = async () => (await front()).includes('AlertActivity');
/** The phone says first what it still knows of the keys that this script has pressed itself. */
async function before() {
  await tell('life');
  await sleep(3000);
  return { ...(await state()), told: told() };
}

// ------------------------------------------------------------------------------------------------ the alerts

const alerts = {
  /** Four quiet hours, and nobody answers. */
  async question() {
    await lay();
    while (timeOf(world.now(), world.zone) < '12:44') {
      await world.pass('15 min');
      await tell('life');
    }
    await world.until('12:59');
    result('the phone is there and knows the time', await setClock());
    const quiet = await before();
    say(`last active ${clock(quiet.active)}, now ${now()}`);
    await world.until('13:01');
    // A phone that has just come back may still have something to say, and for that the server waits a few minutes.
    for (let i = 0; i < 9 && !(await until(question, 1500)); i++) await world.pass('1 min');
    if (!(await question())) return result('question: asked the first time', false, `not until ${now()}`);
    result('question: asked the first time', true, clock((await question()).asked_at));
    await sleep(6000);
    say(`shown at ${clock((await question()).shown_at)}`);
    await world.pass('5 min');
    result('question: asked again, critically', await until(async () => (await question()).louder_at, 10_000), clock((await question()).louder_at));
    await nobody('question', quiet, card);
    const open = await question();
    result('question: still open after its card has come', open.state === 'open', `${open.state}${open.ended_by ? `, ended by ${open.ended_by} at ${clock(open.ended_at)}` : ''}`);
    await world.pass('5 min');
    const heard = await ayse.hears('checkin', 'Nermin').catch(() => null);
    result('question: goes on to Ayşe, her close contact', heard, heard ? `${clock((await question()).close_at)} "${heard.notify.title}"` : `she hears nothing until ${now()}`);
    if (!heard) return;
    await world.pass('10 min');
    const family = await mehmet.hears('checkin', 'Nermin').catch(() => null);
    result('question: … and to the whole family', family, family ? clock((await question()).family_at) : 'they hear nothing');
    // Now somebody is there after all. One finger is enough, next to every button.
    const at = now();
    await sh('input tap 540 150');
    const over = await until(async () => ((await question()).state !== 'open' ? question() : null), 15_000);
    result('a finger on the card, next to every button: that is a person', over?.state === 'ok', `${at} touched, ended by ${over?.ended_by} at ${clock(over?.ended_at)}, last active ${clock((await state()).active)}`);
    await sh('input keyevent BACK');
  },

  /** Her daughter lets the phone ring as loud as it can. The app lies open below. */
  async siren() {
    await lay({ below: true });
    const quiet = await before();
    const siren = await ayse.make('/sirens', { memberIds: [nermin.id], message: 'Telefona bak' });
    await nobody('siren', quiet, card);
    await ayse.post(`/sirens/${siren.id}/stop`);
    await sleep(2500);
  },

  /** The phone believes that there was an accident. Nobody answers, so it calls for help by itself. */
  async crash() {
    await lay();
    const quiet = await before();
    await sh(`am broadcast -n ${APP}/online.fambrella.alert.CrashReceiver`);
    await nobody('crash', quiet, card);
    const sos = await until(async () => (await db.query('select kind, started_at from sos_alerts where user_id = (select user_id from devices where id = $1)', [deviceId])).rows[0], 25_000);
    result('crash: nobody answers, and the family is called', sos?.kind === 'crash', clock(sos?.started_at));
    await sleep(5000);
    result('crash: the page of the SOS, which opens by itself, is nobody either', told() === quiet.told, `${(await front()).split('/').at(-1)}, last active ${clock((await state()).active)}`);
    await tell('sos-end');
    await sleep(2500);
    await sh('input keyevent BACK');
  },

  /** The time for a tablet has come. The app lies open below. */
  async medicine() {
    await world.until(timeOf(world.now() + 60_000, world.zone));
    await world.pass('25 s');
    await lay({ below: true });
    result('the phone knows the time', await setClock());
    const time = timeOf(world.now() + 60_000, world.zone);
    const quiet = await before();
    await prescribe(ayse, nermin, { times: [time] });
    say(`the tablet is due at ${time}, now ${now()}`);
    await nobody('medicine', quiet, async () => /tag=dose:/.test(await sh('dumpsys notification --noredact')));
    result('medicine: … and not before its time', timeOf(world.now(), world.zone) >= time);
  },
};

const lockWasOff = await sh('locksettings get-disabled');
try {
  await zone.set(world.zone);
  result(`the clock of the phone is that of ${world.zone}`, (await sh('getprop persist.sys.timezone')) === world.zone, `before ${zone.before}`);
  if (PIN) await sh(`locksettings set-pin ${PIN}`);
  else {
    await sh('locksettings set-disabled true');
    await lay();
    await sh('input keyevent WAKEUP');
    await sleep(2500);
    result('the phone has no lock screen', !(await isLocked()), (await sh('dumpsys window | grep -i keyguard')).replace(/\s+/g, ' ').slice(0, 300));
  }
  await open('clear');
  await sleep(1500);
  const signedIn = (await state()).fetched;
  await open(`configure/10.0.2.2:${new URL(server.api).port}`);
  result('the phone belongs to Nermin now, at the real server', await until(async () => +(await state()).fetched !== +signedIn, 40_000));
  for (const name of wanted.length ? wanted : Object.keys(alerts)) await alerts[name]();
} catch (error) {
  failed++;
  say(`FAIL ${error.stack}`);
} finally {
  await airplane(false);
  await open('clear');
  await zone.set(zone.before);
  if (PIN) await sh(`locksettings clear --old ${PIN}`);
  else await sh(`locksettings set-disabled ${lockWasOff}`);
  run.end();
  await db.end();
  await server.stop();
}
say(failed ? `${failed} failed` : 'all of it is so');
process.exit(failed ? 1 : 0);
