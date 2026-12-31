#!/usr/bin/env node
// Proves on an emulator or a real phone that an alarm is heard and an SOS arrives: on a silent and locked phone, in Do
// Not Disturb, after the app was ended, without internet and in the middle of a restart. Like the proof of the core
// (packages/harness/prove.mjs) it steers the harness over adb and plays the server.
//
//   node packages/fb_alert/tool/prove.mjs <harness.apk, or - when it is installed> <step> [step …]
//   node packages/fb_alert/tool/prove.mjs steps                                    what there is
//
// ADB_SERIAL chooses the phone (`source tool/phone.sh` names our virtual one), PROOF_DIR where the pictures go. "tidy" at
// the end puts the phone back in order.

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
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
async function noted(since, pattern = /./, tag = 'FbAlert') {
  const all = (await adb(['logcat', '-d', '-v', 'epoch', '-s', `${tag}:V`])).split('\n');
  return all.map((l) => l.match(new RegExp(`^\\s*(\\d+\\.\\d+) .*? ${tag}\\s*: (.*)$`))).filter(Boolean)
    .map(([, at, words]) => [Math.round(Number(at) * 1000), words]).filter(([at, words]) => at >= since && pattern.test(words));
}

/** Everything readable on the screen, with the middle of each thing. Not by way of /sdcard: that is closed before the first unlocking. [all]: also in windows above the one in use. */
async function screen(all = false) {
  for (let i = 0; i < 4; i++) {
    const xml = await sh(`uiautomator dump --compressed ${all ? '--windows ' : ''}/data/local/tmp/ui.xml >/dev/null && cat /data/local/tmp/ui.xml`);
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

/** All that can be read on the screen. */
const words = async () => (await screen()).map((n) => n.text).filter(Boolean).join(' | ');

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

/**
 * Lights up the dark, locked phone and touches the notification of the health card, as a stranger would. Android puts the
 * lock screen out after ten seconds, and looking for the place takes this computer longer than that, so [hit] is known.
 */
async function touchHealthCard(hit) {
  await sh('input keyevent SLEEP');
  await sleep(2000);
  await sh(`input keyevent WAKEUP; sleep 1.5; input tap ${hit.x} ${hit.y}`);
  await sleep(1500);
}

/** Reads the health card on the locked phone, and goes back to the lock. Returns where its notification lies. */
async function openHealthCard(name) {
  await lay();
  await sh('input keyevent WAKEUP');
  await sleep(2500);
  await picture(`${name}-notification`);
  const card = (await notifications()).find((n) => n.tag === 'health');
  const hit = card && (await find(card.title, 15_000));
  result('the health card can be read on the lock screen', !!hit);
  if (!hit) {
    say(`there is: ${await words()}`);
    return null;
  }
  await touchHealthCard(hit);
  await picture(`${name}-card`);
  result('… a touch opens it', await reads('A Rh+', 15_000));
  const all = await words();
  for (const fact of ['Penisilin', 'Astım', 'Ventolin', 'Mehmet']) result(`… it says ${fact}`, all.includes(fact));
  result('… still locked', (await front()).includes('HealthActivity') && (await isLocked()));
  await sh('input keyevent BACK');
  // By what can be read. Android's list of pages goes on naming the last one of ours behind the lock.
  let seen = '';
  const left = await until(async () => (seen = await words()) && !/Penisilin|Harness/.test(seen), 8000, 500);
  await picture(`${name}-back`);
  result('… back: the lock screen, not the app', !!left && (await isLocked()));
  if (!left) say(`there is: ${seen.slice(0, 200)}, in front ${await front()}`);
  return hit;
}

/** Whom the phone calls at the moment, as the network sees it. */
const phoned = async () => (await adb(['emu', 'gsm', 'list'])).split('\n').find((l) => l.includes('5550000001'))?.trim();

/** Touches the contact on the card twice, as it asks for, and returns the call. [hit]: where the notification lies. */
async function callFromCard(name, hit) {
  if (!hit) return null;
  await touchHealthCard(hit);
  const who = await find('Mehmet', 15_000);
  if (!who) return null;
  await sh(`input tap ${who.x} ${who.y}`);
  await sleep(500);
  await picture(`${name}-asks`);
  result('a touch on somebody only asks', (await front()).includes('HealthActivity') && !(await phoned()));
  // The question goes away after four seconds, and the picture may have taken them.
  await sleep(4000);
  const since = await phoneTime();
  await sh(`input tap ${who.x} ${who.y}; sleep 0.7; input tap ${who.x} ${who.y}`);
  await sleep(1000);
  await picture(name);
  const call = await until(phoned, 8000, 500);
  if (!call) {
    say(`no call at the other end; the phone shows: ${(await words()).slice(0, 200)}`);
    const log = (await adb(['logcat', '-d', '-v', 'epoch', '-b', 'main,system,events,radio'])).split('\n');
    const told = log.filter((l) => Number(l.match(/\d+\.\d+/)?.[0]) * 1000 >= since && /telecom|telephony|dial|incall/i.test(l) && /disconnect|cause|fail|new_outgoing|placeCall|ACTION_CALL|state/i.test(l));
    for (const line of told.slice(0, 25)) say(`  ${line.trim().replace(/[+]?90 ?555[ \d]*/g, '(number)').slice(0, 220)}`);
  }
  return call;
}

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

/** How loud Android mixes what the app plays: 0 is full, in decibels. Null while it is still. */
async function loudness() {
  const app = await pid();
  let column = -1;
  for (const line of (await sh('dumpsys media.audio_flinger')).split('\n')) {
    if (line.includes('Client(pid/uid)')) column = line.indexOf('L dB');
    if (column > 0 && line.includes(` ${app}/`) && line.includes(' yes ')) return Number(line.slice(column - 1, column + 4));
  }
  return null;
}

/** The names of all screens that were in front during the next [seconds]. */
async function inFront(seconds) {
  const seen = new Set();
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(150)) seen.add((await front()).split(/[./]/).pop());
  return [...seen].join(', ');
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

/**
 * Lights the locked phone up, opens the quick settings and touches one of our tiles there, with a finger and not by
 * command. Not [laid]: from whatever is on the screen.
 */
async function touchTile(label, laid = true) {
  await sh(`cmd statusbar add-tile ${APP}/${ALERT}.quick.${TILES[label]}`);
  if (laid) {
    await lay();
    await sh('input keyevent WAKEUP');
    await sleep(1000);
  }
  await sh('cmd statusbar expand-settings');
  await sleep(1500);
  await picture(`tile-${TILES[label]}`);
  return tap(label);
}

/** Puts one of our widgets on the home screen, the way a person does it. */
async function placeWidget(name) {
  if (await find(name, 1000)) return;
  for (const y of [1250, 1450, 1130]) {
    await sh(`input swipe 540 ${y} 540 ${y} 900`);
    if (await tap('Widgets')) break;
    await sh('input keyevent BACK');
  }
  await find('Search', 12_000);
  await tap('Search');
  await sleep(1200);
  let row;
  // On a busy computer a key counts twice now and then.
  for (let i = 0; i < 4 && !row; i++) {
    if (i) await tap('Clear');
    await sh('input text fb');
    row = await find('Fb harness', 6000);
  }
  await sh('input keyevent 111');
  await sleep(500);
  if (row) await sh(`input tap ${row.x} ${row.y}`);
  const label = await find(name, 9000);
  if (label) await sh(`input tap ${label.x} ${label.y - 260}`);
  await sleep(1500);
  await tap('Add');
  await sleep(2500);
  await home();
  await picture('widget-placed');
}

/** Touches the widget on the home screen, below whatever has come down from above. */
async function tapWidget(name) {
  const hit = (await screen(true)).filter((n) => n.text.includes(name)).at(-1);
  if (hit) await sh(`input tap ${hit.x} ${hit.y}`);
  return !!hit;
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
  if (process.env.ADB_SERIAL?.startsWith('emulator-')) {
    // The graphics of a virtual phone do not always survive a restart from within. So it is switched off and on again.
    await sh('reboot -p');
    await until(async () => (await adb(['get-state'])) !== 'device', 60_000, 1000);
    const [code, said] = await new Promise((done) => {
      execFile('bash', [join(HERE, '..', '..', '..', 'tool', 'phone.sh').replaceAll('\\', '/'), 'start'], { timeout: 420_000 }, (error, out) => done([error?.code ?? 0, out.trim()]));
    });
    say(said.replaceAll('\n', '; '));
    if (code) throw new Error('the phone does not start again');
    return Date.now();
  }
  await adb(['reboot']);
  await sleep(5000);
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 1000);
  return Date.now();
}

/** An SOS on a phone that has only just started again. Nobody has opened the app since. */
async function afterRestart(unlocked) {
  await pin(true);
  await setRinger('SILENT');
  const started = await restart();
  if (unlocked) await unlock();
  const link = await connected(started);
  result(`restarted, ${unlocked ? 'unlocked, ' : 'never unlocked, '}the app not opened: connected again after`, link, 60_000);
  const since = await phoneTime();
  const sent = Date.now();
  const sos = await alert('sos.start');
  result('… an SOS at that very moment rings after', sos.ms, 1000);
  result('… and its card is there after', (await cardIsThere(40_000)) ? Date.now() - sent : null, 30_000);
  await tellInterface(since);
  await sleep(1000);
  await picture(`cold-${unlocked ? 'unlocked' : 'locked'}`);
  // Right after a restart nothing on a full PC can say where the button is, but it always stands here.
  await sh('input tap 540 1811');
  result('"Geliyorum": at the server', await answered(sos.envelope.data.comingToken));
  await takeBack();
  await lay();
  result('… the next one rings after', (await alert('sos.start')).ms, 1000);
  await takeBack();
  await setRinger('NORMAL');
}

/** Whether the part of Android that shows notifications has died and come back, and when our card was opened. */
async function tellInterface(since) {
  for (const line of (await adb(['logcat', '-b', 'events', '-d', '-v', 'epoch'])).split('\n')) {
    const at = Math.round(Number(line.match(/^\s*(\d+\.\d+)/)?.[1]) * 1000);
    if (!(at >= since)) continue;
    const what =
      (/am_(anr|proc_died|proc_start).*com\.android\.systemui[,\]]/.test(line) && line.match(/am_\w+/)[0]) ||
      (/wm_create_activity.*AlertActivity/.test(line) && 'our card opens') ||
      (/notification_enqueue.*fambrella/.test(line) && /,sos:/.test(line) && 'the alert is posted');
    if (what) say(`  ${new Date(at).toISOString().slice(11, 23)} ${what}`);
  }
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
    'notify.body': 'Zeynep sessiz SOS gönderdi. Bunu yalnızca bu bildirimi alanlar biliyor, acil yardım ekipleri dışında kimseye söyleme.',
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
    result('… and the page says so', await reads('Ailene güvende olduğunu haber verdik', 6000));
    await picture('own-over');
    await sh('input keyevent BACK');
    await touchTile('SOS');
    result('opened once more: the button is there again', await reads('basılı tut', 6000));
  },

  /** What the picture of the app in the launcher offers when it is held, and "İyiyim" as a tile on the locked phone. */
  async ownway() {
    // Somebody else calls, and in that moment the person needs help themselves.
    const page = async () => !!(await until(async () => (await front()).includes('SosActivity'), 8000));
    await setRinger('NORMAL');
    await pin(false);
    await unlock();
    await home();
    await placeWidget('SOS');
    for (const [who, template, other] of [['a siren', 'siren.start', 'sos.start'], ['an SOS', 'sos.start', 'siren.start']]) {
      await home();
      await alert(template);
      await sleep(1500);
      const loud = await loudness();
      await picture(`ownway-${template}-1-before`);
      result(`${who} rings, a tap on the widget: the page to hold is there`, (await tapWidget('SOS')) && (await page()));
      await sleep(1000);
      const quiet = await loudness();
      result('… it is quieter, and still there', loud !== null && quiet !== null && quiet <= loud - 12);
      say(`  before ${loud} dB, on the page ${quiet} dB`);
      result('… and the page stays, for twelve seconds', (await inFront(12)) === 'SosActivity');
      await picture(`ownway-${template}-2-page`);
      await alert(other);
      result('… also when a second alert arrives meanwhile', (await inFront(8)) === 'SosActivity');
      await picture(`ownway-${template}-3-second`);
      await sh('input keyevent BACK');
      await sleep(2500);
      await picture(`ownway-${template}-4-left`);
      const again = await loudness();
      result('the page is left: it is as loud as before', loud !== null && again === loud);
      result('… and says again who calls', (await reads('sana sesleniyor', 1500)) || (await reads('Zeynep', 1500)));
      await takeBack();
    }
  },

  /** The same from the lock screen, then with the own SOS running. */
  async 'ownway-locked'() {
    const page = async () => !!(await until(async () => (await front()).includes('SosActivity'), 8000));
    await setRinger('NORMAL');
    await pin(true);
    await lay();
    await alert('sos.start');
    result('an SOS on the locked phone: its card', !!(await until(async () => (await front()).includes('AlertActivity'), 8000)));
    await picture('ownway-locked-card');
    // The tile was not always in reach above a card, so the way stands on the card itself.
    result('… the ring in its corner: the page to hold, above the lock', (await tap('Kendi SOS butonun')) && (await page()) && (await isLocked()));
    result('… it stays, and nothing has been sent', (await inFront(6)) === 'SosActivity' && !(await sosCall(undefined, 500)));
    await picture('ownway-locked-page');
    await sh('input keyevent BACK');
    result('… left: the card is back', !!(await until(async () => (await front()).includes('AlertActivity'), 8000)));
    await tap('Kendi SOS butonun');
    await page();
    await hold('SOS', 2300);
    result('… held: the own SOS runs', !!(await sosCall()) && (await reads('SOS açık', 6000)));
    await alert('siren.start');
    result('… and no siren covers it', (await inFront(10)) === 'SosActivity');
    await picture('ownway-running');
    await takeBack();
    await sh('input keyevent SLEEP');
    await sleep(3000);
    await alert('siren.start');
    await sleep(6000);
    await sh('input keyevent WAKEUP');
    result('… nor on the dark phone', (await inFront(4)) === 'SosActivity');
    await picture('ownway-running-dark');
    await takeBack();
    await alert('siren.start');
    await hold('Güvendeyim', 2400);
    await sleep(1500);
    await sh(`input text ${PIN}; input keyevent ENTER`);
    result('"Güvendeyim": the own SOS is over', !!(await heard('/end')));
    await sleep(1500);
    await sh('input keyevent BACK');
    await sleep(2500);
    await picture('ownway-over');
    // The PIN has unlocked the phone, and above a phone in use Android shows a banner instead of the card.
    result('… and the siren that nobody has answered is back', (await front()).includes('AlertActivity') || (await reads('sana sesleniyor', 4000)));
    const loud = await loudness();
    result(`… as loud as at first: ${loud} dB`, loud !== null && loud > -3);
    await takeBack();
  },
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

  /** What a family meets at worst: the phone was restarted, nobody has unlocked it since, and somebody calls for help. */
  cold: () => afterRestart(false),

  'cold-unlocked': () => afterRestart(true),

  /** The part of Android that shows notifications dies just when an SOS comes, and forgets it. */
  async dies() {
    for (const wait of [0, 200, 500]) {
      await lay();
      const since = await phoneTime();
      const sent = Date.now();
      const [sos] = await Promise.all([alert('sos.start'), sleep(wait).then(() => sh('am crash com.android.systemui'))]);
      result(`Android's own interface dies ${wait} ms after an SOS was sent: it rings after`, sos.ms, 1500);
      result('… and the card is there after', (await cardIsThere(40_000)) ? Date.now() - sent : null, 30_000);
      await tellInterface(since);
      await sleep(1500);
      await picture(`dies-${wait}`);
      await takeBack();
      await sleep(8000);
    }
  },

  /**
   * The protection is stopped, and without freedom from the battery limits Android lets nobody start a service in the
   * background. An own SOS from the open app, from the widget and from the lock lives on with the screen dark, also when
   * the process dies meanwhile.
   */
  async stopped() {
    const service = async () => /isForeground=true/.test(await sh(`dumpsys activity services ${APP}`));
    const places = async () => (await calls('/device/locations')).flatMap((c) => c.body?.points ?? []).length;
    const links = async () => (await mock('state')).links.length;
    const inApp = async () => {
      const button = async () => (await screen(true)).find((n) => n.text === 'SOS');
      for (let i = 0; i < 9 && !(await button()); i++) await sh('input swipe 540 1700 540 900 300');
      const hit = await button();
      if (hit) await sh(`input tap ${hit.x} ${hit.y}`);
    };
    const onPage = async () => {
      await until(async () => (await front()).includes('SosActivity'), 8000);
      await hold('SOS', 2300);
    };
    await pin(false);
    await unlock();
    await home();
    await placeWidget('SOS');
    await sh(`dumpsys deviceidle whitelist -${APP}`);
    await pin(true);
    for (const [way, ask] of [
      ['in the open app', inApp],
      ['from the widget', async () => { await home(); await sleep(1000); await tapWidget('SOS'); await onPage(); }],
      ['from the lock', async () => { await lay(); await touchTile('SOS'); await onPage(); }],
    ]) {
      await unlock();
      await open('harness/pause');
      result(`stopped, an SOS ${way}: no service before`, await until(async () => !(await service()), 20_000, 1000));
      const [placesBefore, before] = [await places(), (await calls('/device/sos')).length];
      const since = await phoneTime();
      await ask();
      result('… the server has it', !!(await until(async () => (await calls('/device/sos')).length > before, 10_000)));
      result('… the service runs', !!(await until(service, 5000)));
      await sh('input keyevent SLEEP');
      const opened = await links();
      let [last, silent, without] = [await places(), 0, 0];
      for (const end = Date.now() + 180_000; Date.now() < end;) {
        // A phone in a bag that is carried away.
        await adb(['emu', 'geo', 'fix', String(29 + Math.random() / 100), '41.05']);
        await sleep(15_000);
        const now = await places();
        silent = now === last ? silent + 1 : 0;
        last = now;
        if (!(await service())) without++;
        say(`  dark: ${now - placesBefore} positions, ${await links() - opened} new connections, service ${without ? `missing ${without} times` : 'there'}`);
      }
      result('… dark for three minutes: the service stays', without === 0);
      result('… and the positions go on', silent < 3 && last > placesBefore + 3);
      await kill();
      const died = Date.now();
      const back = await until(service, 90_000, 1000);
      say(`  after the process has died: service back after ${back ? Date.now() - died : null} ms`);
      result('… the process dies: a position arrives again', !!(await until(async () => {
        await adb(['emu', 'geo', 'fix', String(29 + Math.random() / 100), '41.05']);
        return (await places()) > last;
      }, 60_000, 3000)));
      for (const [at, words] of await noted(since, /service/, 'fb_core')) say(`  ${at - since} ms: ${words}`);
      await mock('send', { template: 'sos.end', sosId: (await mock('state')).sos?.id });
      await sleep(3000);
    }
    await sh(`dumpsys deviceidle whitelist +${APP}`);
    await open('harness/resume');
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

  /**
   * Whoever does not let Fambrella write text messages sends the finished one by hand, one person after the other. In a
   * silent SOS nothing of that may be seen.
   */
  async byhand() {
    await mock('reset', {});
    await pin(true);
    // Taking a permission away ends the process, and the service brings it back by itself.
    const since = Date.now();
    await sh(`pm revoke ${APP} android.permission.SEND_SMS`);
    await unlock();
    await open('harness/sync');
    result('without the permission for SMS: connected again', await connected(since), 90_000);
    await home();
    await internet(false);
    await sleep(4000);
    const isWriting = async () => /messaging|mms/i.test(await front());

    await touchTile('Sessiz SOS');
    let seen = false;
    for (const end = Date.now() + 25_000; Date.now() < end && !seen; await sleep(500)) {
      const now = await front();
      seen = now.includes('fambrella') || /messaging|mms/i.test(now);
    }
    result('a silent SOS without internet: no message is offered, nothing comes up', !seen && !(await notifications()).some((n) => /SMS/.test(n.title + n.text)));
    await picture('byhand-silent');
    await tell('sos-end');
    await sleep(3000);

    await airplane(true);
    await askForHelp();
    result('a loud one in airplane mode: the page says what helps', await reads('Uçak modu açık', 15_000));
    // Until the messages would be due.
    await sleep(9000);
    result('… and offers no message that cannot leave', !(await words()).includes('SMS gönder'));
    await picture('byhand-airplane');
    await airplane(false);
    result('airplane mode off, still no internet: the page offers the finished message', await reads('SMS gönder: Mehmet', 25_000));
    await picture('byhand-offer');

    const write = async (label) => {
      await tap(label);
      await sleep(1500);
      if (!(await isWriting()) && (await isLocked())) await sh(`input text ${PIN}; input keyevent ENTER`);
      const isThere = !!(await until(isWriting, 15_000, 500));
      await sleep(1500);
      return isThere;
    };
    // The keyboard, the message and the list of the messages each take one.
    const leave = async () => {
      for (let i = 0; i < 5 && (await isWriting()); i++) {
        await sh('input keyevent BACK');
        await sleep(1200);
      }
    };
    result('… after the lock the SMS app opens', await write('SMS gönder: Mehmet'));
    await picture('byhand-message');
    const all = await words();
    say(`there: ${all.slice(0, 400)}`);
    result('… with the words in it, ready to send', /SOS/.test(all));
    await leave();
    result('not sent, and back: the next person', await reads('SMS gönder: Zeynep', 10_000));
    result('… and nothing says that a message has gone', (await words()).includes('SMS hazır') && !/SMS gitti|gönderildi/.test(await words()));
    await picture('byhand-next');
    result('the next one opens, too', await write('SMS gönder: Zeynep'));
    await sh('input keyevent HOME');
    await sleep(1500);
    await open('harness');
    result('not sent, and back by way of the app: our page comes in front', await until(async () => (await front()).includes('SosActivity'), 10_000));
    result('… and begins anew with the first', await reads('SMS gönder: Mehmet', 5000));
    result('… and says what to do', (await words()).includes('SMS gitmediyse yeniden aç'));
    await picture('byhand-again');
    result('opened once more', await write('SMS gönder: Mehmet'));
    const send = (await screen()).find((n) => /^send/i.test(n.text));
    if (send) await sh(`input tap ${send.x} ${send.y}`);
    result(`… and sent this time, with "${send?.text}"`, !!send);
    await sleep(2500);
    await picture('byhand-sent');
    await leave();
    result('… back: we know nothing of it, and the way stays open', (await reads('SMS hazır', 10_000)) && (await words()).includes('SMS gönder: Zeynep'));

    await hold('Güvendeyim', 2400);
    await sleep(1500);
    await sh(`input text ${PIN}; input keyevent ENTER`);
    result('"Güvendeyim": both can be told as easily', (await reads('Haber ver: Mehmet', 10_000)) && (await words()).includes('Haber ver: Zeynep'));
    result('… and nobody reads that the family knows', !(await words()).includes('Ailene'));
    await picture('byhand-over');
    result('… the finished message opens', await write('Haber ver: Mehmet'));
    result('… and says that she is safe', /guvende|güvende/.test(await words()));
    await picture('byhand-safe');
    await leave();
    result('… back: it can be opened again', await reads('Haber ver: Mehmet', 10_000));
    await sh('input keyevent BACK');
    await internet(true);
    await sleep(8000);
    const claimed = (await calls('/device/sos')).flatMap((c) => c.body?.smsSentTo ?? []);
    result(`the server was never told of a message: ${JSON.stringify(claimed)}`, claimed.length === 0);
    await sh(`pm grant ${APP} android.permission.SEND_SMS`);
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
    await airplane(true);
    // Long enough for the permanent notification to say that there is no connection.
    await sleep(45_000);
    const there = await openHealthCard('health');
    await callFromCard('health-call-airplane', there);
    say(`in airplane mode a call shows: ${(await words()).slice(0, 300)}`);

    // Somebody else finds the phone after that, or the same person needs the card once more.
    // The dialler and its question lie above the card.
    await sh('for i in 1 2 3 4; do input keyevent BACK; sleep 0.7; done');
    await picture('health-once-more');
    result('read and left: it can be read on the lock screen again, at once', await reads('Health card', 6000));

    // The phone has its SIM again, but still no internet.
    await internet(false);
    await airplane(false);
    await sleep(8000);
    const offline = await openHealthCard('health-offline');
    const call = await callFromCard('health-calls', offline);
    result(`two touches on somebody call: ${call}`, !!call);
    result('… and the phone is still locked', await isLocked());
    await adb(['emu', 'gsm', 'cancel', '5550000001']);
    await sleep(3000);
    await picture('health-after-call');
    await internet(true);
    await connected(0);
    await mock('config', { healthCard: null });
    result('switched off in the app: it is gone', await until(async () => !(await notifications()).some((n) => n.tag === 'health'), 60_000, 1000));
  },

  /** The same after a restart, before anybody has unlocked the phone: most of Android is still behind the lock. */
  async healthboot() {
    await mock('reset', {});
    await pin(true);
    // The step before may have switched it off.
    await mock('config', {});
    const isThere = async () => (await notifications()).some((n) => n.tag === 'health');
    result('the health card is there', !!(await until(isThere, 60_000, 1000)));
    await airplane(true);
    const started = await restart();
    result('restarted without internet, never unlocked', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
    result('the health card is there after', (await until(isThere, 120_000, 1000)) ? Date.now() - started : null, 60_000);
    // A phone that has just started has a lot to do.
    await sleep(30_000);
    await openHealthCard('healthboot');
    await airplane(false);
    await sleep(8000);
    const hit = await openHealthCard('healthboot-sim');
    const call = await callFromCard('healthboot-calls', hit);
    result(`before the first unlock two touches call, too: ${call}`, !!call);
    result('… and nobody has unlocked it', /RUNNING_LOCKED/.test(await sh('dumpsys user')));
    await adb(['emu', 'gsm', 'cancel', '5550000001']);
    await sleep(2000);
    await unlock();
    await pin(false);
  },

  /** Which receivers of the app hear that the phone was unlocked, and from whom that comes. What Android says is kept whole. */
  async hears() {
    await pin(true);
    await lay();
    await adb(['logcat', '-c']);
    await unlock();
    result('unlocked with the PIN', !(await isLocked()));
    await sleep(4000);
    const all = await sh('dumpsys activity broadcasts');
    const denied = (await adb(['logcat', '-d'])).split('\n').filter((l) => /denial/i.test(l) && l.includes('USER_PRESENT'));
    const file = join(OUT, `hears-${Date.now()}.txt`);
    writeFileSync(file, `${all}\n\n${denied.join('\n')}\n`);
    say(`kept in ${file}`);
    // Every filter that is registered for it, by what else it listens for.
    const filters = [...all.matchAll(/BroadcastFilter\{(\w+) [\s\S]*?(?=BroadcastFilter\{|\* ReceiverList|\n\s*\n|$)/g)]
      .filter(([text]) => text.includes('Action: "android.intent.action.USER_PRESENT"'));
    const owner = (text) => (text.includes('DEVICE_IDLE_MODE') ? 'fb_core' : 'fb_location');
    const ours = all.split('* ReceiverList').filter((l) => l.split('\n')[0].includes(APP));
    for (const [text, id] of filters) {
      if (!ours.some((l) => l.includes(`BroadcastFilter{${id} `))) continue;
      const lines = all.split('\n').filter((l) => l.includes(`BroadcastFilter{${id} `) && /deliver|skip|#\d+:/i.test(l) && !/^\s*Filter #/.test(l));
      say(`  ${owner(text)}: ${lines.map((l) => l.trim().slice(0, 60)).join(' | ') || 'not in the list of those who got it'}`);
    }
    for (const l of denied.slice(0, 6)) say(`  ${l.trim().slice(0, 260)}`);
  },

  /** A silent SOS of somebody next door. The danger may be here as well, so the phone gives nothing away while it is locked. */
  async nearby() {
    // Not "SOS" alone: the card of the siren has the round button to the own one.
    const TELLS = /Zeynep|[Ss]essiz|mesaj atma|Okul/;
    const isDark = async (seconds) => {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) if (await isAwake()) return false;
      return true;
    };
    const send = (more = {}) => alert('sos.start', { kind: 'silent', quiet: true, neutral: true, ...more }, 'shown');
    const told = async (what) => {
      const all = await words();
      say(`${what}: ${all.slice(0, 300)}`);
      return TELLS.test(all);
    };
    await setRinger('NORMAL');
    await pin(true);
    // First what comes to the other devices of the person herself: as always, only that nobody notices it from afar.
    await lay();
    await send({ neutral: false });
    result('quiet alone: the phone stays dark', await isDark(6));
    result('… without a sound', await isStill());
    await sh('input keyevent WAKEUP');
    await sleep(2500);
    await picture('quiet-locked');
    result('… and on the lock screen it looks as always', await told('quiet alone'));
    await takeBack();

    // Switched off, Android forgets the history.
    const history = await sh('settings get secure notification_history_enabled');
    await sh('settings put secure notification_history_enabled 0');
    await sleep(1000);
    await sh('settings put secure notification_history_enabled 1');
    await lay();
    const { envelope: sos } = await send();
    result('a silent SOS next door: the phone stays dark', await isDark(6));
    result('… without a sound and without a card', (await isStill()) && !(await front()).includes('AlertActivity'));
    const mine = (await notifications()).find((n) => n.tag === sos.notify.tag);
    result(`… it says "${mine?.title}" and "${mine?.text}"`, !!mine && !TELLS.test(mine.title + mine.text));
    await send({ sosId: sos.data.sosId });
    result('… the next round: still dark and still', (await isDark(4)) && (await isStill()));
    // Nobody has looked for minutes and nobody else is left: the same words, and now a phone may say "ding" for them.
    await adb(['logcat', '-b', 'events', '-c']);
    await lay();
    await send({ sosId: sos.data.sosId, 'notify.sound': 'default' });
    await sleep(2500);
    const heard = (await adb(['logcat', '-b', 'events', '-d', '-s', 'notification_alert'])).split('\n').filter((l) => l.includes(sos.notify.tag));
    say(`what Android has made of it: ${heard.join(' ').slice(0, 300)}`);
    const later = (await notifications()).find((n) => n.tag === sos.notify.tag);
    result(`… a later one is heard, as a message: channel ${later?.channel}`, heard.length > 0 && /chat/.test(later?.channel ?? ''));
    result('… and still says nothing, without a card', !!later && !TELLS.test(later.title + later.text) && !(await front()).includes('AlertActivity'));
    await sh('input keyevent WAKEUP');
    await sleep(2500);
    await picture('nearby-locked');
    result('… nothing of it on the lock screen', !(await told('lock screen')));
    result('… but that there is something', (await words()).includes('Yeni bir mesajın var'));
    result('… touched: it asks for the lock and says nothing', (await tap(mine?.title ?? '?')) && !(await sleep(2500)) && !(await told('after the touch')));
    await picture('nearby-asks');
    await sh(`input text ${PIN}; input keyevent ENTER`);
    result('… unlocked: the whole page', !!(await reads('Arama, mesaj atma', 15_000)) && !(await isLocked()));
    say(`in front: ${await front()}`);
    await picture('nearby-page');
    await sh('input keyevent SLEEP');
    await sleep(2500);
    await sh('input keyevent WAKEUP');
    await sleep(2500);
    await picture('nearby-locked-again');
    result('… locked with the page open: nothing of it', (await isLocked()) && !(await told('locked again')));
    await unlock();
    result('… nor does unlocking alone bring it back', !(await isLocked()) && !(await front()).includes('AlertActivity'));
    await takeBack();

    await lay();
    await send();
    await alert('siren.start');
    result('a siren meanwhile: its card', await cardIsThere());
    result('… says nothing of the other one', !(await told('siren')));
    await picture('nearby-siren');
    await takeBack();

    await unlock();
    await home();
    await send();
    await picture('nearby-in-use');
    result('the phone is in use: no card, no sound, and nothing is said', !(await front()).includes('AlertActivity') && (await isStill()) && !(await told('in use')));
    await takeBack();
    await sh('am start -a android.settings.NOTIFICATION_HISTORY');
    await sleep(3000);
    await picture('nearby-history');
    result('Android\u2019s history of notifications says nothing either', !(await told('history')));
    await sh(`settings put secure notification_history_enabled ${history === '1' ? 1 : 0}`);
    await home();
  },

  /** The person is taken out of the family while its cards lie on the locked phone. Only whoever needs help stays. */
  async familyover() {
    const lies = async (tag) => (await sh('dumpsys notification --noredact')).split('\n').some((l) => l.includes(`pkg=${APP} `) && l.includes(` tag=${tag} `));
    const { families } = (await mock('config')).owner;
    const tell = (list) => mock('config', { 'owner.families': list });
    await setRinger('NORMAL');
    await pin(true);
    await lay();
    const { notify: chat } = await mock('send', { template: 'chat' });
    const { envelope: siren } = await alert('siren.start');
    result('a message and a ringing siren of the family', !!(await until(() => lies(chat.tag), 5000)) && (await lies(siren.notify.tag)) && (await loudness()) !== null);
    await tell([]);
    result('… the family is over: both are gone', !!(await until(async () => !(await lies(chat.tag)) && !(await lies(siren.notify.tag)), 10_000)));
    result('… it is still, and the card has closed', !!(await until(isStill, 5000)) && !(await front()).includes('AlertActivity'));
    await picture('family-over');
    await tell(families);
    await takeBack();
    await lay();
    const { envelope: sos } = await alert('sos.start');
    await tell([]);
    await sleep(6000);
    result('somebody still needs help: the family is over, and the SOS goes on', (await lies(sos.notify.tag)) && (await loudness()) !== null);
    await takeBack();
    result('… until the server says that it is over', !!(await until(isStill, 8000)));
    await tell(families);
  },

  /** Android 16 writes out one new thing on the lock screen. The health card gets that place once after every unlocking. */
  async lockscreen() {
    await setRinger('NORMAL');
    await pin(true);
    const wake = async () => { await sh('input keyevent WAKEUP'); await sleep(2500); };
    const dark = async () => { await sh('input keyevent SLEEP'); await sleep(4000); };
    // Whoever has looked at everything has nothing new any more, except what comes afterwards.
    const unlockAndLook = async () => {
      await unlock();
      await sh('cmd statusbar expand-notifications');
      await sleep(6000);
      await sh('cmd statusbar collapse');
      await home();
    };
    /** How often the app has posted the card since then. The picture alone does not say that. */
    const posted = async (since) => (await adb(['logcat', '-b', 'events', '-d', '-v', 'epoch', '-s', 'notification_enqueue'])).split('\n')
      .filter((l) => l.includes(`${APP},2,health,`) && Number(l.match(/\d+\.\d+/)?.[0]) * 1000 >= since).length;

    await unlockAndLook();
    let since = await phoneTime();
    await dark();
    result('unlocked and dark again: the card is posted anew, once', (await posted(since)) === 1);
    result('… the screen stays dark', !(await isAwake()));
    result('… nothing makes a sound', await isStill());
    await wake();
    await picture('lockscreen-card');
    result('… and it can be read on the locked phone', await reads('Health card', 5000));

    await dark();
    since = await phoneTime();
    await mock('send', { template: 'chat' });
    await sleep(3000);
    await dark();
    await wake();
    await picture('lockscreen-message');
    result('a message has come to the locked phone: it can be read', await reads('Akşama ekmek alır mısın?', 5000));
    await dark();
    result('dark once more: the card is posted anew', (await posted(since)) > 0);
    await wake();
    await picture('lockscreen-message-again');
    const still = await words();
    say(`lit a second time: ${still.slice(0, 200)}`);
    result('… and one of the two can be read', /ekmek|Health card/.test(still));

    await unlockAndLook();
    since = await phoneTime();
    await alert('siren.start');
    await dark();
    result('a siren rings and nobody has answered: the card is not posted anew', (await posted(since)) === 0);
    result('… it still rings', !(await isStill()));
    await wake();
    await picture('lockscreen-siren');
    if ((await front()).includes('AlertActivity')) {
      result('… and its card fills the locked screen', true);
    } else {
      result('… and it is what can be read on the locked phone', await reads('Mehmet sana sesleniyor', 5000));
      await sh('input swipe 540 900 540 1700 200');
      await sleep(1500);
      await picture('lockscreen-pulled');
      const [siren, card] = [await find('Mehmet sana sesleniyor'), await find('Health card')];
      say(`from above: siren ${siren?.y}, health card ${card?.y}`);
      result('… after one swipe it stands above the card', !!siren && !!card && siren.y < card.y);
    }
    await takeBack();
    await wake();
    since = await phoneTime();
    await dark();
    result('the siren is over: dark once more, and the card is posted anew', (await posted(since)) === 1);

    // During an own silent SOS whoever looks at the phone, again and again, finds what lies there on any other day.
    await unlockAndLook();
    const [asked, before] = [await phoneTime(), (await calls('/device/sos')).length];
    await touchTile('Sessiz SOS');
    result('an own silent SOS: the server has it', !!(await until(async () => (await calls('/device/sos')).length > before, 15_000)));
    for (const time of ['first', 'second']) {
      await dark();
      result(`… dark for the ${time} time: it stays dark, without a sound`, !(await isAwake()) && (await isStill()));
      await wake();
      result('… and the card can be read as always', await reads('Health card', 5000));
    }
    say(`posted during the silent SOS: ${await posted(asked)}`);
    await picture('lockscreen-silent-sos');
    await tell('sos-end');

    // With an always-on display Android lights the dark screen up for whatever it takes for news.
    const doze = async () => (await sh('dumpsys activity service com.android.systemui/.SystemUIService DozeLog')).split('\n').filter((l) => /pulse/i.test(l) && /notif/i.test(l));
    await sh('settings put secure doze_enabled 1; settings put secure doze_always_on 1');
    await unlockAndLook();
    await dark();
    const state = (await sh('dumpsys power')).match(/mWakefulness=(\w+)/)?.[1];
    say(`always-on display: the phone is ${state}; ${(await doze()).slice(-4).map((l) => l.trim()).join(' | ').slice(0, 400) || 'no pulse for a notification'}`);
    await sh('settings delete secure doze_always_on; settings delete secure doze_enabled');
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
