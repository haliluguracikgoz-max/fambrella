#!/usr/bin/env node
// Proves on an emulator or a real phone what a family relies on: the native core stays reachable while the phone
// sleeps, after the app was ended, after a restart, and after the network or the server was gone. It steers the
// harness over adb, plays the server with mock-server.mjs and prints what it has measured.
//
//   node packages/harness/prove.mjs <harness.apk, or - when it is installed> <step> [step …]
//   node packages/harness/prove.mjs steps                                     what there is
//
// ADB_SERIAL chooses the phone, PROOF_DIR where the pictures go. "tidy" at the end puts the phone back in order.

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const APP = 'online.fambrella.harness';
const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ?? '8788';
const OUT = process.env.PROOF_DIR ?? join(HERE, 'build', 'proof');
const PIN = '2580';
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
    const xml = await sh('uiautomator dump --compressed /sdcard/ui.xml >/dev/null && cat /sdcard/ui.xml');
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

async function shade(shown) {
  await sh(`cmd statusbar ${shown ? 'expand-notifications' : 'collapse'}`);
  await sleep(1500);
}

/** Titles and texts of the notifications of the harness. */
async function notifications() {
  const dump = await sh('dumpsys notification --noredact');
  return dump.split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${APP}`)).map((r) => {
    const of = (name) => r.match(new RegExp(`android\\.${name}=\\S+ \\((.*?)\\)\\n`, 's'))?.[1] ?? '';
    return { tag: r.match(/tag=(\S+)/)?.[1], channel: r.match(/channel=(\S+)/)?.[1], title: of('title'), text: of('text') };
  });
}

/** Restarts the phone and waits until Android says that it has started. */
async function restart() {
  await adb(['reboot']);
  await sleep(5000);
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 1000);
  return Date.now();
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
    if (apk !== '-') say((await adb(['install', '-r', apk], { timeout: 180_000 })).split('\n').at(-1));
    await sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
    await exempt(true);
    await forget();
    const since = Date.now();
    await open('harness/configure');
    result('signed in and connected, first start of the app included', await connected(since, 120_000), 90_000);
    await sleep(4000);
    await home();
    result('an ordinary envelope arrives', (await deliver('arrival')).ms, 5000);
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
    result('wiped off the list of recent apps: the same process goes on', (await pid()) === before);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
  },

  /** Another network, none at all, and a call that waits meanwhile. */
  async network() {
    let since = Date.now();
    await sh('svc wifi disable');
    result('Wi-Fi gone: connected over the mobile network after', await connected(since), 30_000);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    since = Date.now();
    await sh('svc wifi enable');
    result('Wi-Fi back: moved over to it after', await connected(since, 60_000), 60_000);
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

  /** Deep sleep for longer than one keep-alive interval, and a line that goes dead meanwhile. */
  async doze() {
    await sleeping(true);
  },

  /** The same without freedom from battery limits. */
  async 'doze-limited'() {
    await sleeping(false);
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
    await rings('60 s after the app was killed');
    for (const free of [true, false]) {
      await exempt(free);
      await forget();
      await mock('config', { reminders: [], reminder: 100 });
      await sleep(3000);
      await sleepDeeply();
      say(await planned());
      await rings(`in deep sleep, ${free ? 'free from' : 'with'} battery limits`);
      await wakeUp();
    }
    await exempt(true);
  },

  /** The phone restarts, with a medicine to come. */
  async reboot() {
    await mock('config', { reminders: [], reminder: 150 });
    await sleep(3000);
    const started = await restart();
    const link = (await mock('state')).links.findLast((l) => !l.closedAt);
    result('restarted: connected after', link ? Date.parse(link.openedAt) - started : await connected(started), 60_000);
    result('… and an envelope arrives after', (await deliver('arrival')).ms, 5000);
    await rings('after a restart');
    say((await logs(/system:|process:|service:/)).join('\n          '));
  },

  /** The phone restarts at night with a PIN: nobody has unlocked it yet. */
  async locked() {
    say(await sh(`locksettings set-pin ${PIN}`));
    await mock('config', { reminders: [], reminder: 150 });
    await sleep(3000);
    const started = await restart();
    result('restarted and still locked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
    result('… connected after', await connected(started - 60_000).then((ms) => ms === null ? null : ms - 60_000), 90_000);
    result('… an envelope arrives after', (await deliver('chat')).ms, 5000);
    result('… an emergency arrives after', (await deliver('siren.start')).ms, 5000);
    await sleep(3000);
    await sh('input keyevent WAKEUP');
    await sleep(2000);
    await picture('locked');
    say(JSON.stringify(await notifications()));
    await rings('on a locked phone');
    result('… still locked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
    await sh('input keyevent WAKEUP; wm dismiss-keyguard');
    await sleep(1500);
    await sh(`input text ${PIN}; input keyevent ENTER`);
    await sleep(8000);
    result('unlocked: still connected', (await mock('state')).connected);
    say(await sh(`locksettings clear --old ${PIN}`));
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
    result('… no service', !(await sh(`dumpsys activity services ${APP}`)).includes('FbCoreService'));
    result('… no alarm', !(await alarms()).length);
    result('… one question', (await notifications()).filter((n) => n.title === 'Koruma durduruldu. Tekrar açılsın mı?').length === 1);
    await kill();
    await sleep(3000);
    await tell('link');
    await sleep(8000);
    result('… the next process also stays quiet', !(await mock('state')).connected);
    await shade(true);
    await picture('ended');
    const since = Date.now();
    await tap('Tekrar aç');
    result('… its button: connected again after', await connected(since), 15_000);
    await shade(false);
    await sh(`am stop-app ${APP}`);
    await sleep(3000);
    const opened = Date.now();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    result('ended once more, then the app was opened: connected again after', await connected(opened), 60_000);
    await home();
  },

  /** The protection is stopped in the app, and an SOS interrupts that. */
  async pause() {
    await open('harness/pause');
    await until(async () => (await calls('/device/pause'))[0], 20_000);
    await home();
    await sleep(3000);
    result('protection stopped: the server knows', (await calls('/device/pause')).at(-1)?.body.paused);
    result('… no connection', !(await mock('state')).connected);
    result('… no service', !(await sh(`dumpsys activity services ${APP}`)).includes('FbCoreService'));
    result('… no alarm', !(await alarms()).length);
    await tell('ok');
    result('… "I am OK" still goes out', await until(async () => (await calls('/device/ok'))[0], 20_000).then(Boolean));
    await forget();
    await mock('config', { reminders: [], reminder: 60 });
    await open('harness/sync');
    await home();
    await rings('while the protection is stopped');
    await kill();
    await sleep(3000);
    let since = Date.now();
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
    result('refused in the middle of an SOS: the service goes on', (await sh(`dumpsys activity services ${APP}`)).includes('FbCoreService'));
    await tell('sos-end');
    await until(async () => !(await files()).length, 20_000);
    result('… the SOS is over: nothing is left on the disk', (await files()).join(' ') || true);
    result('… no service', !(await sh(`dumpsys activity services ${APP}`)).includes('FbCoreService'));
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
    await open('harness/configure');
    result('signed in again: connected after', await connected(since), 30_000);
    await forget();
    await open('harness/elsewhere');
    result('… and it is forgotten', await until(async () => (await flutter(/elsewhere: false/))[0], 20_000, 500).then(Boolean));
    await open('harness/clear');
    await sleep(6000);
    result('signed out by the person: nothing is left', !(await files()).length && !(await alarms()).length && !(await notifications()).length);
    await open('harness/configure');
    await home();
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
    await sleep(minutes * 60_000);
    const { links, link } = await mock('state');
    result(`${minutes} minutes in deep sleep: connections`, links.filter((l) => Date.parse(l.openedAt) >= since).length === 1);
    say(`${link.pings} pings, now every ${link.keepaliveSec} s`);
    result('… an envelope arrives after', (await deliver('arrival')).ms, 5000);
    await wakeUp();
    await forget();
    await open('harness/diary');
    await sleep(5000);
    say((await flutter(/HARNESS {3}/)).map((l) => l.replace(/.*HARNESS {3}/, '')).join('\n          '));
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

/** What the harness itself has written into the log. */
const flutter = async (pattern) => (await adb(['logcat', '-d', '-v', 'time', '-s', 'flutter:I'])).split('\n').filter((l) => pattern.test(l));

/** The alarms of the core, without the one for reminders. */
const alarms = async () => [...new Set([...(await sh('dumpsys alarm')).split('Alarm Stats')[0].matchAll(/tag=\*walarm\*:online\.fambrella\.core\.alarm\.(\w+)/g)].map((m) => m[1]))].filter((n) => n !== 'Reminder');

/** The encrypted files of the core: the session, the configuration, faces. */
const files = async () => (await sh(`run-as ${APP} find /data/user_de/0/${APP}/no_backup/fb/files -type f`)).split('\n').filter((l) => l.startsWith('/'));

/** What Android plans for the core. */
async function planned() {
  const dump = await sh('dumpsys alarm');
  const at = dump.indexOf('core.alarm.Reminder');
  return at < 0 ? 'no alarm for a reminder' : dump.slice(at - 200, at + 700).split('\n').filter((l) => /Reminder|origWhen|whenElapsed|Alarm clock|flags/.test(l)).join(' ').replace(/\s+/g, ' ');
}

/** Waits for a reminder and says how late it was by the core's own clock. */
async function rings(where) {
  const line = await until(async () => (await logs(/reminder: \w+, -?\d+ ms late/)).at(-1), 240_000, 1000);
  result(`a medicine ${where}: late by`, line ? Number(line.match(/(-?\d+) ms late/)[1]) : null, 5000);
  result('… and it is on the screen', await until(async () => (await notifications()).some((n) => n.title === 'İlaç zamanı'), 10_000));
}

async function sleepDeeply() {
  await sh('dumpsys battery unplug');
  await sh('input keyevent SLEEP');
  await sleep(2000);
  await sh('dumpsys deviceidle enable all');
  say(await sh('dumpsys deviceidle force-idle'));
}

async function wakeUp() {
  await sh('dumpsys deviceidle unforce; dumpsys battery reset; input keyevent WAKEUP');
  await sh('wm dismiss-keyguard');
}

async function sleeping(free) {
  const KEEPALIVE = 60;
  await exempt(free);
  await faults({ keepaliveSec: KEEPALIVE });
  const again = Date.now();
  await mock('drop');
  await connected(again);
  await sleepDeeply();
  const since = Date.now();
  const before = (await mock('state')).links.at(-1).openedAt;
  const minutes = 3.5;
  say(`asleep for ${minutes} minutes with a ping every ${KEEPALIVE} s, ${free ? 'free from' : 'with'} battery limits`);
  await sleep(minutes * 60_000);
  const pongs = ((await mock('log?n=300')) ?? []).filter((l) => l.text.startsWith('pong') && Date.parse(l.at) > since);
  result('pings answered in deep sleep', pongs.length >= 3 ? pongs.map((l) => l.text.match(/\d+/)[0]).join(', ') + ' ms' : null);
  result('… over the same connection', (await mock('state')).links.at(-1).openedAt === before);
  result('… the phone is really in deep sleep', (await sh('dumpsys deviceidle get deep')) === 'IDLE');
  result('… an envelope arrives after', (await deliver('arrival')).ms, 5000);
  result('… an emergency arrives after', (await deliver('siren.start')).ms, 5000);
  // From now on the line is dead without anybody saying so. Only the alarm of the phone can find out.
  const lastPing = Date.parse(((await mock('log?n=300')) ?? []).findLast((l) => l.text.startsWith('pong')).at);
  await faults({ silence: true });
  const dead = Date.now();
  const next = await until(async () => (await mock('state')).links.find((l) => Date.parse(l.openedAt) > dead), 11 * 60_000, 1000);
  await faults({ silence: false });
  const due = Math.max(lastPing, dead) + (KEEPALIVE + 60) * 1000;
  result('dead line: the alarm that finds out was late by', next ? Date.parse(next.openedAt) - due : null, 30_000);
  result('… connected again after', next ? await connected(Date.parse(next.openedAt)) : null, 60_000);
  await wakeUp();
  await faults({ keepaliveSec: null });
  await exempt(true);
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
