#!/usr/bin/env node
// Proves on an emulator or a real phone that an alarm is heard and an SOS arrives: on a silent and locked phone, in Do
// Not Disturb, after the app was ended, without internet and in the middle of a restart. Like the proof of the core
// (packages/harness/prove.mjs) it steers the harness over adb and plays the server.
//
//   node packages/fb_alert/tool/prove.mjs <harness.apk, or - when it is installed> <step> [step …]
//   node packages/fb_alert/tool/prove.mjs steps                                    what there is
//
// ADB_SERIAL chooses the phone, PROOF_DIR where the pictures go. EMULATOR is the whole command that starts a virtual
// phone, for the steps that restart it. "tidy" at the end puts the phone back in order.

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { cpus, freemem } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const APP = 'online.fambrella.harness';
const ALERT = 'online.fambrella.alert';
const TALKBACK = 'com.google.android.marvin.talkback';
const HERE = dirname(fileURLToPath(import.meta.url));
// Not the 8788 of the harness: the app itself, when it is on the phone too, would sign in there, and each would push the
// other one off the line.
const PORT = process.env.PORT ?? '8799';
const OUT = process.env.PROOF_DIR ?? join(HERE, '..', 'build', 'proof');
const PIN = '2580';
const [apk, ...wanted] = process.argv.slice(2);

// ------------------------------------------------------------------------------------------------ the phone

