#!/usr/bin/env node
// Proves on an emulator or a real phone what a family relies on: the native core stays reachable while the phone
// sleeps, after the app was ended, after a restart, and after the network or the server was gone. It steers the
// harness over adb, plays the server with mock-server.mjs and prints what it has measured.
//
//   node packages/harness/prove.mjs <harness.apk, or - when it is installed> <step> [step …]
//   node packages/harness/prove.mjs steps                                     what there is
//
// ADB_SERIAL chooses the phone, PROOF_DIR where the pictures go. "tidy" at the end puts the phone back in order.
// A real phone needs SERVER=<address of this computer>:8798. "field" is only for one, see docs/NATIVE.md "Not proven yet".

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cpus, freemem } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const APP = 'online.fambrella.harness';
const HERE = dirname(fileURLToPath(import.meta.url));
// Not the usual 8788: the app itself may be on the same phone and look for a server there. Then both would push each
// other off the line, and nobody could tell whose sounds and answers these are.
const PORT = process.env.PORT ?? '8798';
const OUT = process.env.PROOF_DIR ?? join(HERE, 'build', 'proof');
const PIN = '2580';
/** Starts our virtual phone again after it was off. For bash, so with slashes. */
const PHONE = join(HERE, '../../tool/phone.sh').replaceAll('\\', '/');
const SERVER = process.env.SERVER ?? `10.0.2.2:${PORT}`;
const [apk, ...wanted] = process.argv.slice(2);

// ------------------------------------------------------------------------------------------------ the phone

const adb = (args, options = {}) =>
  new Promise((done) => {
    const serial = process.env.ADB_SERIAL ? ['-s', process.env.ADB_SERIAL] : [];
    execFile('adb', [...serial, ...args], { timeout: 90_000, maxBuffer: 1 << 26, ...options }, (error, out, err) =>
      done(options.encoding ? out : `${out}${error ? err : ''}`.replaceAll('\r', '').trim()),
    );
  });
const sh = (command) => adb(['shell', command]);
const open = (path) => sh(`am start -W -a android.intent.action.VIEW -d 'fambrella://${path}' ${APP}`);
const tell = (what, text) => sh(`am broadcast -n ${APP}/.CommandReceiver --es do ${what}${text ? ` --es text '${text}'` : ''}`);
const signIn = () => open(`harness/configure/${SERVER}`);
const pid = () => sh(`pidof ${APP}`);
const home = () => sh('input keyevent HOME');
const exempt = (on) => sh(`dumpsys deviceidle whitelist ${on ? '+' : '-'}${APP}`);
const airplane = (on) => sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`);

/** Ends the process the hard way. `am kill` does not touch an app with a foreground service. */
const kill = async () => sh(`run-as ${APP} kill -9 ${await pid()}`);

async function picture(name) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, await adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
  say(`picture ${file}`);
}

/** What the core and the harness have written into Android's log since the last [forget]. */
const logs = async (pattern) => (await adb(['logcat', '-d', '-v', 'time', '-s', 'fb_core:V', 'HARNESS:I'])).split('\n').filter((l) => pattern.test(l));
const forget = () => adb(['logcat', '-c']);

/** Everything readable on the screen, with the middle of each thing. */
async function screen() {
  for (let i = 0; i < 4; i++) {
    const xml = await sh('uiautomator dump --compressed /data/local/tmp/ui.xml >/dev/null && cat /data/local/tmp/ui.xml');
    if (xml.includes('<hierarchy')) {
      return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
        const of = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
        const [x1, y1, x2, y2] = of('bounds').match(/\d+/g)?.map(Number) ?? [0, 0, 0, 0];
        return { text: of('text') || of('content-desc'), id: of('resource-id'), x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
      });
    }
    await sleep(500);
  }
  return [];
}

/** Taps on the first thing with this text. Opens a folded notification for it when necessary. */
async function tap(text) {
  for (let i = 0; i < 4; i++) {
    const all = await screen();
    const hit = all.find((n) => n.text === text) ?? all.find((n) => n.text.includes(text));
    if (hit) {
      await sh(`input tap ${hit.x} ${hit.y}`);
      return true;
    }
    const more = all.find((n) => /^(Expand|Genişlet)$/.test(n.text));
    if (more) await sh(`input tap ${more.x} ${more.y}`);
    await sleep(800);
  }
  say(`"${text}" is not on the screen`);
  return false;
}

/** Opens or closes the list of notifications. On a busy computer that takes a moment. */
async function shade(shown) {
  await sh(`cmd statusbar ${shown ? 'expand-notifications' : 'collapse'}`);
  if (shown) await until(async () => (await screen()).some((n) => /^(Clear all|Manage|History|No notifications)$/.test(n.text)), 15_000, 500);
  await sleep(1500);
}

/** Every notification of the harness as Android keeps it, headings included. */
async function records() {
  const dump = await sh('dumpsys notification --noredact');
  return dump.split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${APP}`)).map((r) => {
    const of = (name) => r.match(new RegExp(`android\\.${name}=\\S+ \\((.*?)\\)\\n`, 's'))?.[1] ?? '';
    return { tag: r.match(/tag=(\S+)/)?.[1], channel: r.match(/channel=(\S+)/)?.[1], title: of('title'), text: of('text'), all: of('bigText'), group: r.match(/groupKey=(\S+)/)?.[1] };
  });
}

/** A heading above a group has nothing to say itself, whether it is ours or Android's. */
const isHeading = (n) => /^(fambrella\.|g:Aggregate|ranker_group)/.test(n.tag ?? '');

/** Titles and texts of the notifications of the harness. */
const notifications = async () => (await records()).filter((n) => !isHeading(n));

/** What Android itself writes down about its start, and when it got to our process. */
const start = async () => (await adb(['logcat', '-b', 'events', '-d', '-v', 'time'])).split('\n')
  .filter((l) => l.includes('am_proc_start') ? l.includes(APP) : /boot_progress_(ams_ready|enable_screen)|uc_finish_user_unlocked|am_unfreeze_user/.test(l)).slice(0, 12).join('\n          ');

/** Turns the phone off, leaves it off until [moment] and says when Android has started again. */
async function offUntil(moment) {
  await hands(`Turn the phone off, and on again at ${new Date(moment).toTimeString().slice(0, 8)}.`, async () => {
    await sh('reboot -p');
    await sleep(moment - Date.now());
    // Its last line says how long that took. The emulator goes on, so only the script itself is waited for.
    await new Promise((done) => spawn('bash', [PHONE, 'start'], { stdio: 'inherit' }).on('exit', done));
  });
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 1000);
  return Date.now();
}

/** Restarts the phone and says when that began and when Android called it finished. */
async function restart() {
  const off = Date.now();
  await adb(['reboot']);
  await sleep(5000);
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 1000);
  const started = Date.now();
  say(`started ${Math.round((started - off) / 1000)} s after the restart began`);
  return { off, started };
}

// ------------------------------------------------------------------------------------------------ the server

let server = null;

async function startServer() {
  server = spawn(process.execPath, [join(HERE, 'mock-server.mjs')], { env: { ...process.env, PORT } });
  mkdirSync(OUT, { recursive: true });
  // So that somebody can end it when this script was ended the hard way.
  writeFileSync(join(OUT, 'server.pid'), String(server.pid));
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (d) => appendFileSync(join(OUT, 'server.log'), d));
  await until(() => mock('state'), 20_000);
}

async function mock(what, body) {
  try {
    const answer = await fetch(`http://127.0.0.1:${PORT}/mock/${what}`, body && { method: 'POST', body: JSON.stringify(body) });
    return await answer.json();
  } catch {
    return null;
  }
}

const faults = (some) => mock('faults', some);

/** Waits for a connection that was opened after [since], and says how many milliseconds later. */
async function connected(since, ms = 90_000) {
  const link = await until(async () => {
    const now = await mock('state');
    return now?.connected && now.links.findLast((l) => !l.closedAt && Date.parse(l.openedAt) >= since);
  }, ms);
  return link ? Date.parse(link.openedAt) - since : null;
}

/** Sends an envelope and says how long it took until the phone had it. */
async function deliver(template, more = {}, ms = 20_000) {
  const envelope = await mock('send', { template, ...more });
  const sent = await until(async () => (await mock('state'))?.sent.find((e) => e.id === envelope.id && 'delivered' in e.ms), ms);
  return { envelope, ms: sent?.ms.delivered ?? null };
}

const calls = async (path, find = () => true) => ((await mock(`calls?n=500&path=${path}`)) ?? []).filter(find);

// ------------------------------------------------------------------------------------------------ measuring

const results = [];
const say = (text) => console.log(`${new Date().toISOString().slice(11, 19)}  ${text}`);

async function until(check, ms, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}

/** How many milliseconds after [since] something was not there any more, or null. */
async function gone(there, since, ms = 30_000) {
  return (await until(async () => !(await there()), ms)) ? Date.now() - since : null;
}

/** Writes a measured value down. [limit] is the most milliseconds it may be; without one the value has to be true. */
function result(what, value, limit) {
  const good = limit === undefined ? !!value : value !== null && value <= limit;
  const shown = typeof value === 'number' ? `${Math.round(value).toLocaleString('en')}${limit === undefined ? '' : ' ms'}` : value === null ? 'never' : String(value);
  results.push({ what, shown, good });
  say(`${good ? 'ok  ' : 'FAIL'} ${what}: ${shown}`);
}

// ------------------------------------------------------------------------------------------------ the steps