// Looked at before anything is done: a phone that is switched off and not on again keeps the PIN of the proof.
const EMULATOR = process.env.EMULATOR?.split(' ');
if (EMULATOR && !existsSync(EMULATOR[0]) && !existsSync(`${EMULATOR[0]}.exe`)) {
  console.error(`EMULATOR does not name a program: ${EMULATOR[0]}`);
  process.exit(2);
}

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
const airplane = (on) => sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`);
/** Internet alone; text messages still work. */
const internet = (on) => sh(`svc wifi ${on ? 'enable' : 'disable'}; svc data ${on ? 'enable' : 'disable'}`);
/** Ends the app without a word, as Android does when it needs the memory. A release build can only be made to crash. */
const kill = async () => /not debuggable/.test(await sh(`run-as ${APP} kill -9 ${await pid()}`)) && sh(`am crash ${APP}`);

async function picture(name) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, await adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
  say(`picture ${file}`);
}

/** What this part of the app has written down since [since], as pairs of the phone's time and words. */
async function noted(since, pattern = /./) {
  const all = (await adb(['logcat', '-d', '-v', 'epoch', '-s', 'FbAlert:V'])).split('\n');
  return all.map((l) => l.match(/^\s*(\d+\.\d+) .*? FbAlert\s*: (.*)$/)).filter(Boolean)
    .map(([, at, words]) => [Math.round(Number(at) * 1000), words]).filter(([at, words]) => at >= since && pattern.test(words));
}

/** Everything readable on the screen, with the middle of each thing. [all]: also in windows above the one in use. */
async function screen(all = false) {
  for (let i = 0; i < 4; i++) {
    const xml = await sh(`uiautomator dump --compressed ${all ? '--windows ' : ''}/sdcard/ui.xml >/dev/null && cat /sdcard/ui.xml`);
    if (xml.includes('<hierarchy')) {
      return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
        const of = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
        const [x1, y1, x2, y2] = of('bounds').match(/\d+/g)?.map(Number) ?? [0, 0, 0, 0];
        return { text: of('text') || of('content-desc'), app: of('package'), x: (x1 + x2) >> 1, y: (y1 + y2) >> 1, wide: x2 - x1, high: y2 - y1 };
      });
    }
    await sleep(500);
  }
  return [];
}

/** Where something with this text is, or null after a while. */
const find = (text, ms = 6000) =>
  until(async () => {
    const here = await screen();
    const all = here.some((n) => n.text.includes(text)) ? here : await screen(true);
    return all.find((n) => n.text === text) ?? all.find((n) => n.text.includes(text));
  }, ms, 300);

/** Whether this can be read on the screen, at the latest after a while. */
const reads = async (text, ms) => !!(await find(text, ms));

async function tap(text) {
  const hit = await find(text);
  if (!hit) {
    say(`"${text}" is not on the screen: ${(await screen()).map((n) => n.text).filter(Boolean).join(' | ').slice(0, 400)}`);
    return false;
  }
  await sh(`input tap ${hit.x} ${hit.y}`);
  return true;
}

/**
 * A touch that Android takes for one of a real finger, also when a screen reader runs. Those of `input` go past it, so
 * the phone gets a second touch screen for a moment.
 */
function finger(x, y, times = 1) {
  const axis = (code, maximum) => ({ code, info: { value: 0, minimum: 0, maximum, fuzz: 0, flat: 0, resolution: 0 } });
  const lines = [
    {
      command: 'register', name: 'Finger', vid: 6353, pid: 43981, bus: 'usb',
      configuration: [
        { type: 'UI_SET_EVBIT', data: ['EV_KEY', 'EV_ABS'] },
        { type: 'UI_SET_KEYBIT', data: ['BTN_TOUCH'] },
        { type: 'UI_SET_ABSBIT', data: ['ABS_MT_SLOT', 'ABS_MT_TRACKING_ID', 'ABS_MT_POSITION_X', 'ABS_MT_POSITION_Y'] },
        { type: 'UI_SET_PROPBIT', data: ['INPUT_PROP_DIRECT'] },
      ],
      abs_info: [axis('ABS_MT_SLOT', 1), axis('ABS_MT_TRACKING_ID', 65535), axis('ABS_MT_POSITION_X', 1079), axis('ABS_MT_POSITION_Y', 2399)],
    },
  ];
  const events = (...events) => lines.push({ command: 'inject', events: [...events, 'EV_SYN', 'SYN_REPORT', 0] });
  // The first thing that happens on it is sent at once, before Android has taken notice of it. So that is nothing.
  events('EV_KEY', 'BTN_TOUCH', 0);
  lines.push({ command: 'delay', duration: 1500 });
  for (let i = 1; i <= times; i++) {
    events('EV_ABS', 'ABS_MT_SLOT', 0, 'EV_ABS', 'ABS_MT_TRACKING_ID', i, 'EV_ABS', 'ABS_MT_POSITION_X', x, 'EV_ABS', 'ABS_MT_POSITION_Y', y, 'EV_KEY', 'BTN_TOUCH', 1);
    lines.push({ command: 'delay', duration: 50 });
    events('EV_ABS', 'ABS_MT_TRACKING_ID', -1, 'EV_KEY', 'BTN_TOUCH', 0);
    lines.push({ command: 'delay', duration: 100 });
  }
  lines.push({ command: 'delay', duration: 300 });
  return sh(`printf '%s\\n' '${lines.map((l) => JSON.stringify({ id: 1, ...l })).join('\n')}' | uinput -`);
}

/** Holds something for as long as it wants. */
async function hold(text, ms) {
  const hit = await find(text);
  if (!hit) {
    say(`"${text}" is not on the screen`);
    return false;
  }
  await sh(`input swipe ${hit.x} ${hit.y} ${hit.x} ${hit.y} ${ms}`);
  return true;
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

/** The screen that is in front, for example `online.fambrella.alert.card.AlertActivity`. */
async function front() {
  const dump = await sh('dumpsys activity activities');
  return dump.match(/(?:topResumedActivity|mTopFullscreen|ResumedActivity)[=:].*? (\S+\/\S+)/)?.[1] ?? '';
}

/** Whether the lock screen is still there, perhaps behind something of ours. */
const isLocked = async () => /mInputRestricted=true|isKeyguardShowing=true|mKeyguardShowing=true/.test(await sh('dumpsys window policy; dumpsys window | grep -i keyguard'));

const isAwake = async () => /mWakefulness=Awake/.test(await sh('dumpsys power'));

/** The phone lies there: locked with a PIN, dark. */
async function lay() {
  await home();
  await sh('input keyevent SLEEP');
  await sleep(2500);
}

async function pin(on) {
  await sh(on ? `locksettings set-pin ${PIN}` : `locksettings clear --old ${PIN}`);
}

async function unlock() {
  await sh('input keyevent WAKEUP; wm dismiss-keyguard');
  await sleep(1200);
  if (await isLocked()) await sh(`input text ${PIN}; input keyevent ENTER`);
  await sleep(1500);
}

/** The volume of alarms, now and at most. */
async function alarmVolume() {
  const now = Number((await sh('cmd audio get-stream-volume 4')).match(/(\d+)\s*$/)?.[1]);
  const most = Number((await sh('cmd audio get-max-volume 4')).match(/(\d+)\s*$/)?.[1]);
  return { now, most };
}

const setAlarmVolume = (value) => sh(`cmd audio set-volume 4 ${value}`);
const setRinger = (mode) => sh(`cmd audio set-ringer-mode ${mode}`);
const ringerMode = async () => (await sh('dumpsys audio')).match(/Ringer mode:[\s\S]*?- mode \(external\) = (\w+)/)?.[1];

/** What the app plays right now, from Android's own list of players. */
async function players() {
  const app = await pid();
  if (!app) return [];
  const dump = (await sh('dumpsys audio')).split('PlaybackActivityMonitor')[1] ?? '';
  return dump.split('\n').filter((l) => l.includes('AudioPlaybackConfiguration') && l.includes(`/${app} `) && /state:started/.test(l))
    .map((l) => ({ usage: l.match(/usage=(\w+)/)?.[1], line: l.trim() }));
}

/** The time on the phone, in milliseconds. */
const phoneTime = async () => Number(await sh('date +%s%3N'));

/** What Android has written down about sound, screen and card since [since], as pairs of the phone's time and words. */
async function happened(since) {
  const found = [];
  for (const line of (await adb(['logcat', '-b', 'events,system,main', '-d', '-v', 'epoch'])).split('\n')) {
    const at = Math.round(Number(line.match(/^\s*(\d+\.\d+)/)?.[1]) * 1000);
    if (!(at >= since)) continue;
    const words =
      (/notification_enqueue.*fambrella/.test(line) && 'our notification is there') ||
      (/sysui_fullscreen_notification.*fambrella/.test(line) && 'Android fills the screen with it') ||
      line.match(/PowerManagerService: (Waking up from \w+.*)/)?.[1] ||
      (/screen_toggled: 1|power_screen_state: \[1/.test(line) && 'the screen lights up') ||
      (/wm_create_activity.*AlertActivity/.test(line) && 'the card is created') ||
      (/wm_on_resume_called.*AlertActivity/.test(line) && 'the card is in front') ||
      line.match(/(Displayed \S*AlertActivity.*)/)?.[1] ||
      line.match(/(Unblocked screen on after.*)/)?.[1];
    if (words) found.push([at, words]);
  }
  const app = await pid();
  const year = new Date().getFullYear();
  for (const line of (await sh('dumpsys audio')).split('\n')) {
    const [, day, clock, words] = line.match(/^\s*(\d\d-\d\d) (\d\d:\d\d:\d\d:\d{3}) (.*player piid:\d+.*)$/) ?? [];
    if (!day || !(words.includes(`/${app}`) || /event:started/.test(words))) continue;
    const at = Date.parse(`${year}-${day}T${clock.replace(/:(\d{3})$/, '.$1')}Z`);
    if (at >= since) found.push([at, words.slice(0, 110)]);
  }
  return found.sort((a, b) => a[0] - b[0]);
}

const TILES = { SOS: 'SosTile', 'Sessiz SOS': 'SilentSosTile', İyiyim: 'OkTile' };

/** Lights the locked phone up, opens the quick settings and touches one of our tiles there, with a finger and not by command. */
async function touchTile(label) {
  await sh(`cmd statusbar add-tile ${APP}/${ALERT}.quick.${TILES[label]}`);
  await lay();
  await sh('input keyevent WAKEUP');
  await sleep(1000);
  await sh('cmd statusbar expand-settings');
  await sleep(1500);
  await picture(`tile-${TILES[label]}`);
  return tap(label);
}

/** Opens the button from the tile on the locked phone and holds it. Returns when the phone took it, on its own clock. */
async function askForHelp() {
  const since = await phoneTime();
  await touchTile('SOS');
  await until(async () => (await front()).includes('SosActivity'), 8000);
  await hold('SOS', 2300);
  return (await until(async () => (await noted(since, /asked for/))[0], 5000))?.[0];
}

const plays = (ms = 3000) => until(async () => (await players()).some((p) => p.usage === 'USAGE_ALARM'), ms, 200).then(Boolean);
const isStill = async () => (await players()).length === 0;

/** Whether the lit screen shows the card, at the latest after a while. A touch on a dark screen would be lost. */
const cardIsThere = (ms = 8000) => until(async () => (await front()).includes('AlertActivity') && (await isAwake()), ms).then(Boolean);

/** Restarts the phone and waits until Android says that it has started. */
async function restart() {
  if (EMULATOR) {
    // The graphics of a virtual phone do not always survive a restart from within. So it is switched off and on again.
    const [program, ...options] = EMULATOR;
    await sh('reboot -p');
    await until(async () => (await adb(['get-state'])) !== 'device', 60_000, 1000);
    await sleep(5000);
    spawn(program, options, { detached: true, stdio: 'ignore' }).unref();
  } else {
    await adb(['reboot']);
  }
  await sleep(5000);
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 1000);
  return Date.now();
}

/** Text messages that Android says it has sent, the last one first. */
const texts = async () =>
  (await sh('content query --uri content://sms/sent --projection address:body:date')).split(/^Row: \d+ /m).slice(1).map((row) => {
    const [, to, body, at] = row.match(/^address=(.*?), body=([\s\S]*), date=(\d+)\s*$/) ?? [];
    return { to, body, at: Number(at) };
  });

/** Those that came after the first [before]. */
const textsSince = async (before) => (await texts()).slice(0, -before || undefined);
const read = (all) => all.forEach((t) => say(`text message to ${t.to}: ${t.body.replaceAll('\n', ' / ')}`));

// ------------------------------------------------------------------------------------------------ the server

let server = null;

async function startServer() {
  server = spawn(process.execPath, [join(HERE, '..', '..', 'harness', 'mock-server.mjs')], { env: { ...process.env, PORT } });
  mkdirSync(OUT, { recursive: true });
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

/** When the current step began. What the phone has said before does not count. */
let began = 0;

/** What the phone has told the server in this step. */
const calls = async (path, check = () => true) =>
  ((await mock(`calls?n=1000&path=${path}`)) ?? []).filter((c) => Date.parse(c.at) >= began && check(c));

/** The first such call, at the latest after [ms]. */
const heard = (path, check, ms = 10_000) => until(async () => (await calls(path, check))[0], ms);

/** Whether an answer from the card or the notification has arrived. */
const answered = async (token) => !!(await heard('/device/actions', (c) => c.body?.token === token));

const sosCall = (check = () => true, ms) => heard('/device/sos', (c) => c.path.endsWith('/sos') && check(c), ms);

async function connected(since, ms = 90_000) {
  const link = await until(async () => {
    const now = await mock('state');
    return now?.connected && now.links.findLast((l) => !l.closedAt && Date.parse(l.openedAt) >= since);
  }, ms);
  return link ? Date.parse(link.openedAt) - since : null;
}

/** The alerts of this step. Whatever nobody has answered would lie on top of the next one. */
let sentNow = [];

/** By how much the clock of the phone is ahead of this one. */
let ahead = null;

async function takeBack() {
  for (const { type, data, notify } of sentNow) {
    if (type === 'siren.start') await mock('send', { template: 'siren.stop', sirenId: data.sirenId });
    else if (type === 'sos.start') await mock('send', { template: 'sos.end', sosId: data.sosId });
    else await mock('send', { template: 'cancel', tag: notify.tag });
  }
  sentNow = [];
  await until(async () => !(await front()).includes('AlertActivity'), 4000, 400);
}

/** The server's own words. What the mock server says by itself are only samples. */
const WORDS = {
  'siren.start': { 'notify.title': 'Mehmet sana sesleniyor' },
  silent: {
    'notify.title': 'Arama, mesaj atma',
    'notify.body': 'Zeynep sessizce yardım istiyor. Bunu yalnızca listedekiler biliyor, başka kimseye söyleme.',
  },
};

/** Sends an alert and says after how many milliseconds the phone has said [state] about it. */
async function alert(template, more = {}, state = 'ringing', ms = 15_000) {
  ahead ??= (await phoneTime()) - Date.now();
  const before = cpus();
  const envelope = await mock('send', { template, ...WORDS[more.kind ?? template], ...more });
  sentNow.push(envelope);
  const sent = await until(async () => (await mock('state'))?.sent.find((e) => e.id === envelope.id && state in e.ms), ms);
  const all = (await mock('state')).sent.find((e) => e.id === envelope.id)?.ms;
  say(`this computer meanwhile: ${busy(before)}`);
  if (!sent) say(`receipts: ${JSON.stringify(all)}`);
  else say(`${template} left at ${new Date(Date.parse(sent.queuedAt) + ahead).toISOString().slice(11, 23)} by the clock of the phone`);
  return { envelope, ms: sent?.ms[state] ?? null };
}

/** The same alert [times] in a row, each on the locked and dark phone, because a single slow one says little. */
async function inARow(what, template, times) {
  const all = [];
  for (let i = 0; i < times; i++) {
    await lay();
    all.push((await alert(template)).ms ?? Infinity);
    await sleep(500);
    await takeBack();
    await until(isStill, 5000);
  }
  const sorted = all.toSorted((a, b) => a - b);
  say(`${what}, ${times} in a row: ${all.join(', ')} ms`);
  result(`${what}: the middle one rings after`, sorted[times >> 1], 1000);
  result(`${what}: the slowest one rings after`, sorted.at(-1), 1000);
}

/** Whether Android keeps the notification on the phone. Everything else it also shows on a watch without our app. */
async function staysOnPhone(tag) {
  const line = await until(
    async () => (await sh('dumpsys notification --noredact')).split('\n').find((l) => l.includes(`pkg=${APP} `) && l.includes(` tag=${tag} `)),
    5000,
  );
  say(`Android about ${tag}: ${line ? /flags=\S*/.exec(line)?.[0] : 'there is no such notification'}`);
  return line ? /LOCAL_ONLY/.test(line) : null;
}

/** Every form in which Android has listed our notifications of [tag] while [happens] and a few seconds longer. */
async function allForms(happens, seconds) {
  const looks = sh(`end=$(($(date +%s) + ${seconds})); while [ $(date +%s) -lt $end ]; do dumpsys notification --noredact | grep 'NotificationRecord(' | grep 'pkg=${APP} '; done`);
  const done = await happens();
  const forms = new Map();
  for (const line of (await looks).split('\n')) {
    const [, tag, flags] = / tag=(.*?) importance=.* flags=(\S*)/.exec(line) ?? [];
    if (tag) forms.set(`${tag} ${flags}`, { tag, flags, seen: (forms.get(`${tag} ${flags}`)?.seen ?? 0) + 1 });
  }
  return [done, [...forms.values()]];
}

// ------------------------------------------------------------------------------------------------ measuring

/** How busy this computer was since [before]: when it is full, a slow phone on it says nothing about a real one. */
function busy(before) {
  const time = (list, kinds) => list.reduce((sum, { times }) => sum + kinds.reduce((t, kind) => t + times[kind], 0), 0);
  const all = ['user', 'nice', 'sys', 'idle', 'irq'];
  const now = cpus();
  const spent = time(now, all) - time(before, all);
  const idle = time(now, ['idle']) - time(before, ['idle']);
  return `${Math.round(100 - (100 * idle) / spent)} % busy, ${(freemem() / 2 ** 30).toFixed(1)} GB free`;
}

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
    // A turn that was cut short after a restart may have left its PIN, and behind it nothing can be opened.
    const isVirtual = (await sh('getprop ro.boot.qemu')) === '1';
    if (isVirtual && /RUNNING_LOCKED/.test(await sh('dumpsys user'))) {
      await pin(false);
      await unlock();
    }
    if (apk !== '-') say((await adb(['install', '-r', '-g', apk], { timeout: 180_000 })).split('\n').at(-1));
    await sh(`dumpsys deviceidle whitelist +${APP}`);
    const since = Date.now();
    await open(`harness/configure/10.0.2.2:${PORT}`);
    result('signed in and connected', await connected(since, 120_000), 90_000);
    await sleep(3000);
    await home();
  },

  /** The first promise: a siren on a phone that is silent, locked and dark. */
  async silent() {
    await setAlarmVolume(3);
    await setRinger('SILENT');
    await pin(true);
    await lay();
    const siren = await alert('siren.start');
    result('silent, locked and dark: the siren rings after', siren.ms, 1000);
    result('… as an alarm, by Android\'s own list of players', await plays());
    const volume = await alarmVolume();
    result(`… as loud as the phone can (${volume.now} of ${volume.most})`, volume.now === volume.most);
    result('… the card fills the lit screen', await cardIsThere());
    result('… above the lock screen', await isLocked());
    await sleep(800);
    await picture('siren-silent-locked');
    await tap('Buradayım');
    result('"Buradayım" on the locked phone: at the server', await answered(siren.envelope.data.answerToken));
    await sleep(700);
    await picture('siren-answered');
    result('… it is still', await isStill());
    const after = await alarmVolume();
    result(`… the volume is back where it was (${after.now} of ${after.most})`, after.now === 3);
    result('… the phone is still silent', (await ringerMode()) === 'SILENT');
    await sh('input keyevent BACK');
  },

  /** What happens when, from the envelope to the sound and the lit card. */
  async timeline() {
    await pin(true);
    for (const round of [1, 2]) {
      await lay();
      await sleep(4000);
      const ahead = (await phoneTime()) - Date.now();
      await adb(['logcat', '-b', 'events,system,main', '-c']);
      const siren = await alert('siren.start');
      const sent = Date.parse((await mock('state')).sent.find((e) => e.id === siren.envelope.id)?.queuedAt ?? new Date()) + ahead;
      for (let i = 0; i < 3; i++) await picture(`timeline-${round}-${i}-${Math.round((await phoneTime()) - sent)}`);
      say(`round ${round}: rings after ${siren.ms} ms; what the phone wrote down, in ms after the envelope:`);
      for (const [at, words] of await happened(sent - 100)) console.log(`${String(Math.round(at - sent)).padStart(8)}  ${words}`);
      await tap('Buradayım');
      await sleep(1500);
      await sh('input keyevent BACK');
    }
  },

  /** The first alarm of a new process, which still has everything to load, and the one after it. */
  async first() {
    for (const round of [1, 2, 3]) {
      // Not by a crash: after the second one Android would no longer start it.
      await sh(`am force-stop ${APP}`);
      const since = Date.now();
      await open(`harness/configure/10.0.2.2:${PORT}`);
      if ((await connected(since)) === null) return result('the app is there again', null);
      await sleep(12_000);
      await lay();
      result(`new process ${round}: its first siren rings after`, (await alert('siren.start')).ms, 1000);
      await takeBack();
      await sleep(1500);
      result('… and the next one after', (await alert('siren.start')).ms, 1000);
      await takeBack();
    }
  },

  /** Do Not Disturb in all three kinds. */
  async dnd() {
    await setRinger('NORMAL');
    for (const [mode, heard] of [['priority', true], ['alarms', true], ['none', false]]) {
      await sh(`cmd notification set_dnd ${mode}`);
      await lay();
      const siren = await alert('siren.start', {}, heard ? 'ringing' : 'failed');
      if (heard) {
        result(`Do Not Disturb (${mode}): the siren rings after`, siren.ms, 1000);
        result('… as an alarm', await plays());
        result('… the card fills the lit screen', await cardIsThere());
        await picture(`siren-dnd-${mode}`);
        await tap('Buradayım');
      } else {
        // Then Android lets nothing sound or fill the screen. The family has to know that, and the phone keeps the alert.
        result('total silence: the phone says that it cannot be heard, after', siren.ms, 3500);
        await sh('input keyevent WAKEUP');
        await sleep(1500);
        result('… the alert is on the lock screen', await reads('Mehmet sana sesleniyor'));
        await picture(`siren-dnd-${mode}`);
        // Somebody ends the silence while it still rings.
        await sh('cmd notification set_dnd off');
        const late = await until(async () => (await mock('state')).sent.find((e) => e.id === siren.envelope.id)?.ms.ringing, 8000);
        result('… the silence ends while it rings: now the phone says that it is heard', late);
        result('… and it is', await plays());
      }
      await sleep(1500);
      await takeBack();
    }
    await sh('cmd notification set_dnd off');
  },

  /** Somebody is using the phone. Then Android shows the alert above what they are doing, with its buttons. */
  async awake() {
    await unlock();
    await sh('am start -a android.settings.SETTINGS');
    await sleep(2500);
    const siren = await alert('siren.start');
    result('phone in use: the siren rings after', siren.ms, 1000);
    await sleep(700);
    await picture('siren-in-use');
    result('… without taking the screen away', !(await front()).includes('fambrella'));
    await tap('Buradayım');
    result('… "Buradayım" above the other app: at the server', await answered(siren.envelope.data.answerToken));
    result('… and it is still', await until(isStill, 4000));
    await home();
  },

  /** Somebody else needs help. */
  async sos() {
    await lay();
    const sos = await alert('sos.start');
    result('SOS of somebody else: rings after', sos.ms, 1000);
    result('… the card fills the lit screen', await cardIsThere());
    result('… a watch without our app shows it too', (await staysOnPhone(sos.envelope.notify.tag)) === false);
    await sleep(600);
    await picture('sos-locked');
    await alert('siren.start', {}, 'delivered');
    await sleep(1200);
    await picture('two-at-once');
    result('a siren meanwhile waits behind it', await reads('Mehmet sana sesleniyor'));
    await tap('Geliyorum');
    result('"Geliyorum": at the server', await answered(sos.envelope.data.comingToken));
    await sleep(1500);
    await picture('sos-coming');
    result('… and now the siren is heard', await plays());
    await takeBack();
    result('taken back by the server: it is still', await until(isStill, 5000));
    result('… and no card is left', await until(async () => !(await front()).includes('AlertActivity'), 5000));
    const silent = await alert('sos.start', { kind: 'silent', quiet: true }, 'shown');
    await sleep(1500);
    result('a silent SOS of somebody else: shown after', silent.ms, 2000);
    result('… without any sound', await isStill());
    result('… and stays off a watch without our app, where it would buzz', await staysOnPhone(silent.envelope.notify.tag));
    await shade(true);
    await picture('sos-silent-of-others');
    result('… and says first what not to do', await reads('Arama, mesaj atma', 2000));
    await tap('Arama, mesaj atma');
    result('… its card fills the lit screen', await cardIsThere());
    await sleep(1000);
    await picture('sos-silent-of-others-card');
    await sh('input keyevent BACK');
  },

  /** The other alerts that ring. */
  async others() {
    for (const [name, template, more, answer] of [
      ['question', 'checkin.ask', { level: 2 }, 'İyiyim'],
      ['due', 'timer.due', {}, 'İyiyim'],
      ['timer', 'timer.alert', {}, null],
      ['generic', 'help', {}, null],
    ]) {
      await lay();
      const it = await alert(template, more);
      result(`${template}: rings after`, it.ms, 1000);
      result('… the card fills the lit screen', await cardIsThere());
      await sleep(900);
      await picture(`card-${name}`);
      if (answer) await tap(answer);
      else await takeBack();
      result('… and is still afterwards', await until(isStill, 5000));
      await sleep(800);
      await takeBack();
    }
  },

  /** The app is ended before and while it rings, and the volume must come back all the same. */
  async killed() {
    await setAlarmVolume(3);
    await kill();
    const siren = await alert('siren.start', {}, 'ringing', 60_000);
    result('app ended, then a siren: rings after', siren.ms, 30_000);
    result(`… at full volume (${(await alarmVolume()).now})`, (await alarmVolume()).now === (await alarmVolume()).most);
    await kill();
    const since = Date.now();
    say(`volume right after the app was ended in the middle: ${(await alarmVolume()).now}`);
    const again = await until(async () => (await players()).length > 0, 60_000, 500);
    result('ended while it rings: rings again by itself after', again ? Date.now() - since : null, 30_000);
    result('… and fills the screen again', await cardIsThere());
    await sleep(1500);
    await picture('siren-after-kill');
    await tap('Buradayım');
    await sleep(1500);
    result(`… after the answer the volume is back (${(await alarmVolume()).now})`, (await alarmVolume()).now === 3);
    await takeBack();
    // A siren that is over before the app has come back: nothing rings any more, only the volume is left to be put back.
    await alert('siren.start', { 'data.ringSec': 5 });
    await sh(`am crash ${APP}`);
    const crashed = Date.now();
    say(`volume right after a crash in the middle: ${(await alarmVolume()).now}`);
    const back = await until(async () => (await alarmVolume()).now === 3, 60_000, 500);
    result('crashed in the middle of a short siren: the volume is back after', back ? Date.now() - crashed : null, 40_000);
    await sh('input keyevent BACK');
  },

  /** The server lets a siren that nobody has answered ring again. */
  async again() {
    await lay();
    const siren = await alert('siren.start', { 'data.ringSec': 5 });
    result('nobody answers: it is still when its time is over', await until(isStill, 9000));
    await lay();
    const sirenId = siren.envelope.data.sirenId;
    const second = await alert('siren.start', { sirenId, 'data.round': 2 });
    result('the next round of the same siren rings again after', second.ms, 1000);
    result('… and fills the screen again', await cardIsThere());
    await tap('Buradayım');
    await sleep(1000);
    const third = await alert('siren.start', { sirenId, 'data.round': 3 }, 'ringing', 4000);
    result('… but not after an answer', third.ms === null);
    await sh('input keyevent BACK');
  },

  /** Somebody calls again while their first call still rings, and once more right after the answer: the card is closing then. */
  async twice() {
    await lay();
    await alert('siren.start');
    await cardIsThere();
    const second = await alert('siren.start');
    result('a second call while the first one rings: rings after', second.ms, 1000);
    await sleep(1500);
    result('… and its card fills the lit screen', await cardIsThere());
    await picture('siren-second-call');
    await tap('Buradayım');
    result('… whose answer is at the server', await answered(second.envelope.data.answerToken));
    await sleep(1000);
    const third = await alert('siren.start');
    result('a third one right after the answer: rings after', third.ms, 1000);
    await sleep(2500);
    result('… and its card fills the lit screen', await cardIsThere());
    await tap('Buradayım');
    result('… whose answer is at the server', await answered(third.envelope.data.answerToken));
  },

  /** An SOS from the tile, on a locked phone, with everything working. */
  async tile() {
    await pin(true);
    await touchTile('SOS');
    result('the tile opens the button above the lock screen', !!(await until(async () => (await front()).includes('SosActivity'), 8000)));
    result('… still locked', await isLocked());
    await sleep(600);
    await picture('own-rest');
    // The words are there for three seconds only, on a busy PC too short for a look at the texts. So the phone takes its
    // picture at once, and what stands above the button has to be something else than what can be read there afterwards.
    const button = await find('SOS');
    const at = `${button?.x} ${button?.y}`;
    const looks = (when) => `screencap /sdcard/${when}.raw`;
    await sh(`input swipe ${at} ${at} 700; ${looks('early')}; screencap -p /sdcard/early.png; sleep 4; ${looks('after')}`);
    const title = async (when) => sh(`dd if=/sdcard/${when}.raw bs=4320 skip=130 count=100 2>/dev/null | md5sum`);
    const [early, after] = [await title('early'), await title('after')];
    result('let go too soon: for a moment it says something else, see the picture', early !== after && (await reads('saniye basılı tut', 4000)));
    await adb(['pull', '/sdcard/early.png', join(OUT, 'own-early.png')]);
    say(`picture ${join(OUT, 'own-early.png')}`);
    await sh('rm /sdcard/early.raw /sdcard/after.raw /sdcard/early.png');
    const since = await phoneTime();
    await hold('SOS', 2300);
    result('held for two seconds: the server has it', !!(await sosCall()));
    const [[asked], [told]] = [await noted(since, /asked for/), await noted(since, /the server has it/)];
    result('… after', asked && told ? told[0] - asked[0] : null, 1000);
    result('… the page says that it runs', await reads('SOS açık', 6000));
    await picture('own-running');
    await mock('send', { template: 'sos.reach' });
    result('… and who has seen it', await reads('Zeynep gördü', 6000));
    await sleep(500);
    await picture('own-seen');
    await tap('Acil çağrı');
    await sleep(2500);
    result('the emergency number in the dialler, above the lock screen', await front());
    await picture('emergency-dialler');
    await sh('input keyevent BACK');
    await sleep(1000);
    await hold('Güvendeyim', 2400);
    await sleep(1500);
    await picture('own-lock');
    await sh(`input text ${PIN}; input keyevent ENTER`);
    result('"Güvendeyim" with the PIN: the server hears it', (await heard('/end'))?.body.reason);
    result('… and the page says so', await reads('Ailen güvende olduğunu biliyor', 6000));
    await picture('own-over');
    await sh('input keyevent BACK');
    await touchTile('SOS');
    result('opened once more: the button is there again', await reads('basılı tut', 6000));
  },

  /** What the picture of the app in the launcher offers when it is held, and "İyiyim" as a tile on the locked phone. */
  async shortcuts() {
    await pin(true);
    await unlock();
    await home();
    await sleep(1000);
    // Upwards: the list of all apps.
    await sh('input swipe 540 1900 540 500 200');
    await sleep(1500);
    await hold('Fb harness', 900);
    for (const name of ['Sessiz SOS', 'İyiyim', 'SOS']) result(`held, the app offers "${name}"`, await reads(name, 4000));
    await picture('shortcuts');
    await tap('İyiyim');
    result('"İyiyim" from there: the server has it', !!(await heard('/device/ok')));
    await picture('shortcut-ok');
    await home();
    const before = (await calls('/device/ok')).length;
    await touchTile('İyiyim');
    result('"İyiyim" as a tile on the locked phone: the server has it', !!(await until(async () => (await calls('/device/ok')).length > before, 10_000)));
    result('… still locked', await isLocked());
    await picture('tile-ok');
    await shade(false);
  },

  /** A silent SOS of somebody else: whatever Android has listed of it at any moment, none of it may go to a watch. */
  async wrist() {
    for (const [where, get] of [['on the dark phone', lay], ['on the home screen', async () => { await unlock(); await home(); }], ['in the app', () => open('harness')]]) {
      await get();
      await sleep(1500);
      const known = new Set((await allForms(async () => {}, 2))[1].map((f) => f.tag));
      const [silent, forms] = await allForms(async () => {
        await sleep(1500);
        return alert('sos.start', { kind: 'silent', quiet: true }, 'shown');
      }, 12);
      const ours = forms.filter((f) => !known.has(f.tag));
      for (const f of ours) say(`  ${f.tag} ${f.flags} (${f.seen} times)`);
      result(`a silent SOS ${where}: it is listed`, ours.some((f) => f.tag === silent.envelope.notify.tag));
      result('… and nothing of it ever goes to a watch without our app', ours.length > 0 && ours.every((f) => f.flags.includes('LOCAL_ONLY')));
      await takeBack();
    }
  },

  /** What a family meets at worst: the phone was restarted, nobody has opened the app since, and somebody calls for help. */
  async cold() {
    await pin(true);
    await setRinger('SILENT');
    for (const unlocked of [false, true]) {
      const started = await restart();
      if (unlocked) await unlock();
      const link = await connected(started);
      result(`restarted, ${unlocked ? 'unlocked, ' : 'never unlocked, '}the app not opened: connected again after`, link, 60_000);
      const sos = await alert('sos.start');
      result('… an SOS at that very moment rings after', sos.ms, 1000);
      result('… the card fills the lit screen', await cardIsThere(20_000));
      await sleep(1000);
      await picture(`cold-${unlocked ? 'unlocked' : 'locked'}`);
      // Right after a restart nothing on a full PC can say where the button is, but it always stands here.
      await sh('input tap 540 1811');
      result('"Geliyorum": at the server', await answered(sos.envelope.data.comingToken));
      await takeBack();
      await lay();
      result('… the next one rings after', (await alert('sos.start')).ms, 1000);
      await takeBack();
    }
    await setRinger('NORMAL');
  },

  /** Without a licence Fambrella is off on this phone. An SOS works all the same, unless the server is set otherwise. */
  async off() {
    await pin(true);
    await mock('config', { off: true, alarms: true });
    await sleep(3000);
    await touchTile('SOS');
    result('off: the tile still shows the button for an SOS', await reads('saniye basılı tut', 8000));
    const before = (await calls('/device/ok')).length;
    await touchTile('İyiyim');
    // Words above the screen, which are gone after a few seconds and which nobody but Android can list.
    const words = await until(async () => /TextToastRecord.*Fambrella bu telefonda kapalı/.test(await sh('dumpsys notification')), 6000);
    await picture('off-tile');
    result('… "İyiyim" says that it is off', words);
    result('… and tells nobody that all is well', (await calls('/device/ok')).length === before);
    await shade(false);
    await mock('config', { alarms: false });
    await sleep(4000);
    await touchTile('SOS');
    result('off for an SOS too: the emergency number in the dialler', !!(await until(async () => /EmergencyDialer/.test(await front()), 12_000)));
    result('… it is already typed in', await reads('911', 8000));
    await sh('input keyevent BACK');
    result('… behind it the page says why', await reads('Fambrella bu telefonda kapalı', 5000));
    await picture('off-page');
    await sh('input keyevent BACK');
    // Paid on another phone; this one has not heard of it.
    await mock('config', { off: false, alarms: true, quiet: true });
    await touchTile('SOS');
    result('paid on another phone: the button is there again at the first touch', await reads('saniye basılı tut', 8000));
    await sh('input keyevent BACK');
  },

  /** A silent SOS from the tile: nothing on this phone may show it. */
  async quiet() {
    await pin(true);
    await setRinger('NORMAL');
    const before = (await notifications()).map((n) => `${n.tag} ${n.title} ${n.text}`).sort().join('\n');
    await touchTile('Sessiz SOS');
    result('silent SOS: the server has it', !!(await sosCall((c) => c.body?.kind === 'silent')));
    await sleep(2500);
    await picture('silent-after');
    const after = (await notifications()).map((n) => `${n.tag} ${n.title} ${n.text}`).sort().join('\n');
    result('… no notification has come or changed', before === after);
    result('… no screen of ours', !(await front()).includes('fambrella'));
    say(`ringer: ${await ringerMode()}`);
    const siren = await alert('siren.start', {}, 'ringing', 4000);
    result('… a siren meanwhile does not ring', siren.ms === null && (await isStill()));
    await tell('sos-end');
    result('… afterwards the ringer is as before', await until(async () => (await ringerMode()) === 'NORMAL', 5000));
    const kept = await until(async () => (await notifications()).some((n) => n.title === 'Mehmet sana seslendi'), 6000);
    result('… and what was held back lies there, without a sound', kept && (await isStill()));
    result('… and stays off a watch without our app as well', await staysOnPhone(siren.envelope.notify.tag));
    await shade(true);
    await picture('silent-over');
    await shade(false);
  },

  /** Without internet the family gets text messages, with the place when the phone can find it. */
  async offline() {
    await mock('reset', {});
    await sh('cmd location set-location-enabled true');
    await pin(true);
    await internet(false);
    await sleep(4000);
    const before = (await texts()).length;
    const began = await askForHelp();
    // Galata Tower. The virtual phone says where it is only when it is told so.
    for (let i = 0; i < 3; i++) await adb(['emu', 'geo', 'fix', '28.9741', '41.0256']);
    await sleep(1500);
    await picture('own-sending');
    const sent = await until(async () => {
      const all = await textsSince(before);
      return all.length > 1 && all;
    }, 40_000, 500);
    result('no internet: the first text message is with the network after', sent && (await noted(began, /given to the network/))[0]?.[0] - began, 9500);
    result('… Android has sent it after', sent && Math.min(...sent.map((t) => t.at)) - began, 9500);
    read(sent ?? []);
    result('… with the place', !!sent?.every((t) => t.body.includes('41.02')));
    result('… the page says so', await reads('SMS gitti', 8000));
    await picture('own-texted');
    await internet(true);
    result('internet back: the server has it', !!(await sosCall(undefined, 60_000)));
    await sleep(3000);
    say(`… and knows who got a message: ${JSON.stringify((await calls('/device/sos')).at(-1)?.body.smsSentTo)}`);
    await picture('own-online-again');
    await tell('sos-end');
    await sleep(6000);
    const over = (await textsSince(before)).filter((t) => t.body.includes('SOS bitti'));
    result('it is over: whoever got a message hears that, too', over.length === sent?.length);
    read(over);
  },

  /** Airplane mode: nothing can go out, and as soon as it is off everything does. */
  async airplane() {
    await mock('reset', {});
    await pin(true);
    await airplane(true);
    await sleep(3000);
    const before = (await texts()).length;
    await askForHelp();
    result('airplane mode: the page says what helps', await reads('Uçak modu açık', 8000));
    await picture('own-airplane');
    const since = Date.now();
    await airplane(false);
    const call = await sosCall(undefined, 60_000);
    result('airplane mode off: the server has it after', call ? Date.parse(call.at) - since : null, 30_000);
    read(await textsSince(before));
    await tell('sos-end');
  },

  /** The phone restarts in the middle of an SOS and of a siren, and nobody unlocks it. */
  async reboot() {
    await mock('reset', {});
    await pin(true);
    await setAlarmVolume(3);
    await alert('siren.start');
    await internet(false);
    await sleep(3000);
    const before = (await texts()).length;
    await tell('sos');
    await sleep(3000);
    const started = await restart();
    result('restarted in the middle of an SOS, still locked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
    result('… the volume that the siren had changed is back', await until(async () => (await alarmVolume()).now === 3, 60_000, 1000));
    await internet(true);
    const call = await sosCall(undefined, 120_000);
    result('… the server has it after', call ? Date.parse(call.at) - started : null, 90_000);
    read(await textsSince(before));
    await sh('input keyevent WAKEUP');
    await sleep(1500);
    await picture('own-after-restart');
    const siren = await alert('siren.start');
    result('… a siren before the first unlock rings after', siren.ms, 3000);
    await sleep(800);
    await picture('siren-before-unlock');
    await tap('Buradayım');
    await tell('sos-end');
    await unlock();
    await pin(false);
  },

  /** What a stranger finds on the locked phone, without internet. The country is the one of the SIM. */
  async health() {
    await pin(true);
    // What Android itself keeps from the lock screen, on this version and as it comes out of the box.
    say(`lock screen: ${(await sh('settings list secure | grep -i lock_screen; settings list global | grep -i lock_screen')).replaceAll('\n', ', ')}`);
    await airplane(true);
    await lay();
    await sh('input keyevent WAKEUP');
    await sleep(2500);
    const card = (await notifications()).find((n) => n.tag === 'health');
    say(`the notification: ${JSON.stringify(card)}`);
    result('the health card is a notification', !!card);
    result('… that can be read on the lock screen', await reads(card?.title ?? '?', 4000));
    await picture('health-notification');
    await tap(card?.title);
    result('it opens above the lock screen, without internet', await reads('A Rh+', 6000));
    result('… still locked', await isLocked());
    await sleep(700);
    await picture('health-card');
    await tap('Mehmet');
    await sleep(700);
    await picture('health-asks');
    result('a touch on somebody does not call at once', !/IN_CALL|OFFHOOK/.test(await sh('dumpsys telecom | head -40')) && (await front()).includes('HealthActivity'));
    await sh('input keyevent BACK');
    await sleep(800);
    result('back: the lock screen is there', !(await front()).includes('fambrella') && (await isLocked()));
    await airplane(false);
    await connected(began - 600_000);
    await mock('config', { healthCard: null });
    result('switched off in the app: it is gone', await until(async () => !(await notifications()).some((n) => n.tag === 'health'), 8000));
  },

  /** Android 16 writes out one new thing on the lock screen. The health card gets that place once after every unlocking. */
  async lockscreen() {
    await setRinger('NORMAL');
    await pin(true);
    const wake = async () => { await sh('input keyevent WAKEUP'); await sleep(2500); };
    const look = async (when) => {
      await picture(`lockscreen-${when}`);
      return reads('Health card', 5000);
    };
    await unlock();
    await home();
    await sh('input keyevent SLEEP');
    await sleep(5000);
    result('unlocked and dark again: the screen stays dark', !(await isAwake()));
    result('… nothing makes a sound', await isStill());
    await wake();
    result('… and the health card can be read on the locked phone', await look('card'));
    await sleep(6000);
    await sh('input keyevent SLEEP');
    await sleep(2500);
    await mock('send', { template: 'chat' });
    await sleep(3000);
    await sh('input keyevent SLEEP');
    await sleep(2500);
    await wake();
    result('a message has come to the locked phone: the card does not push it aside', !(await look('message')));
    await unlock();
    await home();
    await sh('input keyevent SLEEP');
    await sleep(2500);
    await alert('siren.start');
    await takeBack();
    await unlock();
    await home();
    await sh('input keyevent SLEEP');
    await sleep(3000);
    await wake();
    result('a siren that nobody has answered lies there: the card stays below it', !(await look('siren')));
    await sh('input swipe 540 900 540 1700 200');
    await sleep(1500);
    result('… and can be read after one swipe', await look('pulled'));
  },

  /** A siren while somebody is on the phone: a siren next to the ear can do harm. */
  async call() {
    await setAlarmVolume(3);
    await adb(['emu', 'gsm', 'call', '5550000007']);
    await sleep(4000);
    await sh('input keyevent CALL');
    const talking = await until(async () => /mode \(internal\) = MODE_IN_CALL|mMode=MODE_IN_CALL|\bMODE_IN_CALL\b/.test((await sh('dumpsys audio')).slice(0, 200_000)), 6000, 500);
    result('a call is on', talking);
    const siren = await alert('siren.start');
    result('during a call the siren is noticed after', siren.ms, 1500);
    await sleep(500);
    const now = await players();
    say(`players: ${now.map((p) => p.usage).join(', ')}`);
    result('… as a tone of the call, not as an alarm', now.length > 0 && now.every((p) => p.usage !== 'USAGE_ALARM'));
    result(`… the volume of alarms stays (${(await alarmVolume()).now})`, (await alarmVolume()).now === 3);
    await picture('siren-in-call');
    await adb(['emu', 'gsm', 'cancel', '5550000007']);
    result('the call is over: now it rings as an alarm', await plays(15_000));
    result(`… as loud as the phone can (${(await alarmVolume()).now})`, (await alarmVolume()).now === (await alarmVolume()).most);
    await tap('Buradayım');
    await sleep(1500);
    result('… and the volume is back', (await alarmVolume()).now === 3);
  },

  /** The part of Android that shows notifications ends in the very moment in which a siren comes, and starts anew. */
  async dark() {
    await lay();
    await sh('am crash com.android.systemui');
    const siren = await alert('siren.start');
    result("Android's own interface has just died: the siren rings after", siren.ms, 1500);
    result('… and the card comes all the same', await cardIsThere(40_000));
    result('… and can be read', await reads('Buradayım', 10_000));
    await picture('siren-after-crash-of-android');
    await tap('Buradayım');
    result('… its answer reaches the server', await answered(siren.envelope.data.answerToken));
    result('… it is still', await until(isStill, 5000));
  },

  /** Android 17 makes apps in the background mute unless a foreground service of theirs runs. This phone can do that already. */
  async strict() {
    await setAlarmVolume(3);
    say(`strict about sound from the background: ${(await sh('cmd audio set-enable-hardening enable')) || 'on'}`);
    await lay();
    const siren = await alert('siren.start');
    result('strict like Android 17: the siren rings after', siren.ms, 1000);
    result('… as an alarm that is not muted', (await players()).some((p) => p.usage === 'USAGE_ALARM' && !/muted|MUTED/.test(p.line.replace(/mutedState:none|muted:false/g, ''))));
    for (const p of await players()) say(p.line);
    await tap('Buradayım');
    await sh('cmd audio set-enable-hardening disable');
  },

  /** After a suspected crash. */
  async crash() {
    await lay();
    await sh(`am broadcast -n ${APP}/${ALERT}.CrashReceiver`);
    result('suspected crash: the countdown is there', await reads('Kaza mı oldu?', 5000));
    await sleep(1500);
    await picture('crash');
    result('… and is heard', await plays());
    await tap('İyiyim');
    result('"İyiyim": still', await until(isStill, 4000));
    await sleep(500);
    await mock('config', { 'crash.countdownSec': 6 });
    await sleep(2000);
    await lay();
    await sh(`am broadcast -n ${APP}/${ALERT}.CrashReceiver`);
    result('no answer: an SOS begins by itself', !!(await sosCall((c) => c.body?.kind === 'crash', 20_000)));
    result('… and its page is there', await reads('SOS açık', 6000));
    await picture('crash-sos');
    await tell('sos-end');
    await sleep(1000);
    await sh('input keyevent BACK');
  },

  /** Somebody who cannot see the screen: TalkBack reads the card out, and the alarm lets it speak. */
  async talkback() {
    if (!(await sh('pm list packages')).includes(TALKBACK)) return say('there is no TalkBack on this phone');
    // Otherwise it asks whether it may send notifications, and its question lies on top of everything.
    await sh(`pm grant ${TALKBACK} android.permission.POST_NOTIFICATIONS`);
    await unlock();
    await sh(`settings put secure enabled_accessibility_services ${TALKBACK}/${TALKBACK}.TalkBackService; settings put secure accessibility_enabled 1`);
    const speaks = async () =>
      (await sh('dumpsys audio')).split('\n').some((l) => ['AudioPlaybackConfiguration', 'USAGE_ASSISTANCE_ACCESSIBILITY', 'state:started'].every((word) => l.includes(word)));
    // When it starts for the first time it wants to explain itself, and its voice takes a while on a busy PC. It is ready
    // when it says what lies under a finger: here one of the icons of the home screen.
    await sleep(8000);
    await home();
    let ready = false;
    for (let i = 0; i < 5 && !ready; i++) {
      await finger(i % 2 ? 158 : 922, 2002);
      ready = !!(await until(speaks, 5000, 200));
    }
    result('TalkBack runs and speaks', ready && /touchExplorationEnabled=true/.test(await sh('dumpsys accessibility')));
    await picture('talkback-home');
    await lay();
    const sos = await alert('sos.start');
    result('with TalkBack: an SOS rings after', sos.ms, 1000);
    result('… the card fills the lit screen', await cardIsThere());
    result('… and is read out', await until(speaks, 10_000, 200));
    await picture('talkback-sos');
    // Whoever cannot see it feels for the button. Nothing here may look at the screen as uiautomator does: that ends TalkBack.
    const [x, y] = [540, 1811];
    await until(async () => !(await speaks()), 15_000, 200);
    // What it reads out has a green frame, here on the left edge of the button. On a full PC a touch may come to nothing,
    // because Android has not noticed the second touch screen yet.
    const framed = async () => {
      const row = await sh(`screencap /sdcard/row.raw; dd if=/sdcard/row.raw bs=4 skip=${4 + 1080 * y + 40} count=40 2>/dev/null | xxd -p -c 4; rm /sdcard/row.raw`);
      return row.split(/\s+/).some((pixel) => {
        const [red, green, blue] = [0, 2, 4].map((i) => parseInt(pixel.slice(i, i + 2), 16));
        return green > red + 40 && green > blue + 40;
      });
    };
    const tries = async (touch, check, most) => {
      for (let i = 1; i <= most; i++) {
        await touch();
        if (await check()) return i;
      }
      return null;
    };
    const touched = await tries(() => finger(x, y), () => until(framed, 2000), 4);
    result('… a finger on "Geliyorum" lights the frame around it, at try', touched);
    await picture('talkback-touched');
    result('… and does not press it', (await calls('/device/actions')).length === 0);
    result('… and a double tap answers, at try', await tries(() => finger(x, y, 2), () => answered(sos.envelope.data.comingToken), 3));
    await picture('talkback-answered');
    await takeBack();
    result('… taken back by the server: it is still', await until(isStill, 5000));
    await inARow('with TalkBack an SOS', 'sos.start', 5);
    await sh('settings put secure accessibility_enabled 0; settings delete secure enabled_accessibility_services');
  },

  /** The first one of a process, and the next one. After "setup" of an app that was just installed it is the first ever. */
  async 'first-sos'() {
    await lay();
    result('the first SOS of this process rings after', (await alert('sos.start')).ms, 1000);
    await takeBack();
    await lay();
    result('… and the next one after', (await alert('sos.start')).ms, 1000);
    await takeBack();
  },

  /** How long it takes, more than once. */
  async often() {
    await setRinger('NORMAL');
    await inARow('an SOS', 'sos.start', 5);
  },

  /** Puts everything back that a step may have changed, and removes the harness. */
  async tidy() {
    await sh('input keyevent WAKEUP; wm dismiss-keyguard');
    await airplane(false);
    await internet(true);
    await sh(`locksettings clear --old ${PIN}`);
    await sh('cmd notification set_dnd off; cmd audio set-enable-hardening disable');
    await sh('settings put secure accessibility_enabled 0; settings delete secure enabled_accessibility_services');
    await setRinger('NORMAL');
    await setAlarmVolume(6);
    await sh(`dumpsys deviceidle whitelist -${APP}`);
    if (apk !== '-') say(`uninstalled: ${await adb(['uninstall', APP])}`);
    await sh('cmd statusbar collapse');
    await home();
  },
};

// ------------------------------------------------------------------------------------------------ start

if (apk === 'steps' || wanted.length === 0) {
  console.log(Object.keys(steps).join(' '));
} else {
  await startServer();
  try {
    for (const name of wanted) {
      if (!steps[name]) throw new Error(`no step "${name}", there are: ${Object.keys(steps).join(' ')}`);
      say(`--- ${name}`);
      began = Date.now();
      // The clock of the virtual phone runs behind the one of this computer.
      const beganThere = await phoneTime();
      try {
        await steps[name]();
      } catch (e) {
        result(`${name} went wrong`, null);
        say(e.stack);
      }
      if (name !== 'tidy') await takeBack();
      for (const [at, words] of await noted(beganThere)) say(`  ${new Date(at).toISOString().slice(11, 23)} the phone: ${words}`);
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