const steps = {
  /** Installs the harness, allows what a person would allow, and signs in. */
  async setup() {
    // A proof that was broken off leaves its PIN, its sign-in or airplane mode behind, and behind a PIN no app can be opened.
    if ((await sh('getprop ro.boot.qemu')) === '1') {
      await sh('cmd connectivity airplane-mode disable; svc wifi enable; svc data enable');
      await sh('input keyevent WAKEUP');
      if (/RUNNING_LOCKED/.test(await sh('dumpsys user'))) say(await sh(`locksettings clear --old ${PIN}`));
      await sh('wm dismiss-keyguard');
      await until(async () => !/RUNNING_LOCKED/.test(await sh('dumpsys user')), 30_000, 1000);
      if (apk !== '-') await adb(['uninstall', APP]);
    }
    if (apk !== '-') say((await adb(['install', '-r', apk], { timeout: 180_000 })).split('\n').at(-1));
    await sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
    await exempt(true);
    await forget();
    const since = Date.now();
    await signIn();
    result('signed in and connected, first start of the app included', await connected(since, 120_000), 90_000);
    await sleep(4000);
    // Without "specialUse" this phone is only connected while somebody looks at the app, see the step "lean".
    const isLean = await lean();
    if (!isLean) await home();
    await tell('guards');
    result('an ordinary envelope arrives', (await deliver('arrival')).ms, 5000);
    say((await logs(/guards:/)).join('').replace(/.*guards: /, ''));
    // Later steps say "no service", "no alarm", "no file". That means nothing unless this script sees them now.
    const there = { alarms: (await alarms()).length, notifications: (await notifications()).length };
    // Android shows the files of a release build to nobody. The steps that need them, or end the process, need a debug build.
    if (!/not debuggable/.test(await sh(`run-as ${APP} id`))) there.files = (await files()).length;
    if (!isLean) there.service = await service();
    result(`the script sees ${JSON.stringify(there)}`, Object.values(there).every(Boolean));
  },

  /** The process is ended, three times in a row, and once by a crash. */
  async kill() {
    for (const time of ['first', 'second', 'third']) {
      const before = await pid();
      const since = Date.now();
      await kill();
      result(`killed for the ${time} time: connected again by itself after`, await connected(since, 180_000), 120_000);
      result('… as a new process', (await pid()) !== before);
      result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    }
    await sleep(65_000);
    const since = Date.now();
    await sh(`am crash ${APP}`);
    result('crashed: connected again by itself after', await connected(since, 180_000), 120_000);
    say((await logs(/process:|service:|worker:/)).join('\n          '));
  },

  /** The app is wiped off the list of recent apps. */
  async swipe() {
    await sh(`am start -W -n ${APP}/.MainActivity`);
    await home();
    const before = await pid();
    const task = (await sh('dumpsys activity recents')).match(new RegExp(`Task\\{\\S+ #(\\d+)[^\\n]*${APP}`))?.[1];
    say(`task ${task}: ${await sh(`am stack remove ${task}`)}`);
    await sleep(4000);
    result('wiped off the list of recent apps', !!task && !(await sh('dumpsys activity recents')).includes(`#${task} `));
    result('… the same process goes on', (await pid()) === before);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
  },

  /** Since Android 14 the permanent notification can be swiped away while the phone is unlocked. */
  async swiped() {
    const there = async () => (await notifications()).some((n) => n.channel?.startsWith('service'));
    await shade(true);
    const found = (await screen()).find((n) => n.text.includes('Ailene bağlı'));
    if (found) await sh(`input swipe ${found.x} ${found.y} ${found.x + 900} ${found.y} 150`);
    result('the permanent notification can be swiped away', !!found && !!(await until(async () => !(await there()), 5000)));
    await shade(false);
    await sleep(8000);
    result('… the service goes on and does not insist', (await service()) && !(await there()));
    await airplane(true);
    result('… it is back when it has something new to say', !!(await until(there, 40_000, 500)));
    await airplane(false);
    result('… connected', !!(await until(async () => (await mock('state')).connected, 60_000)));
  },

  /** Another network, none at all, and a call that waits meanwhile. */
  async network() {
    let since = Date.now();
    await sh('svc wifi disable');
    result('Wi-Fi gone: connected again after', await connected(since), 30_000);
    result('… over', (await over()) === 'cellular' && 'the mobile network');
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    since = Date.now();
    await sh('svc wifi enable');
    result('Wi-Fi back: connected again after', await connected(since, 60_000), 60_000);
    result('… over', (await over()) === 'wifi' && 'Wi-Fi');
    await airplane(true);
    await sleep(5000);
    await tell('ok');
    const waiting = await mock('send', { template: 'arrival' });
    await sleep(20_000);
    result('no network: nothing arrives', (await calls('/device/ok')).length === 0);
    since = Date.now();
    await airplane(false);
    result('airplane mode off: connected again after', await connected(since), 45_000);
    const ok = await until(async () => (await calls('/device/ok'))[0], 20_000);
    result('… "I am OK" from meanwhile is there after', ok ? Date.parse(ok.at) - since : null, 60_000);
    const late = await until(async () => (await mock('state')).sent.find((e) => e.id === waiting.id)?.ms.delivered, 20_000);
    result('… and the envelope that waited, too', !!late);
    await sleep(8000);
    result('… "I am OK" came exactly once', (await calls('/device/ok')).length === 1);
  },

  /** The server is gone for a while, once without and once with a word. */
  async server() {
    server.kill();
    say('server gone for 40 s');
    await sleep(40_000);
    await startServer();
    let since = Date.now();
    result('server back after 40 s: connected again after', await connected(since), 75_000);
    since = Date.now();
    await mock('bye', { reason: 'restart' });
    result('server says that it restarts: connected again after', await connected(since), 30_000);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
  },

  /** Buttons in notifications: with a network, with a text, without a network, and with the app ended meanwhile. */
  async buttons() {
    const pressed = (token) => calls('/device/actions', (c) => c.body?.token === token);
    let ask = await deliver('checkin.ask');
    await shade(true);
    await picture('button-1-asked');
    await tap('İyiyim');
    let since = Date.now();
    let call = await until(async () => (await pressed(ask.envelope.data.okToken))[0], 20_000);
    result('button pressed: at the server after', call ? Date.parse(call.at) - since : null, 5000);
    await picture('button-2-answered');
    const chat = await deliver('chat');
    await shade(true);
    await tap('Yanıtla');
    await sleep(1500);
    await sh("input text 'Tamam%salirim'");
    await sleep(500);
    await picture('button-3-reply');
    if (!(await tap('Send'))) await sh('input keyevent ENTER');
    const token = chat.envelope.notify.actions[0].token;
    call = await until(async () => (await pressed(token))[0], 20_000);
    result('written answer: at the server as', call?.body.input === 'Tamam alirim' ? `"${call.body.input}"` : null);
    ask = await deliver('checkin.ask');
    await airplane(true);
    await sleep(3000);
    await shade(true);
    await tap('İyiyim');
    await sleep(10_000);
    await picture('button-4-no-network');
    say(JSON.stringify((await notifications()).filter((n) => n.tag?.startsWith('checkin'))));
    await kill();
    await sleep(5000);
    since = Date.now();
    await airplane(false);
    call = await until(async () => (await pressed(ask.envelope.data.okToken))[0], 90_000);
    result('pressed without a network, app killed: at the server after', call ? Date.parse(call.at) - since : null, 60_000);
    await sleep(10_000);
    result('… exactly once', (await pressed(ask.envelope.data.okToken)).length === 1);
    result('… and the notification is gone', !(await notifications()).some((n) => n.tag?.startsWith('checkin')));
    await shade(false);
  },

  /** Deep sleep for longer than one keep-alive interval. */
  async doze() {
    await sleeping('free');
  },

  /** The same without freedom from battery limits. */
  async 'doze-limited'() {
    await sleeping('none');
  },

  /** A line that goes dead in deep sleep without a word, found by the alarm alone. */
  async watchdog() {
    for (const right of Object.keys(RIGHTS)) await deadLine(right);
    await allow('free');
  },

  /** A medicine without a network, one after the app was ended, one in deep sleep. */
  async reminders() {
    await forget();
    await mock('config', { reminder: 45, every: 1, until: 1 });
    await sleep(3000);
    await airplane(true);
    say(await planned());
    await rings('without a network');
    await shade(true);
    await picture('reminder');
    await shade(false);
    await airplane(false);
    await connected(0);
    await forget();
    await mock('config', { reminders: [], reminder: 60 });
    await sleep(3000);
    await kill();
    await rings('60 s after the app was killed', 10_000);
  },

  /** A medicine and the end of a safety timer in deep sleep, rung by the alarm alone. */
  async alarms() {
    for (const right of Object.keys(RIGHTS)) {
      say(`-- ${RIGHTS[right]}`);
      await allow(right);
      await forget();
      await mock('config', { reminders: [], reminder: 75, kind: 'dose' });
      await mock('config', { reminder: 135, kind: 'timer' });
      await sleep(4000);
      await sleepDeeply();
      for (const [kind, what] of [['dose', 'a medicine'], ['timer', 'the end of a safety timer']]) {
        await freeze();
        say(await planned('Reminder'));
        // Without exact alarms it comes early on purpose, more than once. Each time it has to be an alarm that wakes it.
        const line = await stillUntil(async () => (await logs(new RegExp(`reminder: ${kind}, -?\\d+ ms late`))).at(-1), 300_000);
        // Whichever is first, the alarm or the clock in the process that it has just woken.
        const alarm = (await logs(/alarm: Reminder/)).some((l) => line && Math.abs(moment(l) - moment(line)) < 1000);
        result(`${what}: late by`, line ? late(line) : null, right === 'none' ? 60_000 : 5000);
        result('… and it was an alarm that woke the process', alarm);
        say(`its alarms so far were late by ${(await logs(/alarm: Reminder/)).map(late).join(', ')} ms`);
      }
      await wakeUp();
    }
    await allow('free');
  },

  /** The phone restarts, with a medicine to come. */
  async reboot() {
    await mock('config', { reminders: [], reminder: 300 });
    await sleep(3000);
    const { off, started } = await restart();
    const ms = await connected(off, 180_000);
    result('restarted: connected after', ms === null ? null : off + ms - started, 60_000);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    say(await start());
    await rings('after a restart');
    say((await logs(/system:|process:|service:|connected:/)).join('\n          '));
  },

  /** The phone is off while appointments come due, and has no network when it is on again. */
  async missed() {
    const begin = Date.now();
    const at = (sec) => new Date(begin + sec * 1000).toISOString();
    const event = (id, title, sec, end = 4 * 3600) => ({
      id, at: at(sec), kind: 'event', title, body: 'Bugün 14:30 · Bahariye', channel: 'calendar', link: '/today', tag: `event:${id}`,
      sound: 'soft', repeatEveryMin: null, repeatUntil: null, expiresAt: at(end), actions: [],
    });
    const rung = async () => (await logs(/reminder: event, -?\d+ ms late/)).map(late);
    const lying = async () => (await notifications()).filter((n) => n.tag?.startsWith('event:')).map((n) => n.title).sort().join(', ');
    await forget();
    await mock('config', { reminders: [event('hair', 'Kuaför', 10), event('dentist', 'Diş hekimi', 90), event('parents', 'Veli toplantısı', 90, 120), event('swim', 'Yüzme', 480)] });
    result('still on: an appointment is late by', (await until(async () => (await rung()).length && rung(), 30_000))?.[0] ?? null, 5000);
    await airplane(true);
    await sleep(5000);
    const off = Date.now();
    const started = await offUntil(begin + 150_000);
    say(`it was off for ${Math.round((started - off) / 1000)} s and has no network`);
    const [missed] = (await until(async () => (await rung()).length && rung(), 120_000)) ?? [];
    result('on again: the one that was due meanwhile rings after', missed === undefined ? null : begin + 90_000 + missed - started, 60_000);
    say(`that is ${Math.round(missed / 1000)} s after its time`);
    await sleep(10_000);
    result('… once, and the one that is over by now does not', (await rung()).length === 1);
    result(`… there lie: ${await lying()}`, (await lying()) === 'Diş hekimi, Kuaför');
    await shade(true);
    await picture('missed');
    await shade(false);
    const next = await until(async () => (await rung())[1] !== undefined && rung(), begin + 540_000 - Date.now());
    result('the next one, planned before the phone was off, is late by', next?.[1] ?? null, 5000);
    await restart();
    result('restarted: nothing is lost', await until(async () => (await lying()) === 'Diş hekimi, Kuaför, Yüzme', 120_000, 1000));
    await airplane(false);
    await connected(0);
    await sleep(10_000);
    result('… and nothing rings a second time, with the server either', (await rung()).length === 0);
    await mock('config', { reminders: [] });
    result('… taken back by the server, they are gone', await until(async () => (await lying()) === '', 15_000));
  },

  /** The phone restarts at night with a PIN: nobody has unlocked it yet. */
  async locked() {
    await beforeUnlock('with fb_alert');
  },

  /** The same when nobody but the core is there to ring. */
  async lockedAlone() {
    await alone(true);
    await beforeUnlock('the core alone');
    await alone(false);
  },

  /** The person ends the app in Android's list of active apps: nothing starts again behind their back. */
  async ended() {
    await sh(`am stop-app ${APP}`);
    await sleep(4000);
    say((await sh(`dumpsys activity exit-info ${APP}`)).split('\n').filter((l) => /reason=|description=/.test(l)).slice(0, 3).join(' ').replace(/\s+/g, ' '));
    result('ended in the list of active apps: no process is left', (await pid()) === '');
    const [arrival, siren] = [await mock('send', { template: 'arrival' }), await mock('send', { template: 'siren.start' })];
    // In real life the next alarm starts the process.
    await tell('link');
    for (const [what, e] of [['an envelope', arrival], ['a siren', siren]]) {
      result(`… ${what} that waited is fetched`, await until(async () => (await mock('state')).sent.find((s) => s.id === e.id)?.ms.delivered, 20_000).then(Boolean));
    }
    await sleep(3000);
    result('… the siren rings', (await notifications()).some((n) => n.channel?.startsWith('alarm')));
    await sleep(25_000);
    result('… no connection', !(await mock('state')).connected);
    result('… no service', !(await service()));
    result(`… no alarm ${await alarms()}`, !(await alarms()).length);
    result('… one question', (await notifications()).filter((n) => n.title === 'Koruma durduruldu. Tekrar açılsın mı?').length === 1);
    await kill();
    await sleep(30_000);
    result('… killed: no process comes back', (await pid()) === '');
    await tell('link');
    await sleep(15_000);
    result('… the next process also stays quiet', !!(await pid()) && !(await mock('state')).connected && !(await service()));
    await shade(true);
    await picture('ended');
    const since = Date.now();
    await tap('Tekrar aç');
    result('… its button: connected again after', await connected(since), 15_000);
    await shade(false);
    result('… and the question is gone', !(await notifications()).some((n) => n.title === 'Koruma durduruldu. Tekrar açılsın mı?'));
    await sh(`am stop-app ${APP}`);
    await sleep(3000);
    const opened = Date.now();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    result('ended once more, then the app was opened: connected again after', await connected(opened), 60_000);
    await home();
  },

  /** The protection is stopped in the app, and an SOS interrupts that. */
  async pause() {
    let since = Date.now();
    await open('harness/pause');
    result('protection stopped: the server knows', (await until(async () => (await calls('/device/pause'))[0], 20_000))?.body.paused);
    await home();
    result('… no connection after', await gone(async () => (await mock('state')).connected, since), 15_000);
    result('… no service after', await gone(service, since), 15_000);
    result('… no alarm after', await gone(async () => (await alarms()).length, since), 15_000);
    await sleep(3000);
    result(`… and it stays so ${await alarms()}`, !(await service()) && !(await alarms()).length && !(await mock('state')).connected);
    // Android takes it away with the service. A change in that moment must not put it back.
    result('… the permanent notification is gone', !(await records()).some((n) => n.channel?.startsWith('service.')));
    await tell('ok');
    result('… "I am OK" still goes out', await until(async () => (await calls('/device/ok'))[0], 20_000).then(Boolean));
    await forget();
    await mock('config', { reminders: [], reminder: 75 });
    await open('harness/sync');
    await home();
    await sleep(3000);
    await kill();
    // A service that somebody has ended is back after 8 to 13 seconds.
    await sleep(30_000);
    result('… killed: no process comes back', (await pid()) === '');
    await rings('while the protection is stopped and no process runs', 10_000);
    await kill();
    await sleep(3000);
    since = Date.now();
    await tell('sos', 'silent');
    result('… an SOS: connected after', await connected(since), 30_000);
    result('… the server hears nothing of the pause', (await calls('/device/pause')).length === 1);
    await kill();
    since = Date.now();
    result('… killed in the middle of it: connected again after', await connected(since, 60_000), 60_000);
    await tell('sos', 'silent');
    await sleep(2000);
    await tell('sos-end');
    result('… the SOS is over: stopped again', await until(async () => !(await mock('state')).connected, 20_000));
    since = Date.now();
    await open('harness/resume');
    result('started again: connected after', await connected(since), 30_000);
    result('… and the server knows', (await until(async () => (await calls('/device/pause'))[1], 20_000))?.body.paused === false);
    await home();
    say((await adb(['logcat', '-d', '-v', 'time', '-s', 'fb_core:V', 'HARNESS:I', 'WM-WorkerWrapper:I'])).split('\n').map((l) => l.slice(6, 170)).join('\n          '));
  },

  /** "I need help" does not get through: it becomes an SOS, with the id the server would have given it. */
  async help() {
    await tell('sos');
    await tell('sos-end');
    await forget();
    const ask = await deliver('checkin.ask');
    await airplane(true);
    await sleep(3000);
    await shade(true);
    await tap('Yardım lazım');
    const line = await until(async () => (await logs(/help: becomes an SOS/))[0], 30_000, 500);
    result('"I need help" without a network becomes an SOS', !!line);
    await sleep(3000);
    result('… and the question is off the screen', !(await notifications()).some((n) => n.tag?.startsWith('checkin')));
    await airplane(false);
    await connected(0);
    await sleep(15_000);
    result('… the button is not sent as well', (await calls('/device/actions', (c) => c.body?.token === ask.envelope.data.helpToken)).length === 0);
    await tell('sos-end');
    await shade(false);
  },

  /** The server does not want this phone any more, first in the middle of an SOS. */
  async revoked() {
    await tell('sos');
    await sleep(1000);
    await mock('bye', { reason: 'revoked' });
    await sleep(35_000);
    result('refused in the middle of an SOS: the service goes on', await service());
    await tell('sos-end');
    await until(async () => !(await files()).length, 20_000);
    const rest = await files();
    result(`… the SOS is over: nothing is left on the disk ${rest.join(' ')}`, !rest.length);
    result('… no service', !(await service()));
    result('… no alarm', !(await alarms()).length);
    const left = await notifications();
    result('… one notification that says so', left.length === 1 && left[0].title === 'Fambrella artık bu telefonu korumuyor');
    await shade(true);
    await picture('revoked');
    await shade(false);
    await forget();
    await open('harness/elsewhere');
    result('… the app hears it', await until(async () => (await flutter(/elsewhere: true/))[0], 60_000, 500).then(Boolean));
    await faults({ revoked: false });
    const since = Date.now();
    await signIn();
    result('signed in again: connected after', await connected(since), 30_000);
    await forget();
    await open('harness/elsewhere');
    result('… and it is forgotten', await until(async () => (await flutter(/elsewhere: false/))[0], 20_000, 500).then(Boolean));
    await open('harness/clear');
    await sleep(6000);
    result('signed out by the person: nothing is left', !(await files()).length && !(await alarms()).length && !(await notifications()).length);
    await signIn();
    await home();
  },

  /** The person signs out in the middle of their own silent SOS. It goes on, and nothing on the phone says so. */
  async leave() {
    const seen = async () => (await notifications()).map((n) => n.title).join(', ');
    await mock('config', { reminders: [], reminder: 3600 });
    for (const template of ['arrival', 'chat', 'checkin.ask']) await deliver(template);
    await tell('sos', 'silent');
    await sleep(2000);
    const before = (await mock('state')).links.at(-1).openedAt;
    await open('harness/clear');
    await sleep(5000);
    await home();
    const { connected: stands, links } = await mock('state');
    result('signed out in the middle of an SOS: the phone stays connected', stands && links.at(-1).openedAt === before);
    const look = await seen();
    result(`… all there is to see: ${look}`, look === 'Çıkış yapıldı');
    result('… and no medicine rings', !(await allAlarms()).includes('Reminder'));
    await shade(true);
    await picture('leave');
    await shade(false);
    await tell('sos-end');
    await sleep(5000);
    result('… the SOS is over: it waits until the server has heard that', (await mock('state')).connected && (await files()).length > 0);
    const since = Date.now();
    await kill();
    result('… also after the end of its process', await connected(since, 120_000), 120_000);
    await sleep(8000);
    const bye = Date.now();
    await mock('bye', { reason: 'revoked' });
    result('… the server says good-bye: nothing is left on the disk after', await gone(async () => (await files()).length, bye, 60_000), 60_000);
    await sleep(3000);
    result(`… nothing to see, no service, no alarm ${await seen()}`, !(await seen()) && !(await service()) && !(await alarms()).length);
    await forget();
    await open('harness/elsewhere');
    result('… and nobody is told that it was signed out elsewhere', await until(async () => (await flutter(/elsewhere: false/))[0], 20_000, 500).then(Boolean));
    await faults({ revoked: false });
    const again = Date.now();
    await signIn();
    result('signed in again: connected after', await connected(again), 30_000);
    await home();
  },

  /** What anybody reads on the locked phone, and that a silent SOS changes nothing there. */
  async lockscreen() {
    const notice = async () => {
      const r = (await sh('dumpsys notification --noredact')).split('NotificationRecord(').slice(1).find((r) => r.includes(`pkg=${APP}`) && /channel=service\./.test(r));
      const of = (pattern) => r?.match(pattern)?.[1] ?? '';
      return r ? { vis: of(/\bvis=(\w+)/), updated: of(/mUpdateTimeMs=(\d+)/), title: of(/android\.title=\S+ \((.*?)\)\n/), text: of(/android\.bigText=\S+ \((.*?)\)\n/s) } : null;
    };
    const locked = async () => {
      await sh('input keyevent SLEEP');
      await sleep(2000);
      await sh('input keyevent WAKEUP');
      await sleep(3000);
    };
    const unlock = async () => {
      await sh('input keyevent WAKEUP; wm dismiss-keyguard');
      await sleep(2000);
      await sh(`input text ${PIN}; input keyevent ENTER`);
      await sleep(3000);
    };
    const readable = async (text, ms = 20_000) => !!(await until(async () => (await screen()).some((n) => n.text.includes(text)), ms, 1000));
    await locate('grant', 'COARSE', 'FINE', 'BACKGROUND');
    await shared(true);
    await open('harness/sync');
    await home();
    await until(async () => /paylaşılıyor/.test((await notice())?.text ?? ''), 30_000, 1000);
    say(await sh(`locksettings set-pin ${PIN}`));
    await locked();
    const before = await notice();
    // The line that is seen without unfolding. Not the title: the app itself may be on the same phone and say the same.
    const ours = before?.text.split('\n')[0] || 'nothing';
    result(`the permanent notification: ${JSON.stringify(before)}`, before?.vis === 'PUBLIC');
    result('… it says that the location is shared', /paylaşılıyor/.test(before?.text ?? ''));
    result('… and can be read on the locked phone', await readable(ours));
    await picture('lockscreen-1');
    await tell('sos', 'silent');
    await sleep(6000);
    await locked();
    result('a silent SOS: it has not changed, nor been shown again', JSON.stringify(await notice()) === JSON.stringify(before));
    result('… and can still be read', await readable(ours));
    await picture('lockscreen-2-silent-sos');
    const locals = async () => (await sh('dumpsys notification --noredact')).split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${APP}`))
      .map((r) => ({ tag: r.match(/tag=(\S+)/)?.[1], local: /\bflags=(\S+)/.exec(r)?.[1].includes('LOCAL_ONLY'), at: Number(r.match(/mUpdateTimeMs=(\d+)/)?.[1]) }));
    // What lay there before the SOS has been on the watch already. Only what is posted from now on can give it away.
    const known = new Map((await locals()).map((n) => [n.tag, n.at]));
    await deliver('chat');
    await deliver('arrival');
    await sleep(3000);
    const during = (await locals()).filter((n) => known.get(n.tag) !== n.at);
    result(`… nothing of it goes to a watch: ${during.map((n) => `${n.tag}${n.local ? '' : ' (goes)'}`).join(', ')}`, during.length >= 2 && during.every((n) => n.local));
    await tell('sos-end');
    await sleep(4000);
    result('… nor after its end', JSON.stringify(await notice()) === JSON.stringify(before));
    await takeBack();
    await sleep(3000);
    await deliver('arrival');
    await sleep(3000);
    const after = (await locals()).filter((n) => n.tag !== 'null');
    result(`… and afterwards a watch gets the news again: ${after.map((n) => `${n.tag}${n.local ? '' : ' (goes)'}`).join(', ')}`, after.some((n) => !n.local));
    await unlock();
    await open('harness/pause');
    await home();
    result('protection stopped: it is gone', await until(async () => !(await notice()), 20_000, 1000));
    await locked();
    await picture('lockscreen-3-stopped');
    const from = (await sh("date +'%m-%d %H:%M:%S.000'")).trim();
    let since = Date.now();
    await tell('sos', 'silent');
    result('… a silent SOS now: connected after', await connected(since), 30_000);
    await sleep(3000);
    // Asking again and again may miss a short moment. Android's own record of events has every single time a notification was
    // posted, and who might read it. The lock screen is looked at as well, for as long as Android may take to show it.
    const posted = async () => (await sh(`logcat -b events -d -v time -T '${from}' -s notification_enqueue:I`)).split('\n')
      .filter((l) => l.includes(`,${APP},1,`) && /channel=service\./.test(l)).map((l) => l.match(/\bvis=(\w+)/)?.[1] ?? '?');
    const hidden = async (ms = 15_000) => {
      let read = 0, looks = 0;
      for (const end = Date.now() + ms; Date.now() < end; looks++) if ((await screen()).some((n) => n.text.includes(ours))) read++;
      const all = await posted();
      say(`posted ${all.length} times: ${[...new Set(all)].join(', ')}; looked at the lock screen ${looks} times, readable ${read} times; now ${(await notice())?.vis}`);
      return (await service()) && (await notice())?.vis === 'SECRET' && all.length > 0 && all.every((v) => v === 'SECRET') && !read;
    };
    result('… the service runs, and the lock screen does not show it', await hidden());
    await picture('lockscreen-4-stopped-silent-sos');
    since = Date.now();
    await kill();
    result('… killed in the middle of it: connected again after', await connected(since, 60_000), 60_000);
    result('… and at no moment does the lock screen show anything', await hidden());
    since = Date.now();
    await kill();
    result('… killed once more: connected again after', await connected(since, 90_000), 90_000);
    // Whoever holds the phone can end the app in Android's list of active apps. Only an alarm starts the process then.
    await sh(`am stop-app ${APP}`);
    await sleep(3000);
    result('… ended in the list of active apps: no process is left', (await pid()) === '');
    say(`the next alarms: ${(await alarmList()).map((a) => `${a.match(/tag=\*walarm\*:(\S+)/)?.[1]} in ${a.match(/whenElapsed=(\S+)/)?.[1]}`).join(', ') || 'none'}`);
    since = Date.now();
    result('… and by itself connected again after', await connected(since, 150_000), 120_000);
    // The question whether to start again would come after five seconds, and with it everything would stop.
    result('… and at no moment does the lock screen show anything', await hidden(20_000));
    result('… the SOS goes on: still connected', (await mock('state')).connected);
    result('… and nothing asks whether to start again', !(await notifications()).some((n) => n.title === 'Koruma durduruldu. Tekrar açılsın mı?'));
    await tell('sos-end');
    result('… the SOS is over: gone again', await until(async () => !(await notice()), 20_000, 1000));
    await unlock();
    await open('harness/resume');
    result('started again by the person: everybody may read it', await until(async () => (await notice())?.vis === 'PUBLIC', 30_000, 1000));
    await home();
    await sh(`locksettings clear --old ${PIN}`);
    await shared(false);
  },

  /** The licence of the person has ended. Only the server says so, and only it says whether alarms go on. */
  async off() {
    const notice = async () => (await notifications()).map((n) => n.title).find((t) => t === 'Fambrella bu telefonda kapalı');
    const fetched = async () => (await calls('/device/config')).length;
    const before = await fetched();
    await faults({ licence: true });
    await tell('ok');
    result('a call is refused with 402: the phone asks for the configuration', await until(async () => (await fetched()) > before, 20_000).then(Boolean));
    await sleep(3000);
    result('… and does not switch itself off', !(await notice()) && (await mock('state')).connected);
    await faults({ none: true });
    await shared(false);
    await mock('config', { off: true, reminders: [] });
    result('the server says "off": the permanent notification says it', await until(notice, 20_000).then(Boolean));
    await home();
    await shade(true);
    await picture('off');
    await forget();
    await tap('Fambrella bu telefonda kapalı');
    result('… and opens the page of the subscription', await until(async () => (await flutter(/\/licence\b/)).length, 20_000, 500).then(Boolean));
    await home();
    let since = Date.now();
    await kill();
    result('… killed: connected again after', await connected(since, 60_000), 60_000);
    result('… and it still says so', await until(notice, 20_000).then(Boolean));
    const { envelope, ms } = await deliver('siren.start');
    result('… a siren arrives after', ms, 5000);
    result('… and is heard', await until(loud, 10_000, 300).then(Boolean));
    await stop(envelope);
    since = Date.now();
    await mock('config', { alarms: false });
    result('the server closes the alarms too: no connection after', await gone(async () => (await mock('state')).connected, since), 20_000);
    result('… no service after', await gone(service, since), 20_000);
    result('… no alarm after', await gone(async () => (await alarms()).length, since), 20_000);
    await sleep(5000);
    result(`… and none comes later ${await alarms()}`, !(await alarms()).length);
    await kill();
    await sleep(30_000);
    result('… killed: no process comes back', (await pid()) === '');
    await sh(`am start -W -n ${APP}/.MainActivity`);
    await sleep(8000);
    result('… the app is opened: still closed', !(await service()) && !(await mock('state')).connected);
    // The app stays open. Whoever pays looks at it, and nothing tells the phone but its own question.
    since = Date.now();
    await mock('config', { off: false, alarms: true, quiet: true });
    result('paid while the app is open: connected after', await connected(since), 20_000);
    result('… the service runs', await until(service, 10_000).then(Boolean));
    const gladly = Date.now();
    result('… and nothing says "off" any more after', await gone(notice, gladly, 20_000), 5_000);
    say(`Android has dropped changes ${await dropped()} times`);
    // The same once more, but paid while the app is away, and opened afterwards.
    await mock('config', { off: true, alarms: false });
    await gone(service, Date.now(), 20_000);
    await home();
    await sleep(15_000);
    await mock('config', { off: false, alarms: true, quiet: true });
    since = Date.now();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    result('paid on another phone, and the app is opened: connected after', await connected(since), 20_000);
    result('… and nothing says "off" any more', await until(async () => (await service()) && !(await notice()), 10_000).then(Boolean));
    await home();
  },

  /** The service has the type "location" only while Android allows that, and goes on without it otherwise. */
  async location() {
    await shared(true);
    await sleep(4000);
    await becomes('positions are shared, nobody has allowed them', 'specialUse');
    await locate('grant', 'FINE', 'COARSE');
    await sh(`am start -W -n ${APP}/.MainActivity`);
    await becomes('allowed while the app is in use, and it is open', 'specialUse + location');
    await home();
    await sleep(3000);
    await becomes('… and closed again', 'specialUse + location');
    let since = Date.now();
    await kill();
    result('… killed: connected again after', await connected(since, 60_000), 60_000);
    await sleep(3000);
    await becomes('… and Android would refuse the position now', 'specialUse');
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    await locate('grant', 'BACKGROUND');
    since = Date.now();
    await kill();
    result('allowed all the time, killed: connected again after', await connected(since, 60_000), 60_000);
    await becomes('… and with the position', 'specialUse + location');
    await shared(false);
    await becomes('nobody shares any more', 'specialUse');
    say((await logs(/worker:|service:/)).join('\n          '));
  },

  /** A build with FB_SPECIAL_USE=false, in case Google does not accept that type: the service runs only while positions are shared. */
  async lean() {
    if (!(await lean())) return say('this APK was built with "specialUse", so there is nothing to see here');
    let since = Date.now();
    await home();
    result('nothing is shared and the app is closed: no connection after', await gone(async () => (await mock('state')).connected, since), 15_000);
    await becomes('…', 'nothing');
    const waiting = await mock('send', { template: 'siren.start' });
    await sleep(8000);
    const there = async () => (await mock('state')).sent.find((e) => e.id === waiting.id)?.ms.delivered;
    result('… a siren has to wait', !(await there()));
    await tell('life');
    result('… and comes with the next sign of life', await until(there, 15_000).then(Boolean));
    await locate('grant', 'FINE', 'COARSE', 'BACKGROUND');
    since = Date.now();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    result('the app is open: connected after', await connected(since, 30_000), 15_000);
    await shared(true);
    await becomes('positions are shared', 'location');
    await home();
    await sleep(8000);
    result('… the app is closed: a siren arrives after', (await deliver('siren.start')).ms, 5000);
    since = Date.now();
    await kill();
    result('… killed: connected again after', await connected(since, 60_000), 60_000);
    await becomes('…', 'location');
    await shared(false);
    await becomes('nobody shares any more', 'nothing');
    result('… no connection', await until(async () => !(await mock('state')).connected, 15_000));
    say((await logs(/worker:|service:|process:/)).join('\n          '));
  },

  /**
   * A siren that comes together with other things has to be heard, with fb_alert and when the core is alone, and nobody
   * may be told that a phone rings when it does not. The same before the first unlock: see "locked" and "lockedAlone".
   */
  async sound() {
    await tandem('with fb_alert');
    await tandem('with fb_alert, after airplane mode', { offline: true });
    await silenced('with fb_alert');
    await steps.siren();
  },

  /** The same when nobody but the core is there to ring. */
  async siren() {
    await alone(true);
    await tandem('the core alone');
    await tandem('the core alone, after airplane mode', { offline: true });
    await silenced('the core alone');
    await besides();
    await alone(false);
  },

  /** Android 16 puts what has no group of its own into a bundle, where an SOS is one line without buttons. */
  async bundles() {
    const lies = async (e) => (await notifications()).some((n) => n.tag === e.notify.tag);
    const two = [await mock('send', { template: 'arrival' }), await mock('send', { template: 'arrival' })];
    for (let i = 1; i <= 5; i++) await mock('send', { template: 'chat', notify: { body: `Mesaj ${i}` } });
    for (const template of ['checkin.ask', 'battery', 'siren.start', 'sos.start']) await deliver(template);
    await sleep(6000);
    const all = await records();
    say(all.map((n) => `${n.tag} (${n.channel}) in ${n.group}`).join('\n          '));
    result('nothing of ours lies in a bundle of Android', all.length > 8 && !all.some((n) => /Aggregate/.test(`${n.tag} ${n.group}`)));
    const chat = (await sh('dumpsys notification --noredact')).split('NotificationRecord(').find((r) => r.includes('tag=chat:c-1')) ?? '';
    result('five messages in one moment: all are there', [1, 2, 3, 4, 5].filter((i) => chat.includes(`Mesaj ${i}`)).length === 5);
    await shade(true);
    await picture('bundles');
    const words = (await screen()).map((n) => n.text);
    result('the SOS can be answered without unfolding anything', words.includes('Geliyorum'));
    await shade(false);
    await mock('send', { template: 'cancel', tag: two[0].notify.tag });
    await sleep(5000);
    result('one of two arrivals is taken back: the other one stays', !(await lies(two[0])) && (await lies(two[1])));
    for (const n of await notifications()) if (n.tag !== 'null') await mock('send', { template: 'cancel', tag: n.tag });
    await sleep(14_000);
    const left = (await records()).filter((n) => n.tag !== 'null');
    result(`everything is taken back: no heading stays behind ${left.map((n) => n.tag)}`, !left.length);
  },

  /** Android refuses whatever an app shows beyond 50 notifications, even an SOS. So old news has to make room in time. */
  async full() {
    await crowded('with fb_alert');
    await alone(true);
    await crowded('the core alone');
    await alone(false);
  },

  /** The permanent notification changes faster than Android takes it, and has to say the last word all the same. */
  async lines() {
    const text = async () => (await records()).find((n) => n.channel?.startsWith('service.'))?.all ?? '';
    await forget();
    await tell('lines');
    await until(async () => (await logs(/lines: /)).length, 20_000, 300);
    const since = Date.now();
    const shown = await until(async () => (await text()).includes('line 30 of 30'), 15_000, 300);
    result('the permanent notification says the last of thirty lines after', shown ? Date.now() - since : null, 10_000);
    if (!shown) say(`it says: ${await text()}`);
    say(`Android has dropped changes ${await dropped()} times`);
  },

  /** Android's page with everything the app may do, and that the app hears when the person is back. */
  async settings() {
    const onTop = async (what) => (await sh('dumpsys activity activities | grep -m1 topResumedActivity')).includes(what);
    const done = async () => (await flutter(/app-settings: /)).length > 0;
    await forget();
    await open('harness/app-settings');
    result('the page of the app opens', await until(() => onTop('com.android.settings/'), 20_000, 500));
    await sleep(3000);
    await picture('settings');
    result('… the app waits meanwhile', !(await done()));
    await sh('input keyevent BACK');
    result('… and hears that the person is back', await until(done, 20_000, 500));
    result('… on its own screen', await onTop(`${APP}/`));
    await home();
  },

  /**
   * An SOS in the middle of sixty other envelopes, several times: a phone is not always equally busy, and neither is the
   * computer it runs on. Measured by the server, so the way to the phone and back is included. The first three rounds
   * meet a process that has just started, as after a night in which the maker of the phone has ended it.
   */
  async crowd() {
    const [confirmed, heard] = [[], []];
    for (let round = 1; round <= 6; round++) {
      const isFresh = round <= 3;
      if (isFresh) {
        await sh(`am force-stop ${APP}`);
        const since = Date.now();
        await sh(`am start -W -n ${APP}/.MainActivity`);
        await connected(since);
        await home();
        await sleep(5000);
      }
      // Otherwise the sound of the round before would count for this one.
      if (!(await until(async () => !(await loud()), 30_000, 300))) say(`still to be heard before round ${round}: ${await playing()}`);
      await forget();
      const busy = load();
      const more = flood();
      await sleep(500);
      const sos = await mock('send', { template: 'sos.start' });
      const rang = !!(await until(loud, 20_000, 100));
      await verdict(sos, rang);
      const told = (await mock('state')).sent.find((s) => s.id === sos.id)?.ms ?? {};
      result(`round ${round}, ${isFresh ? 'just started' : 'warm'}: the SOS is confirmed after`, told.delivered ?? null, 1000);
      result('… it is heard, and the server knows it, after', told.ringing ?? null, 3000);
      if (told.ringing == null) {
        say(`the server knows ${JSON.stringify(told)}, and the sound was ${rang ? 'there' : 'not there'}`);
        await whySilent();
      }
      say(`the computer was ${busy()} % busy, ${Math.round(freemem() / 1e6)} MB free`);
      confirmed.push(told.delivered ?? 'never');
      heard.push(told.ringing ?? 'never');
      await more;
      await through();
      let since = Date.now();
      say(`the last of the others is shown ${(await allShown()) ? Date.now() - since : 'more than 180,000'} ms later`);
      since = Date.now();
      await mock('send', { template: 'sos.end', sosId: sos.data.sosId });
      result('… it has ended: quiet after', await gone(loud, since, 30_000), 5000);
      await takeBack();
      await through();
      await sleep(3000);
    }
    say(`confirmed: ${confirmed.join(', ')} ms; heard: ${heard.join(', ')} ms`);
  },

  /** What the process does in that moment, as a file for the profiler of Android Studio. Only with a debug build. */
  async trace() {
    const there = '/data/local/tmp/crowd.trace';
    say(await sh(`am profile start --clock-type wall --sampling 2000 ${APP} ${there}`));
    await sleep(2000);
    const more = flood();
    await sleep(500);
    const sos = await mock('send', { template: 'sos.start' });
    const told = (await verdict(sos, true)) || {};
    result('while it is written down: the SOS is confirmed after', told.delivered ?? null, 1000);
    await more;
    say(await sh(`am profile stop ${APP}`));
    await sleep(8000);
    mkdirSync(OUT, { recursive: true });
    const here = join(OUT, 'crowd.trace');
    say(`${await adb(['pull', there, here])}`);
    await mock('send', { template: 'sos.end', sosId: sos.data.sosId });
    await through();
    await takeBack();
  },

  /** A link keeps what stands behind its question mark, wherever it comes from. */
  async links() {
    const came = (link) => until(async () => (await flutter(new RegExp(`${link.replace(/[?/]/g, '\\$&')}\\b`))).length, 20_000, 500).then(Boolean);
    await forget();
    await sh(`am start -W -a android.intent.action.VIEW -d 'https://www.fambrella.online/today?family=f-2' ${APP}`);
    result('a link of the website', await came('/today?family=f-2'));
    await home();
    await deliver('arrival', { notify: { link: '/member/m-zeynep?family=f-2', actions: [{ id: 'map', label: 'Haritada bak', kind: 'link', link: '/member/m-can?family=f-3' }] } });
    await shade(true);
    await tap('Haritada bak');
    result('… of a button', await came('/member/m-can?family=f-3'));
    await home();
    await deliver('arrival', { notify: { link: '/member/m-zeynep?family=f-2' } });
    await shade(true);
    await tap('Zeynep okula vardı');
    result('… of a notification', await came('/member/m-zeynep?family=f-2'));
    await sh(`am start -W -n ${APP}/.MainActivity`);
    await open('harness/open/today');
    const other = (await deliver('arrival', { notify: { link: '/today?family=f-2' } })).envelope;
    await sleep(2000);
    result('the page is open for another family: the person is told', (await notifications()).some((n) => n.tag === other.notify.tag));
    await home();
  },

  /** Every kind of notification once, unfolded, for the eye. */
  async look() {
    for (const [i, some] of [['chat', 'checkin.ask', 'arrival'], ['battery', 'timer.due', 'unknown'], ['siren.start', 'sos.start']].entries()) {
      await shade(true);
      const clear = (await screen()).find((n) => n.text === 'Clear all');
      if (clear) await sh(`input tap ${clear.x} ${clear.y}`);
      await sleep(1500);
      await shade(false);
      for (const template of some) {
        await adb(['logcat', '-b', 'events', '-c']);
        await deliver(template);
        const heard = await until(async () => (await playing())[0], 4000, 200);
        say(`${template}: ${JSON.stringify(await alerts())}, plays: ${heard ?? 'nothing'}`);
        if (template === 'siren.start' && heard !== 'USAGE_ALARM') await whySilent();
      }
      await sleep(3000);
      await shade(true);
      for (let more = 0; more < 4; more++) {
        const folded = (await screen()).find((n) => n.text === 'Expand');
        if (!folded) break;
        await sh(`input tap ${folded.x} ${folded.y}`);
        await sleep(800);
      }
      await picture(`look-${i + 1}`);
      await shade(false);
    }
  },

  /** A page that must not be readable in the list of recent apps. For the eye: `recents-private` is empty. */
  async private() {
    for (const on of [true, false]) {
      await open(`harness/private/${on ? 'on' : 'off'}`);
      await sleep(1500);
      await home();
      await sleep(1500);
      await sh('input keyevent APP_SWITCH');
      await sleep(3000);
      await picture(on ? 'recents-private' : 'recents-open');
      await home();
    }
  },

  /** Every language once, with a question and the permanent notification. */
  async languages() {
    for (const lang of ['en', 'fr', 'de', 'es', 'pt', 'ar', 'tr']) {
      await open(`harness/lang/${lang}`);
      await sleep(2500);
      await home();
      await shade(true);
      await picture(`lang-${lang}`);
      await shade(false);
    }
  },

  /** An hour in which nothing happens. */
  async idle() {
    const minutes = Number(process.env.IDLE_MIN ?? 60);
    const since = Date.now();
    await mock('drop');
    await connected(since);
    await sleepDeeply();
    await forget();
    await sleep(minutes * 60_000);
    const { links, link } = await mock('state');
    result(`${minutes} minutes in deep sleep: connections`, links.filter((l) => Date.parse(l.openedAt) >= since).length === 1);
    say(`${link.pings} pings, now every ${link.keepaliveSec} s`);
    const lives = (await calls('/device/heartbeat')).map((c) => Date.parse(c.at)).filter((at) => at >= since).sort((a, b) => a - b);
    const times = [since, ...lives, Date.now()];
    result(`… ${lives.length} signs of life, the longest time without one`, Math.max(...times.slice(1).map((at, i) => at - times[i])), 16.5 * 60_000);
    // Everything went with the pings. An alarm of our own would have woken the phone once more.
    const rang = await logs(/alarm: /);
    result(`… no alarm had to wake it${rang.map((l) => l.slice(5)).join(', ')}`, !rang.length);
    result('… an envelope arrives after', (await deliver('arrival')).ms, 5000);
    await wakeUp();
    await forget();
    await open('harness/diary');
    await sleep(5000);
    say((await flutter(/HARNESS {3}/)).map((l) => l.replace(/.*HARNESS {3}/, '')).join('\n          '));
  },

  /**
   * For a real phone: does a sleeping processor wake for a packet and for an alarm? Nothing is asked of the phone while
   * it sleeps, because a cable would keep it awake. Everything is measured at the server or read afterwards.
   */
  async field() {
    const minutes = Number(process.env.SLEEP_MIN ?? 90);
    await allow('free');
    await mock('config', { reminders: [], reminder: minutes * 54, kind: 'timer' });
    await sleep(5000);
    await sh('dumpsys batterystats --reset');
    await hands('Pull out the cable, switch the screen off and lay the phone down.', sleepDeeply);
    say(`nobody touches it for ${minutes} minutes`);
    await sleep(minutes * 60_000);
    for (const template of ['arrival', 'siren.start', 'siren.start']) {
      result(`${template} arrives after`, (await deliver(template, {}, 120_000)).ms, 5000);
      // Time enough to fall asleep again.
      await sleep(minutes * 6000);
    }
    const { link } = await mock('state');
    await mock('dead');
    const dead = Date.now();
    const next = await until(async () => (await mock('state')).links.find((l) => Date.parse(l.openedAt) > dead), 20 * 60_000, 500);
    result(`with a ping every ${link?.keepaliveSec} s a dead line is replaced after`, next ? Date.parse(next.openedAt) - dead : null, ((link?.keepaliveSec ?? 0) + 90) * 1000);
    await hands('Plug the cable in again and unlock the phone.', wakeUp);
    const slept = await processor();
    say(slept);
    const [all, awake] = (slept ?? '').split(' realtime').map(length);
    result('the processor really slept, otherwise nothing above counts', all > 0 && awake / all < 0.5);
    await forget();
    await open('harness/diary');
    await sleep(5000);
    const diary = (await flutter(/HARNESS {3}/)).map((l) => l.replace(/.*HARNESS {3}/, ''));
    const rang = diary.find((l) => /reminder.* ms late/.test(l));
    result('the end of a timer meanwhile rang late by', rang ? late(rang) : null, 5000);
    say(diary.join('\n          '));
  },

  /** Puts everything back that a step may have changed, and removes the harness. */
  async tidy() {
    await wakeUp();
    await airplane(false);
    await sh('svc wifi enable; svc data enable');
    await sh(`locksettings clear --old ${PIN}`);
    await sh('settings put global auto_time 1; settings put global auto_time_zone 1; cmd notification set_dnd off');
    await exempt(false);
    if (apk !== '-') say(`uninstalled: ${await adb(['uninstall', APP])}`);
    await sh('cmd statusbar collapse');
    await home();
  },
};

/** When a line of the log was written. */
const moment = (line) => Date.parse(`2000-${line.slice(0, 18).replace(' ', 'T')}Z`);

/** What the harness itself has written into the log. */
const flutter = async (pattern) => (await adb(['logcat', '-d', '-v', 'time', '-s', 'flutter:I'])).split('\n').filter((l) => pattern.test(l));

/**
 * All alarms of the core that will ring. Further down Android lists the cancelled ones. The app itself may be on the
 * same phone, and its alarms have the same names.
 */
const alarmList = async () => (await sh('dumpsys alarm')).split('Removal history')[0].split(/\bAlarm\{/).slice(1).filter((a) => a.split('\n')[0].includes(` ${APP}}`));
const allAlarms = async () => {
  return [...new Set((await alarmList()).map((a) => a.match(/tag=\*walarm\*:online\.fambrella\.core\.alarm\.(\w+)/)?.[1]).filter(Boolean))];
};

/** The same without the one for reminders. */
const alarms = async () => (await allAlarms()).filter((n) => n !== 'Reminder');

const service = async () => (await sh(`dumpsys activity services ${APP}`)).includes('FbCoreService');

/** What the service is for Android. */
async function types() {
  const found = (await sh(`dumpsys activity services ${APP}`)).match(/isForeground=true.*?types=(?:0x)?([0-9a-f]+)/i);
  const bits = parseInt(found?.[1] ?? '0', 16);
  return [bits & 0x40000000 && 'specialUse', bits & 8 && 'location'].filter(Boolean).join(' + ') || 'nothing';
}

async function becomes(when, wanted) {
  await until(async () => (await types()) === wanted, 15_000, 500);
  const now = await types();
  result(`${when}: the service is "${now}"`, now === wanted);
}

/** Whether the APK was built with FB_SPECIAL_USE=false. */
const lean = async () => !(await sh(`dumpsys package ${APP}`)).includes('FOREGROUND_SERVICE_SPECIAL_USE');

const shared = (enabled) => mock('config', { tracking: { enabled } });
const locate = async (what, ...names) => {
  for (const name of names) await sh(`pm ${what} ${APP} android.permission.ACCESS_${name}_LOCATION`);
};

/** The kind of network of the newest connection. */
const over = async () => (await mock('state')).links.at(-1).network;

/** The encrypted files of the core: the session, the configuration, faces. */
const files = async () => (await sh(`run-as ${APP} find /data/user_de/0/${APP}/no_backup/fb/files -type f`)).split('\n').filter((l) => l.startsWith('/'));

/** What Android has done for the notifications of this app since the log was emptied, by its own event log. */
async function alerts() {
  const lines = (await adb(['logcat', '-b', 'events', '-d', '-s', 'notification_alert'])).split('\n').filter((l) => l.includes(APP));
  return lines.map((l) => {
    const [key, buzz, beep, , , muted] = l.slice(l.lastIndexOf('[') + 1, l.lastIndexOf(']')).split(/,(?=-?\d+(?:,|$))/);
    return { tag: key.split('|').slice(3, -1).join('|'), sound: beep === '1', vibration: buzz === '1', muted: Number(muted ?? 0) };
  });
}

/** Everything that plays at this moment, with what it plays for. */
const playing = async () => (await sh('dumpsys audio')).split('\n').filter((l) => /state:started/.test(l)).map((l) => l.match(/usage=(\w+)/)?.[1] ?? l.trim());

/** Leaves every alert to the core, as if fb_alert were not there, or gives them back. Counts from the next process on. */
async function alone(on) {
  await tell('alone', on ? 'on' : 'off');
  const since = Date.now();
  await kill();
  result(`${on ? 'alerts are left to the core' : 'fb_alert is back'}: connected again after`, await connected(since, 120_000), 120_000);
}

/** How often Android has thrown a change away since the log was emptied, because they came too fast. */
const dropped = async () => (await adb(['logcat', '-d'])).split('\n').filter((l) => /enqueue rate/i.test(l)).length;

const loud = async () => (await playing()).includes('USAGE_ALARM');

/**
 * What the phone has told the server about the sound of an envelope, and after how many milliseconds. When it was
 * [heard], a "failed" is not the last word: on a slow phone the sound may begin after the server had to know.
 */
const verdict = (e, heard) => until(async () => {
  const told = (await mock('state'))?.sent.find((s) => s.id === e.id)?.ms ?? {};
  return ('ringing' in told || (!heard && 'failed' in told)) && told;
}, 12_000);

/** Takes a siren back and waits until it is quiet. */
async function stop(siren) {
  await mock('send', { template: 'siren.stop', sirenId: siren.data.sirenId });
  return until(async () => !(await loud()), 10_000, 300);
}

/**
 * A chat message and 100 ms later a siren. With "offline" both wait for the end of airplane mode, when they come
 * together and Android mutes most notifications for a while. With "goesOn" the siren is not taken back.
 */
async function tandem(when, { offline, goesOn } = {}) {
  await adb(['logcat', '-b', 'events', '-c']);
  if (offline) {
    await airplane(true);
    await sleep(5000);
  }
  await mock('send', { template: 'chat' });
  await sleep(100);
  const siren = await mock('send', { template: 'siren.start' });
  if (offline) {
    await sleep(2000);
    await airplane(false);
  }
  const heard = !!(await until(loud, offline ? 60_000 : 10_000, 100));
  const told = await verdict(siren, heard);
  result(`${when}: a siren 100 ms behind a chat message is heard`, heard);
  result('… and the server knows it, after its arrival within', told && 'ringing' in told ? told.ringing - told.delivered : null, 3500);
  say(`Android says: ${JSON.stringify(await alerts())}`);
  if (!heard) await whySilent();
  if (!goesOn) result('… and it is quiet when it is taken back', await stop(siren));
  return siren;
}

/** In total silence nothing can ring, and nobody may believe that it does. */
async function silenced(who) {
  await sh('cmd notification set_dnd none');
  const siren = await mock('send', { template: 'siren.start' });
  const told = await verdict(siren);
  result(`${who}, in total silence: the server knows that it does not ring`, !!told && !('ringing' in told));
  await sh('cmd notification set_dnd off');
  await stop(siren);
}

/** The core rings with a notification, and any other one that makes a sound ends that. It has to go on, but not for ever. */
async function besides() {
  const since = Date.now();
  const siren = await mock('send', { template: 'siren.start' });
  result('the core alone: a siren rings', await until(loud, 10_000, 100));
  await mock('send', { template: 'arrival' });
  await sleep(3000);
  result('… a message of ours does not end it', await loud());
  await sh('cmd notification post -t "Another app" harness "makes a sound"');
  await sleep(4000);
  result('… nor does the sound of another app', await loud());
  await kill();
  await sleep(3000);
  result('… nor the end of our process', await loud());
  result('… after a minute it is over', await until(async () => !(await loud()), 150_000, 500));
  say(`… that was ${Math.round((Date.now() - since) / 1000)} s after it began`);
  await sleep(3000);
  result('… for good', !(await loud()));
  result('… and it can still be read', (await notifications()).some((n) => n.tag === siren.notify.tag));
  await stop(siren);
}

/** Sixty envelopes in one go, every sixth a question. */
const flood = async () => {
  for (let i = 0; i < 60; i++) await mock('send', { template: i % 6 ? 'arrival' : 'checkin.ask' });
};
const through = () => until(async () => !(await mock('state')).waiting.length, 120_000, 500);

/** Arrived is not shown: Android needs its time for each of them. */
const allShown = () => until(async () => (await mock('state')).sent.every((s) => ['shown', 'ringing', 'failed'].some((k) => k in s.ms)), 180_000, 500);

const takeBack = async () => {
  for (const n of await notifications()) if (n.tag !== 'null') await mock('send', { template: 'cancel', tag: n.tag });
};

/** Begins to measure how busy this computer is. The answer gives the percentage since then. */
function load() {
  const sum = () => cpus().reduce(([busy, all], { times }) => {
    const total = Object.values(times).reduce((a, b) => a + b);
    return [busy + total - times.idle, all + total];
  }, [0, 0]);
  const before = sum();
  return () => {
    const now = sum();
    return Math.round((100 * (now[0] - before[0])) / Math.max(1, now[1] - before[1]));
  };
}

/** Many more notifications than Android allows, and then a siren and an SOS. */
async function crowded(who) {
  const heard = async (e, what) => {
    const rang = !!(await until(loud, 10_000, 100));
    const told = await verdict(e, rang);
    result(`${who}, ${what} is confirmed after`, told && 'delivered' in told ? told.delivered : null, 2000);
    result('… it is heard, and the server knows it, after its arrival within', rang && told && 'ringing' in told ? told.ringing - told.delivered : null, 5000);
    if (!rang) await whySilent();
  };
  const lies = async (e) => (await notifications()).some((n) => n.tag === e.notify.tag);
  const seen = (e) => until(async () => (await lies(e)) || (await screen()).some((n) => n.text.includes(e.notify.title)), 15_000, 500);
  await forget();
  await flood();
  result(`${who}: 60 notifications are through`, await through());
  let since = Date.now();
  result('… and shown, after another', (await allShown()) && Date.now() - since, 60_000);
  await sleep(2000);
  const [all, asked] = [await records(), (await notifications()).filter((n) => /^checkin:/.test(n.tag)).length];
  result(`… and room was made: ${all.length} are there with their headings, ${asked} of them questions`, all.length > 20 && all.length <= 45);
  const siren = await mock('send', { template: 'siren.start' });
  await heard(siren, 'with a full list: the siren');
  result('… and seen', await seen(siren));
  await stop(siren);
  // Now the SOS comes in the middle of it.
  const more = flood();
  await sleep(500);
  const sos = await mock('send', { template: 'sos.start' });
  await heard(sos, 'in the middle of 60 more: an SOS');
  await more;
  await through();
  await allShown();
  await sleep(2000);
  result('… and it has not been pushed out', await seen(sos));
  await picture(`full ${who}`.replaceAll(' ', '-'));
  const refused = (await adb(['logcat', '-d', '-v', 'time'])).split('\n').filter((l) => /already posted or enqueued/.test(l) && l.includes(APP));
  result(`… and Android has refused nothing (${refused.length})`, !refused.length);
  await mock('send', { template: 'sos.end', sosId: sos.data.sosId });
  await until(async () => !(await loud()), 10_000, 300);
  await takeBack();
  since = Date.now();
  const left = async () => (await records()).filter((n) => n.tag !== 'null').map((n) => n.tag);
  result('… and everything can be taken back, headings included, after', await gone(async () => (await left()).length, since, 90_000), 60_000);
  const rest = await left();
  if (rest.length) say(`still there: ${rest.join(' ')}`);
}

/** Restarts the phone with a PIN. Before anybody unlocks it a siren has to ring and a medicine has to remind. */
async function beforeUnlock(who) {
  say(await sh(`locksettings set-pin ${PIN}`));
  await mock('config', { reminders: [], reminder: 150 });
  await sleep(3000);
  const { off, started } = await restart();
  result('restarted and still locked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
  const ms = await connected(off, 180_000);
  result('… connected after', ms === null ? null : off + ms - started, 90_000);
  const siren = await tandem(`${who}, before the first unlock`, { goesOn: true });
  // What Android has been given and what a person sees are two things.
  await sh('input keyevent WAKEUP');
  const read = await until(async () => (await screen()).some((n) => n.text.includes('Mehmet seni arıyor')), 60_000, 1000);
  await picture(`locked ${who}`.replaceAll(' ', '-'));
  result('… it can be read on the lock screen', !!read);
  if (!read) say(`the screen says: ${(await screen()).map((n) => n.text).join(' | ')}`);
  result('… and it is quiet when it is taken back', await stop(siren));
  await rings('on a locked phone');
  result('… still locked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
  await sh('input keyevent WAKEUP; wm dismiss-keyguard');
  await sleep(1500);
  await sh(`input text ${PIN}; input keyevent ENTER`);
  await sleep(8000);
  result('unlocked: still connected', (await mock('state')).connected);
  say(await sh(`locksettings clear --old ${PIN}`));
}

/** Everything that can say why an alarm makes no sound. */
async function whySilent() {
  const lines = (text, pattern, most) => text.split('\n').filter((l) => pattern.test(l)).slice(-most).map((l) => l.trim().slice(0, 260));
  const [audio, dump, log] = [await sh('dumpsys audio'), await sh('dumpsys notification --noredact'), await adb(['logcat', '-d', '-v', 'time'])];
  const record = dump.split('NotificationRecord(').slice(1).find((r) => r.includes(`pkg=${APP}`) && r.includes('channel=alarm')) ?? '';
  say(`why it is silent:
          ${[
    `players: ${lines(audio, /AudioPlaybackConfiguration|state:started/, 12).join(' | ') || 'none'}`,
    `volume: ${(audio.match(/- STREAM_ALARM:[\s\S]*?(?=\n- STREAM_)/)?.[0] ?? '?').replace(/\s+/g, ' ')}`,
    ...lines(record.split('\n  NotificationRecord')[0], /ound|importance|Importance|flags=|ntercept|uppress|vibrat/, 20),
    ...lines(dump, /mDisableNotificationEffects|mSystemReady|mSoundNotificationKey|mInCall|mZenMode|DisableNotif|Effects/, 12),
    ...lines(log, /Ringtone|NotificationPlayer|NotificationAttention|NotificationService|MediaPlayer|AudioService|NotifyFlow/i, 30),
  ].join('\n          ')}`);
}

/** What Android plans for the core. */
async function planned(slot = 'Reminder') {
  const found = (await sh('dumpsys alarm')).split(/\n(?=\s+\w+ #\d+: Alarm\{)/).find((a) => a.includes(` ${APP}}`) && a.includes(`core.alarm.${slot}\n`));
  return found?.split('\n').filter((l) => /origWhen=|policyWhenElapsed|whenElapsed=|triggerTime/.test(l)).join(' ').replace(/\s+/g, ' ').trim() ?? `no alarm "${slot}"`;
}

/** Waits for a reminder and says how late it was by the core's own clock. A process that has to start first needs longer. */
async function rings(where, limit = 5000) {
  const line = await until(async () => (await logs(/reminder: \w+, -?\d+ ms late/)).at(-1), 240_000, 1000);
  result(`a medicine ${where}: late by`, line ? late(line) : null, limit);
  result('… and it is on the screen', await until(async () => (await notifications()).some((n) => n.title === 'İlaç zamanı'), 10_000));
}

async function sleepDeeply() {
  await sh('dumpsys battery unplug; dumpsys batterystats --reset');
  await sh('input keyevent SLEEP');
  await sleep(2000);
  await sh('dumpsys deviceidle enable all');
  say(await sh('dumpsys deviceidle force-idle'));
}

async function wakeUp() {
  await sh('dumpsys deviceidle unforce; dumpsys battery reset; input keyevent WAKEUP');
  await sh('wm dismiss-keyguard');
}

/** Asks for something that only a hand can do. Without a terminal, on a virtual phone, [instead] does it. */
async function hands(what, instead) {
  if (!process.stdin.isTTY) return instead();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  await terminal.question(`\n>>> ${what} Then press Enter here. `);
  terminal.close();
}

/** "1h 2m 3s 4ms" in milliseconds. */
const length = (text) => [...text.replace(/\(.*?\)/g, '').matchAll(/(\d+)(ms|[dhms])\b/g)].reduce((sum, [, n, unit]) => sum + n * { d: 864e5, h: 36e5, m: 6e4, s: 1e3, ms: 1 }[unit], 0);

/** How much of the time without a cable the processor was awake. On a virtual phone that is all of it. */
const processor = async () => (await sh('dumpsys batterystats')).match(/Time on battery screen off:.*/)?.[0];

/** What an app may do to wake a sleeping phone, from most to least. */
const RIGHTS = {
  free: 'free from battery limits',
  exact: 'with battery limits, exact alarms allowed',
  none: 'with battery limits, exact alarms not allowed',
};

async function allow(right) {
  await exempt(right === 'free');
  await sh(`cmd appops set ${APP} SCHEDULE_EXACT_ALARM ${{ free: 'default', exact: 'allow', none: 'deny' }[right]}`);
  // Android ends an app when it loses this right.
  await sleep(4000);
  await connected(0);
}

/**
 * Lets the process stand still, as if the processor slept. That of a virtual phone never does, so a timer inside the
 * process would hide an alarm that comes late. Android wakes the process again for an alarm.
 */
const freeze = () => sh(`am freeze ${APP}`);
const frozen = async () => (await sh(`dumpsys activity processes ${APP}`)).match(new RegExp(`:${APP}/[\\s\\S]*?isFrozen=(\\w+)`))?.[1] === 'true';

/** After how many milliseconds the phone has confirmed an envelope, or null. */
const confirmed = async (id) => (await mock('state'))?.sent.find((e) => e.id === id)?.ms.delivered ?? null;
const late = (line) => Number(line.match(/(-?\d+) ms late/)[1]);

/**
 * Keeps the process standing still until [check] is true. Android sometimes wakes it for something else. That is said,
 * and it has to stand still again at once.
 */
async function stillUntil(check, ms) {
  const others = [];
  const found = await until(async () => {
    const value = await check();
    if (value) return value;
    if (await frozen()) return null;
    const why = (await adb(['logcat', '-b', 'events', '-d', '-v', 'time'])).split('\n').findLast((l) => l.includes('am_unfreeze') && l.includes(APP));
    // It may be what we wait for. Then it needs a moment.
    await sleep(2000);
    const now = await check();
    if (now) return now;
    others.push(why?.slice(6) ?? 'nobody knows why');
    await freeze();
    return null;
  }, ms, 300);
  if (others.length) say(`also woken ${others.length} times: ${others.join('; ')}`);
  return found;
}

/** The control: a frozen process does nothing at all, not even confirm an envelope, and does so when it runs again. */
async function standsStill() {
  await freeze();
  const { id } = await mock('send', { template: 'arrival' });
  // After ten seconds the server would give up this connection.
  await sleep(6500);
  result('frozen: an envelope is not confirmed', (await confirmed(id)) === null && (await frozen()));
  await sh(`am unfreeze ${APP}`);
  // Android closes the connections of a frozen process, so it may have to connect again first.
  result('… running again: it is, after', await until(() => confirmed(id), 20_000), 22_000);
}

async function deadLine(right) {
  const KEEPALIVE = 60;
  say(`-- ${RIGHTS[right]}`);
  await allow(right);
  await faults({ keepaliveSec: KEEPALIVE });
  const again = Date.now();
  await mock('drop');
  await connected(again);
  await sleepDeeply();
  await standsStill();
  await sleep(3000);
  await forget();
  await mock('dead');
  const dead = Date.now();
  await freeze();
  const siren = await mock('send', { template: 'siren.start' });
  say(await planned('Link'));
  const rang = await stillUntil(async () => (await logs(/alarm: Link/))[0], 10 * 60_000);
  result('the alarm that looks after the connection is late by', rang ? late(rang) : null, right === 'none' ? 10 * 60_000 : 5000);
  const link = await until(async () => (await mock('state')).links.find((l) => Date.parse(l.openedAt) > dead), 5 * 60_000, 500);
  result('the dead line was replaced after', link ? Date.parse(link.openedAt) - dead : null, right === 'none' ? 10 * 60_000 : (KEEPALIVE + 75) * 1000);
  result('… and a siren that waited came after', await until(() => confirmed(siren.id), 30_000), right === 'none' ? 10 * 60_000 : (KEEPALIVE + 80) * 1000);
  say((await logs(/./)).map((l) => l.slice(6)).join('\n          '));
  await wakeUp();
  await faults({ keepaliveSec: null });
}

async function sleeping(right) {
  const KEEPALIVE = 60;
  await allow(right);
  await faults({ keepaliveSec: KEEPALIVE });
  const again = Date.now();
  await mock('drop');
  await connected(again);
  await sleepDeeply();
  const since = Date.now();
  const before = (await mock('state')).links.at(-1).openedAt;
  const minutes = 3.5;
  say(`asleep for ${minutes} minutes with a ping every ${KEEPALIVE} s, ${RIGHTS[right]}`);
  await sleep(minutes * 60_000);
  const pongs = ((await mock('log?n=300')) ?? []).filter((l) => l.text.startsWith('pong') && Date.parse(l.at) > since);
  result('pings answered in deep sleep', pongs.length >= 3 ? pongs.map((l) => l.text.match(/\d+/)[0]).join(', ') + ' ms' : null);
  result('… over the same connection', (await mock('state')).links.at(-1).openedAt === before);
  result('… the phone is really in deep sleep', (await sh('dumpsys deviceidle get deep')) === 'IDLE');
  result('… an envelope arrives after', (await deliver('arrival')).ms, 5000);
  result('… an emergency arrives after', (await deliver('siren.start')).ms, 5000);
  say(await processor());
  await wakeUp();
  await faults({ keepaliveSec: null });
  await allow('free');
}

// ------------------------------------------------------------------------------------------------ start

if (apk === 'steps' || wanted.length === 0) {
  console.log(Object.keys(steps).join(' '));
} else {
  await startServer();
  try {
    for (const name of wanted) {
      if (!steps[name]) throw new Error(`no step "${name}", there are: ${Object.keys(steps).join(' ')}`);
      say(`--- ${name}`);
      try {
        await steps[name]();
      } catch (e) {
        result(`${name} went wrong`, null);
        say(e.stack);
      }
      const crash = await adb(['logcat', '-b', 'crash', '-d']);
      if (crash.includes(APP) && !/shell-induced crash/.test(crash)) {
        result('no crash', null);
        say(crash.split('\n').slice(0, 30).join('\n          '));
      }
      await adb(['logcat', '-b', 'crash', '-c']);
    }
  } finally {
    server?.kill();
  }
  console.log(`\n${results.filter((r) => r.good).length} of ${results.length} as it should be`);
  for (const r of results.filter((r) => !r.good)) console.log(`FAIL ${r.what}: ${r.shown}`);
}
