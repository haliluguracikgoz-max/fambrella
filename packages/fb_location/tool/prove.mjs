#!/usr/bin/env node
// Proves on the virtual phone what a family sees of somebody's day: at home, on foot, a stop, a drive, at school, no
// internet for a while, and back. It moves the phone with positions over adb, plays the server with the harness's
// mock-server.mjs, and compares what arrives there with the way the phone really took.
//
//   node packages/fb_location/tool/prove.mjs <harness.apk, or - when it is installed> <step> [step …]
//   node packages/fb_location/tool/prove.mjs steps                                    what there is
//
// ADB_SERIAL chooses the phone (only a virtual one can be moved), PROOF_DIR where pictures and tracks go, GAP_MIN how
// long the day has no internet. "setup" comes first, "tidy" at the end puts the phone back in order.

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const APP = 'online.fambrella.harness';
const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS = join(HERE, '..', '..', 'harness');
/** One of our own: a phone that others use as well may still have an app on it that calls the usual one. */
const PORT = process.env.PORT ?? '8793';
const OUT = process.env.PROOF_DIR ?? join(HERE, '..', 'build', 'proof');
const GAP_MIN = Number(process.env.GAP_MIN ?? 8);
const PIN = '2580';
const [apk, ...wanted] = process.argv.slice(2);

/** Invented addresses. The first is the home the mock server knows. */
const HOME = [41.0422, 29.0083];
const BAKERY = [41.0455, 29.0101];
const BRIDGE = [41.052, 29.0128];
const SCHOOL = [41.0605, 29.0235];
const RADIUS_M = 150;
const PLACES = [['p-home', HOME], ['p-school', SCHOOL]].map(([placeId, [lat, lng]]) => ({ placeId, lat, lng, radiusM: RADIUS_M }));
const WIFI_M = 60;
const WALK = 1.4;
const CAR = 11;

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
const wifi = (on) => sh(on ? 'svc wifi enable; sleep 1; cmd wifi start-scan' : 'svc wifi disable');
/** Whether the phone is in a Wi-Fi now. After airplane mode it sometimes takes its time. */
const hasWifi = async () => /Wifi is connected to/.test(await sh('cmd wifi status'));
const airplane = (on) => sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`);
/** The virtual phone reaches this computer under an address of its own. */
const signIn = () => open(`harness/configure/10.0.2.2:${PORT}`);
const permission = (name, on) => sh(`pm ${on ? 'grant' : 'revoke'} ${APP} android.permission.${name}`);
const screenOff = () => sh('input keyevent HOME; input keyevent SLEEP');
const screenOn = () => sh('input keyevent WAKEUP; wm dismiss-keyguard');

/** Ends the process the hard way. `am kill` does not touch an app with a foreground service. */
const kill = async () => sh(`run-as ${APP} kill -9 ${await pid()}`);

/** The ongoing notification as somebody sees it who pulls the shade down. */
async function picture(name) {
  mkdirSync(OUT, { recursive: true });
  await screenOn();
  await until(async () => {
    await sh('cmd statusbar expand-notifications');
    await sleep(2500);
    const seen = await sh('uiautomator dump --compressed /data/local/tmp/ui.xml >/dev/null && cat /data/local/tmp/ui.xml');
    return /text="(Clear all|Manage|History|Silent)"/.test(seen);
  }, 30_000);
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, await adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
  await sh('cmd statusbar collapse');
  await screenOff();
  say(`picture ${file}`);
}

/** What the harness shows, line by line: only the ongoing notification, or everything. */
async function shown(isEverything = false) {
  const dump = await sh('dumpsys notification --noredact');
  const ours = dump.split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${APP}`));
  return ours.filter((r) => isEverything || r.includes('channel=service')).map((r) => {
    const of = (name) => r.match(new RegExp(`android\\.${name}=\\S+ \\((.*?)\\)\\n`, 's'))?.[1];
    return [of('title'), ...(of('bigText') ?? of('text') ?? '').split('\n')].filter(Boolean).join(' | ');
  }).join(' || ');
}

let uid;

/**
 * What this plugin has written into Android's log since [since], as pairs of time and words. The clock of a virtual
 * phone may be wrong by a minute, so the seconds since it was switched on are counted.
 */
async function noted(since = 0, pattern = /./) {
  // The app itself may be on the same phone and writes under the same name.
  uid ??= (await sh(`pm list packages -U ${APP}`)).match(/uid:(\d+)/)?.[1];
  const asked = Date.now();
  const [uptime, log] = await Promise.all([
    sh('cat /proc/uptime'), adb(['logcat', '-d', '-v', 'monotonic', ...(uid ? [`--uid=${uid}`] : []), '-s', 'fb_location:V', 'AndroidRuntime:E']),
  ]);
  const boot = asked - Number(uptime.split(' ')[0]) * 1000;
  return log.split('\n').map((l) => l.match(/^\s*(\d+\.\d+)\s.*?(?:fb_location|AndroidRuntime)\s*: (.*)$/)).filter(Boolean)
    .map(([, at, words]) => [Math.round(boot + Number(at) * 1000), words]).filter(([at, words]) => at >= since && pattern.test(words));
}
const clock = (ms) => new Date(ms).toISOString().slice(11, 19);
const showNotes = async (since) => {
  for (const [at, words] of await noted(since)) console.log(`          ${clock(at)}  ${words}`);
};

/** Keeps what the phone has written while the steps ran. No line of ours says where it was. */
async function keepLog() {
  const log = await adb(['logcat', '-d', '-v', 'monotonic', '-s', 'fb_location:V', 'fb_core:V', 'AndroidRuntime:E']);
  writeFileSync(join(OUT, `phone-${wanted.filter((step) => step !== 'setup').join('-')}.log`), `${await sh('cat /proc/uptime')} at ${clock(Date.now())}\n${log}`);
}

/** What the harness keeps running in Android at this moment: requests for positions, sensors, and geofences or not. */
async function asks() {
  const [location, sensors, log] = await Promise.all([sh('dumpsys location'), sh('dumpsys sensorservice'), noted(0, /^watches/)]);
  // What runs now stands above the list of what has happened.
  const now = location.split(/Historical|Event Log/)[0];
  const connections = sensors.split(/Previous Registrations/)[0];
  return {
    positions: now.split('\n').filter((l) => /Request\[/.test(l) && l.includes(APP) && !l.includes('ProviderRequest')).length,
    sensors: connections.split('\n').filter((l) => l.includes(APP)).length,
    geofences: /[1-9]\d* places|resting place/.test(log.at(-1)?.[1] ?? ''),
  };
}

/** What Android has counted for the harness until now: wake-ups, wake locks, sensors, location requests. */
async function count(name) {
  mkdirSync(join(OUT, 'counted'), { recursive: true });
  const [battery, alarm, location, sensors] = await Promise.all([
    sh(`dumpsys batterystats ${APP}`), sh('dumpsys alarm'), sh('dumpsys location'), sh('dumpsys sensorservice'),
  ]);
  writeFileSync(join(OUT, 'counted', `${name}.txt`), [battery, alarm, location, sensors].join('\n\n=====\n\n'));
}

// ------------------------------------------------------------------------------------------------ where the phone is

const M_PER_DEG = 111_195;
const metres = ([lat1, lng1], [lat2, lng2]) =>
  Math.hypot(lat2 - lat1, (lng2 - lng1) * Math.cos((lat1 * Math.PI) / 180)) * M_PER_DEG;

/** Every stretch of the way so far. Between two of them the phone stays where it is. */
const legs = [{ from: 0, a: HOME, b: HOME, speed: 0, sec: 0 }];

/** Where the phone really is at [ms]. */
function where(ms) {
  const leg = legs.findLast((l) => l.from <= ms) ?? legs[0];
  const share = leg.sec ? Math.min(1, (ms - leg.from) / 1000 / leg.sec) : 1;
  return { at: leg.a.map((v, i) => v + (leg.b[i] - v) * share), speed: share < 1 ? leg.speed : 0 };
}

/** Walks or drives in a straight line to [b] and waits until it is there. */
async function go(b, speed) {
  const from = Date.now();
  const a = where(from).at;
  const sec = metres(a, b) / speed;
  legs.push({ from, a, b, speed, sec });
  await sleep(sec * 1000);
}

/**
 * Leaves with the phone, whose Wi-Fi does not reach further than some houses. On a virtual phone that is the only thing
 * that tells: it has no motion sensor, and nobody has agreed there to Google's "location accuracy", without which the
 * geofences of Google Play services hear nothing.
 */
const leave = (b, speed) => Promise.all([go(b, speed), sleep((WIFI_M / speed) * 1000).then(() => wifi(false))]);

/** Comes back to [b], where there is Wi-Fi again. */
const arrive = async (b, speed) => {
  await go(b, speed);
  await wifi(true);
};

/** Puts the phone back home between two steps, as nobody can in real life, and gives it time to notice. */
async function putHome() {
  legs.push({ from: Date.now(), a: HOME, b: HOME, speed: 0, sec: 0 });
  await wifi(true);
}

/** Waits until the phone rests, and has looked around long enough ago to look again. */
const settle = () => until(async () => {
  const last = (await noted(0, /^(rests|still here|moves)/)).at(-1);
  return last && last[1] !== 'moves' && Date.now() - last[0] > 125_000;
}, 480_000, 3000);

let noise = [0, 0];
let isMoved = false;

/** Tells the satellites of the virtual phone once a second where it is, a few metres off as in real life. */
async function movePhone() {
  if (isMoved) return;
  isMoved = true;
  for (;;) {
    const now = Date.now();
    const { at: [lat, lng], speed } = where(now);
    noise = noise.map((n) => n * 0.95 + (Math.random() + Math.random() + Math.random() - 1.5) * 1.6);
    const [y, x] = [lat + noise[0] / M_PER_DEG, lng + noise[1] / M_PER_DEG / Math.cos((lat * Math.PI) / 180)];
    await adb(['emu', 'geo', 'fix', x.toFixed(6), y.toFixed(6), '40', '12', (speed * 1.94384).toFixed(1)]);
    await sleep(Math.max(50, now + 1000 - Date.now()));
  }
}

// ------------------------------------------------------------------------------------------------ the server

let server = null;

async function startServer() {
  if (await mock('state')) throw new Error(`port ${PORT} is taken by a server that is not mine`);
  server = spawn(process.execPath, [join(HARNESS, 'mock-server.mjs')], { env: { ...process.env, PORT } });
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

const calls = async (path, since = 0) => ((await mock(`calls?n=5000&path=${path}`)) ?? []).filter((c) => Date.parse(c.at) >= since);
const connected = (since, ms = 120_000) => until(async () => {
  const now = await mock('state');
  return now?.connected && now.links.findLast((l) => !l.closedAt && Date.parse(l.openedAt) >= since);
}, ms, 500);

/** Every position the server has, in the order in which it came, with the time it was recorded and the time it came. */
const arrived = async (since = 0) => (await calls('/device/locations', since)).flatMap((call) =>
  call.body.points.map((p) => ({ ...p, recorded: Date.parse(p.at), came: Date.parse(call.at), spot: [p.lat, p.lng] })));

const crossings = async (since = 0) => (await calls('/device/geofence', since)).flatMap((call) =>
  call.body.events.map((e) => ({ ...e, recorded: Date.parse(e.at), came: Date.parse(call.at) })));

/** Waits for a position that [isRight] and was recorded after [since]. The clocks of the two never agree exactly. */
const position = (since, isRight = () => true, ms = 60_000) =>
  until(async () => (await arrived(since)).find((p) => p.recorded >= since - 1500 && isRight(p)), ms, 500);

/** Somebody else looks for the phone, and then calls for help. Both have to arrive at once. */
async function alarmed(when) {
  for (const [what, name, id, end] of [['a siren', 'siren.start', 'sirenId', 'siren.stop'], ['an SOS of somebody else', 'sos.start', 'sosId', 'sos.end']]) {
    const sent = Date.now();
    const { id: envelope, data } = (await mock('send', { template: name })) ?? {};
    const told = await until(async () => (await mock('state'))?.sent.find((e) => e.id === envelope && 'delivered' in e.ms), 60_000, 200);
    result(`${when}, ${what} arrives after`, told && told.ms.delivered / 1000, 10, ' s');
    const rings = data && await until(async () => (await alerts()).includes(data[id]), 20_000, 500);
    result('… and is shown after', rings && (Date.now() - sent) / 1000, 20, ' s');
    await mock('send', { template: end, [id]: data?.[id] });
    await sleep(4000);
  }
}

/** After how many seconds the server hears that these [states] of the protection apply, or null. */
async function serverTold(since, states, within = 120_000) {
  const isIt = (all) => all && Object.entries(states).every(([guard, state]) => all[guard] === state);
  const when = await until(async () => {
    const link = (await mock('state'))?.links.find((l) => Date.parse(l.openedAt) >= since && isIt(l.protection));
    const life = (await calls('/device/heartbeat', since)).find((c) => isIt(c.body.protection));
    const times = [link?.openedAt, life?.at].filter(Boolean).map((t) => Date.parse(t));
    return times.length ? Math.min(...times) : null;
  }, within, 1000);
  return when && (when - since) / 1000;
}

/** Restarts the phone with a code. [meanwhile] happens when it is off. Says when that began and when Android was there again. */
async function restart(meanwhile) {
  say(await sh(`locksettings set-disabled false; locksettings set-pin ${PIN}`));
  await sleep(3000);
  await adb(['reboot']);
  // The server has not noticed yet that the old line is dead.
  const off = Date.now();
  await sleep(5000);
  await meanwhile?.();
  await adb(['wait-for-device']);
  await until(async () => (await sh('getprop sys.boot_completed')) === '1', 240_000, 500);
  const started = Date.now();
  await sh('dumpsys battery unplug');
  return { off, started };
}

/** Nobody has typed the code since the phone was switched on. */
const isShut = async () => /RUNNING_LOCKED/.test(await sh('dumpsys user'));

/** Everything the harness shows, as Android keeps it. */
const alerts = async () => (await sh('dumpsys notification --noredact')).split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${APP}`)).join('');

/** Waits until the phone is seen on its way, and says how long that took. */
async function seeMoving(what, since, most, ms = (most + 30) * 1000) {
  const seen = await position(since, (p) => p.motion !== 'still', ms);
  result(`${what}: noticed after`, seen && (seen.recorded - since) / 1000, most, ' s');
  if (seen) say(`${metres(where(seen.recorded).at, where(since).at).toFixed(0)} m away by then, at the server ${((seen.came - seen.recorded) / 1000).toFixed(0)} s later`);
  return seen;
}

// ------------------------------------------------------------------------------------------------ measuring

const results = [];
const say = (text) => console.log(`${clock(Date.now())}  ${text}`);

async function until(check, ms, every = 300) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}

/** Writes a measured value down. [most] is the largest it may be; without one the value has to be true. */
function result(what, value, most, unit = '') {
  const good = most === undefined ? !!value : value !== null && value !== undefined && value <= most;
  const text = typeof value === 'number' ? `${Math.round(value).toLocaleString('en')}${unit}` : value ? 'yes' : 'no';
  results.push({ what, text, good });
  say(`${good ? 'ok  ' : 'FAIL'} ${what}: ${text}`);
}

const isSorted = (values) => values.every((v, i) => i === 0 || values[i - 1] <= v);
const at = (values, share) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];

/** How well the positions between two moments describe where the phone was. */
async function describe(what, from, to) {
  const points = (await arrived()).filter((p) => p.recorded >= from && p.recorded <= to).toSorted((a, b) => a.recorded - b.recorded);
  if (!points.length) return result(`${what}: positions`, 0);
  // The satellites say it once a second, so a position is up to a second old.
  const off = points.map((p) => metres(p.spot, where(p.recorded - 700).at));
  const times = [from, ...points.map((p) => p.recorded), to];
  const holes = times.slice(1).map((t, i) => (t - times[i]) / 1000);
  say(`${what}: ${points.length} positions, ${points.map((p) => p.motion[0]).join('')}, metres off: half ${at(off, 0.5).toFixed(0)}, ` +
    `95 % ${at(off, 0.95).toFixed(0)}, most ${Math.max(...off).toFixed(0)}, longest hole ${Math.max(...holes).toFixed(0)} s`);
  return { points, off, hole: Math.max(...holes) };
}

/** When the phone really crossed the edge of [place] on its way since [since]. */
function reallyCrossed(place, since) {
  const isIn = (ms) => metres(where(ms).at, place) <= RADIUS_M;
  for (let ms = since; ms < Date.now(); ms += 500) if (isIn(ms) !== isIn(since)) return ms;
  return null;
}

// ------------------------------------------------------------------------------------------------ the steps

const steps = {
  /** Installs the harness, allows what a person would allow, signs in, and puts the phone in its home. */
  async setup() {
    // The satellites of the virtual phone still show the place of whoever used it last.
    movePhone();
    if (apk !== '-') say((await adb(['install', '-r', apk], { timeout: 240_000 })).split('\n').at(-1));
    // Nothing from the one who had the phone before.
    await sh(`pm clear ${APP}`);
    for (const name of ['POST_NOTIFICATIONS', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']) {
      const said = await permission(name, true);
      if (said) say(said.split('\n')[0]);
    }
    await sh(`dumpsys deviceidle whitelist +${APP}; cmd location set-location-enabled true; dumpsys battery unplug`);
    await adb(['logcat', '-c']);
    await wifi(true);
    await mock('config', { quiet: true, tracking: { enabled: true }, geofences: PLACES });
    const since = Date.now();
    await signIn();
    result('signed in and connected', await connected(since));
    const first = await position(since, () => true, 90_000);
    result('the first position is at the server after', first && (first.came - since) / 1000, 90, ' s');
    if (first) say(`it is ${metres(first.spot, HOME).toFixed(0)} m off, said to be ${first.accuracy} m, ${first.motion}, ${first.source}`);
    result('it is at home', await position(since, (p) => metres(p.spot, HOME) < 60, 60_000));
    await screenOff();
    say(`the notification: ${await shown()}`);
  },

  /** What this phone has, and what Android says about us. */
  async facts() {
    say(`motion sensor: ${(await sh('dumpsys sensorservice')).split('\n').find((l) => /significant/i.test(l))?.trim() ?? 'none'}`);
    const location = (await sh('dumpsys location')).split('\n').map((l) => l.trim());
    say(`Wi-Fi and masts may say where it is: ${location.findLast((l) => /network provider \[u0\] (en|dis)abled/.test(l)) ?? 'unknown'}`);
    say(location.filter((l) => /WorkSource.*fambrella/.test(l)).slice(-8).join('\n          '));
    say((await sh(`dumpsys activity services ${APP}`)).split('\n').filter((l) => /isForeground|foregroundServiceType|types=/.test(l)).join('\n          '));
    await showNotes(0);
  },

  /** The short version: from home to the bakery on foot, and a while there. */
  async walk() {
    await settle();
    const left = Date.now();
    await leave(BAKERY, WALK);
    const there = Date.now();
    await seeLeaving('on foot', left, HOME);
    await describe('on foot', left, there);
    await waitForRest(there, BAKERY);
    seeStaying('at the bakery', await arrived(left), there, Date.now(), BAKERY);
    await picture('walk');
    await showNotes(left);
  },

  /** A whole day in half an hour. The internet goes during the stop at the bakery and comes back at school. */
  async day() {
    await sh('dumpsys batterystats --reset');
    const begun = Date.now();
    const lines = [];
    const line = async (when) => lines.push(`${when}: ${await shown()}`);
    /** Stays where it is for some seconds and uses them. */
    const stay = (sec, ...uses) => Promise.all([sleep(sec * 1000), ...uses.map((use) => use())]);
    await stay(90, () => count('0-start'), () => picture('day-1-home'), () => line('at home'));

    const left = Date.now();
    await leave(BAKERY, WALK);
    const bakery = Date.now();
    await stay(100, () => count('1-walk'));
    const gone = Date.now();
    await airplane(true);
    say(`no internet for ${GAP_MIN} minutes`);
    const back = sleep(GAP_MIN * 60_000).then(async () => {
      const now = Date.now();
      await airplane(false);
      // The Wi-Fi of the school.
      await wifi(true);
      say(`in the Wi-Fi of the school after ${await until(hasWifi, 60_000, 2000) ? `${((Date.now() - now) / 1000).toFixed(0)} s` : 'a minute: not yet'}`);
      return now;
    });
    await stay(100);

    const drove = Date.now();
    await go(BRIDGE, CAR);
    await stay(25);
    await go(SCHOOL, CAR);
    const school = Date.now();
    await stay(420, () => line('at school, without internet'), () => picture('day-2-no-internet'), () => count('2-drive'));

    const home = Date.now();
    await leave(BRIDGE, CAR);
    await arrive(HOME, CAR);
    const atHome = Date.now();

    const online = await back;
    say(`internet again after ${((online - gone) / 60_000).toFixed(1)} minutes`);
    const link = await connected(gone);
    await waitForRest(atHome, HOME);
    // Google may take two minutes to be sure.
    await until(async () => (await crossings(home)).some((e) => e.placeId === 'p-home' && e.kind === 'enter'), 90_000, 2000);
    await line('at home again');
    const all = await arrived(begun);
    const late = all.filter((p) => p.recorded > gone && p.recorded < online);
    const silent = all.filter((p) => p.came > gone + 5000 && p.came < online);
    const events = await crossings(begun);
    result('no internet: nothing arrived meanwhile', silent.length === 0);
    result('… and nothing is lost: positions from that time', late.length);
    result('… the first of them is at the server, after the internet came back, after', late.length ? (late[0].came - online) / 1000 : null, 60, ' s');
    result('… the last of them after', late.length ? (Math.max(...late.map((p) => p.came)) - online) / 1000 : null, 75, ' s');
    say(`connected again ${link ? ((Date.parse(link.openedAt) - online) / 1000).toFixed(1) : '?'} s after the internet came back`);
    result('every position of the day came in the order in which it was recorded', isSorted(all.map((p) => p.recorded)));
    result('… and none twice', new Set(all.map((p) => p.at)).size === all.length);

    await seeLeaving('leaving home on foot', left, HOME);
    await describe('on foot', left, bakery);
    await describe('the stop at the bakery', bakery, drove);
    seeStaying('the stop', all, bakery, drove, BAKERY, true);
    await seeLeaving('leaving the bakery by car', drove, BAKERY);
    await describe('by car', drove, school);
    await describe('at school', school, home);
    seeStaying('at school', all, school, home, SCHOOL);
    await seeLeaving('leaving school by car', home, SCHOOL);
    await describe('the way home', home, atHome);
    for (const [placeId, place, kind, since] of [
      ['p-home', HOME, 'exit', left], ['p-school', SCHOOL, 'enter', drove], ['p-school', SCHOOL, 'exit', home], ['p-home', HOME, 'enter', home],
    ]) {
      const really = reallyCrossed(place, since);
      const seen = events.find((e) => e.placeId === placeId && e.kind === kind && e.recorded >= since - 5000);
      result(`${placeId} ${kind}: Google noticed it after`, seen ? (seen.recorded - really) / 1000 : null, 240, ' s');
      if (!seen) continue;
      const before = all.filter((p) => p.recorded <= seen.recorded);
      result('… and every position from before it was there first', before.every((p) => p.came <= seen.came));
    }
    seeStaying('at home again', all, atHome, Date.now(), HOME);
    const everything = await calls('/device', begun);
    say(`calls in ${((Date.now() - begun) / 60_000).toFixed(0)} minutes: ${Object.entries(Object.groupBy(everything, (c) => c.path)).map(([p, c]) => `${p} ${c.length}`).join(', ')}`);
    await Promise.all([count('3-end'), picture('day-3-home-again')]);
    say(`the notification\n          ${lines.join('\n          ')}`);
    writeFileSync(join(OUT, 'day.json'), JSON.stringify({
      begun, gone, online, legs, points: await arrived(begun), events, notes: await noted(begun), calls: await calls('/device', begun),
    }, null, 1));
    await showNotes(begun);
  },

  /** Somebody watches the map: first a phone at rest, then one on the way. */
  async live() {
    let since = Date.now();
    await mock('send', { template: 'live.start', sec: 240 });
    const first = await position(since, (p) => p.source === 'live');
    result('watched live: the first position after', first && (first.came - since) / 1000, 5, ' s');
    result('… the notification says so', await until(async () => /canlı izleniyor/.test(await shown()), 15_000));
    await picture('live');
    await sleep(60_000);
    const words = (await calls('/device/locations', since)).map((c) => Date.parse(c.at));
    result('… at rest the server hears something at least every', longest([since, ...words, Date.now()]), 32, ' s');
    say(`${words.length} messages in ${((Date.now() - since) / 1000).toFixed(0)} s`);
    since = Date.now();
    leave([HOME[0] + 0.0018, HOME[1]], WALK);
    await seeMoving('somebody walks away with it', since, 60);
    const seen = Date.now();
    await sleep(60_000);
    const points = (await arrived(since)).filter((p) => p.recorded > seen);
    result('… from then on there is a position at least every', longest([seen, ...points.map((p) => p.recorded)]), 12, ' s');
    result('… which needs', points.length ? at(points.map((p) => p.came - p.recorded), 0.5) / 1000 : null, 4, ' s');
    await mock('send', { template: 'live.end' });
    result('nobody watches any more: the notification says so', await until(async () => !/canlı izleniyor/.test(await shown()), 20_000));
    await arrive(HOME, 3);
  },

  /** The process is ended, and the app is wiped off the list of recent apps. */
  async kill() {
    const before = await pid();
    let since = Date.now();
    await kill();
    result('killed: connected again', await connected(since, 180_000));
    result('… as a new process', (await pid()) !== before);
    result('… location goes on after', await until(async () => (await noted(since))[0], 60_000).then((n) => n && (n[0] - since) / 1000), 30, ' s');
    result('… the notification still says it', /konum/i.test(await shown()));
    if (apk !== '-') {
      since = Date.now();
      await adb(['install', '-r', apk], { timeout: 240_000 });
      result('updated: connected again', await connected(since, 180_000));
      result('… Google watches the places again', await until(async () => (await noted(since, /^watches/)).length, 90_000, 1000));
    }
    await screenOn();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    await sh('input keyevent HOME');
    const same = await pid();
    const task = (await sh('dumpsys activity recents')).match(new RegExp(`Task\\{\\S+ #(\\d+)[^\\n]*${APP}`))?.[1];
    await sh(`am stack remove ${task}`);
    await screenOff();
    await sleep(3000);
    result('wiped off the list of recent apps: the same process goes on', (await pid()) === same);
    await settle();
    since = Date.now();
    leave([HOME[0] + 0.012, HOME[1]], CAR);
    await seeMoving('… somebody drives away with it', since, 90);
    await showNotes(since);
    await putHome();
  },

  /** Somebody ends the app in Android's settings. From then on nothing of it runs until it is opened again. */
  async stop() {
    await sh(`am force-stop ${APP}`);
    const since = Date.now();
    await sleep(45_000);
    say(`forced to stop: ${(await pid()) ? 'a process is back' : 'no process, as Android wants it'}, geofences and alarms: ` +
      `${(await sh('dumpsys alarm')).split('\n').filter((l) => l.includes(`:${APP}`) || l.includes(` ${APP}`)).length} lines about us`);
    await screenOn();
    const opened = Date.now();
    await sh(`am start -W -n ${APP}/.MainActivity`);
    result('opened again: connected', await connected(since, 60_000));
    result('… location goes on after', await until(async () => (await noted(opened))[0], 60_000).then((n) => n && (n[0] - opened) / 1000), 30, ' s');
    await screenOff();
  },

  /**
   * The phone restarts at night, with a code, and nobody opens the app. Until somebody types the code, the storage of
   * most apps is closed and Google Play services do not work, so Android itself has to find the position.
   */
  async reboot() {
    // Somebody waits for a sign of the person, so each is told at once.
    await mock('config', { inactivity: { enabled: true }, question: true });
    const { off, started } = await restart();
    result('restarted, and nobody has typed the code', await isShut());
    const link = await connected(off);
    result('… connected after', link && (Date.parse(link.openedAt) - started) / 1000, 90, ' s');
    const first = await position(started, () => true, 120_000);
    result('… a position after', first && (first.came - started) / 1000, 120, ' s');
    if (first) say(`it is ${metres(first.spot, HOME).toFixed(0)} m off, ${first.motion}, ${first.source}`);
    result('… the notification says that location is shared', await until(async () => /konum/i.test(await shown()), 60_000, 1000));
    await alarmed('… before the code');
    await settle();
    let since = Date.now();
    await leave([HOME[0] + 0.004, HOME[1]], CAR);
    await seeMoving('… somebody drives away with it', since, 60);
    since = Date.now();
    await tell('sos', 'silent');
    result('… an own SOS: the first position after', await position(since, (p) => p.source === 'sos', 40_000).then((p) => p && (p.came - since) / 1000), 15, ' s');
    await tell('sos-end');
    result('… and still nobody has typed the code', await isShut());
    result('… nor does the phone claim that somebody has used it', !(await signs(started)).length);
    await showNotes(0);

    since = Date.now();
    await sh(`input keyevent WAKEUP; sleep 1; wm dismiss-keyguard; sleep 3; input text ${PIN}; sleep 1; input keyevent ENTER`);
    result('unlocked for the first time', await until(async () => !(await isShut()), 30_000, 1000));
    result('… and that is a sign of the person', await until(async () => (await signs(since)).length, 30_000, 1000));
    result('… Google watches the places after', await until(async () => (await noted(since, /^watches 2 places/))[0], 90_000, 1000).then((n) => n && (n[0] - since) / 1000), 90, ' s');
    await screenOff();
    await arrive(HOME, CAR);
    result('… coming home is told', await until(async () => (await crossings(since)).find((c) => c.placeId === 'p-home'), 90_000, 1000));
    await showNotes(since);
    say(await sh(`locksettings clear --old ${PIN}`));
    await mock('config', { inactivity: { enabled: false }, question: false });
  },

  /** For how long nobody can reach a phone that restarts with a code: somebody looks for it while it is off. */
  async comeback() {
    let siren;
    const { off, started } = await restart(async () => (siren = await mock('send', { template: 'siren.start' })));
    const shownAt = await until(async () => (await alerts()).includes(siren.data.sirenId) && Date.now(), 120_000, 250);
    const link = await connected(off);
    result('restarted, and nobody has typed the code', await isShut());
    say(`Android had started ${((started - off) / 1000).toFixed(0)} s after the restart began`);
    result('… the line stands after that by', link && (Date.parse(link.openedAt) - started) / 1000, 60, ' s');
    result('… and a siren from before is shown after that by', shownAt && (shownAt - started) / 1000, 60, ' s');
    result('in all, nobody could reach it for', shownAt && (shownAt - off) / 1000, 180, ' s');
    await mock('send', { template: 'siren.stop', sirenId: siren.data.sirenId });
    say(await sh(`locksettings clear --old ${PIN}`));
  },

  /** Deep sleep: at rest nothing happens, alarms of others arrive, and leaving is still noticed. */
  async doze() {
    await settle();
    say(await sh('input keyevent SLEEP; dumpsys deviceidle enable all; dumpsys deviceidle force-idle'));
    const sleeps = async () => /^IDLE/.test(await sh('dumpsys deviceidle get deep'));
    await sleep(60_000);
    result('the phone sleeps deeply', await sleeps());
    await alarmed('… while it sleeps');
    await screenOff();
    await sleep(5000);
    result('… and goes on sleeping', await sleeps());
    const since = Date.now();
    leave([HOME[0] + 0.02, HOME[1]], CAR);
    const seen = await seeMoving('… somebody drives away with it', since, 60, 330_000);
    if (!seen) say(`the satellites: ${(await sh('dumpsys location')).split('\n').filter((l) => /idle|allowed=|ProviderRequest/i.test(l)).slice(0, 6).join(' ').replace(/\s+/g, ' ')}`);
    await showNotes(since);
    await sh('dumpsys deviceidle unforce; dumpsys battery unplug');
    await putHome();
  },

  /**
   * The switch for location in the quick settings, and what Android's permission screen can do, while the phone lies in
   * the dark. The family has to hear the truth: that the phone may not look, and never an old place as a new one.
   */
  async access() {
    /** Drives away with a phone that may not look, and is put back home. */
    const goesUnseen = async () => {
      const since = Date.now();
      await leave([HOME[0] + 0.004, HOME[1]], CAR);
      await sleep(20_000);
      const seen = [...await arrived(since), ...await crossings(since)];
      result('… somebody drives away, and no place is claimed', !seen.length);
      if (seen.length) say(`it claims ${seen.map((p) => p.kind ?? `${p.source}, ${metres(p.spot, where(p.recorded).at).toFixed(0)} m off`).join('; ')}`);
      await putHome();
    };

    await screenOff();
    let since = Date.now();
    await sh('cmd location set-location-enabled false');
    result('location switched off: the server knows after', await serverTold(since, { location: 'missing' }), 40, ' s');
    say(`the notification: ${await shown()}`);
    await goesUnseen();
    await picture('location-off');
    since = Date.now();
    await sh('cmd location set-location-enabled true');
    result('switched on again: the server knows after', await serverTold(since, { location: 'ok' }), 40, ' s');
    result('… a position after', await position(since, () => true, 90_000).then((p) => p && (p.came - since) / 1000), 90, ' s');
    result('… Google watches the places again', await until(async () => (await noted(since, /^watches/)).length, 60_000, 1000));

    for (const [name, what, states] of [
      ['ACCESS_BACKGROUND_LOCATION', 'only while the app is open', { location: 'ok', backgroundLocation: 'missing' }],
      ['ACCESS_FINE_LOCATION', 'only roughly', { location: 'missing', backgroundLocation: 'ok' }],
      ['ACCESS_COARSE_LOCATION', 'not at all', { location: 'missing', backgroundLocation: 'missing' }],
    ]) {
      if (name === 'ACCESS_FINE_LOCATION') await permission('ACCESS_BACKGROUND_LOCATION', true);
      since = Date.now();
      await permission(name, false);
      // Android's own screen takes both away.
      if (name === 'ACCESS_COARSE_LOCATION') await permission('ACCESS_BACKGROUND_LOCATION', false);
      result(`allowed ${what}: Android ends the process, the server knows after`, await serverTold(since, states), 60, ' s');
      await sleep(5000);
      say(`the notification: ${await shown()}`);
      if (name === 'ACCESS_FINE_LOCATION') {
        const rough = await position(since, () => true, 60_000);
        say(rough ? `a rough position arrives, said to be ${rough.accuracy} m` : 'no rough position in a minute');
        continue;
      }
      await goesUnseen();
      await picture(`permission-${name.split('_')[1].toLowerCase()}`);
      if (name === 'ACCESS_BACKGROUND_LOCATION') {
        const opened = Date.now();
        await screenOn();
        await sh(`am start -W -n ${APP}/.MainActivity`);
        result('… with the app open there are positions', await position(opened));
        await screenOff();
      }
    }
    for (const name of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']) await permission(name, true);
    since = Date.now();
    await open('harness/sync');
    await screenOff();
    result('allowed again: a good position after', await position(since, (p) => p.accuracy < 50, 90_000).then((p) => p && (p.recorded - since) / 1000), 60, ' s');
    result('… the server knows after', await serverTold(since, { location: 'ok', backgroundLocation: 'ok' }), 60, ' s');
    say(`the notification: ${await shown()}`);
  },

  /** Battery saver, while somebody walks. */
  async saver() {
    await sh('settings put global low_power 1');
    say(`battery saver: ${(await sh('dumpsys power')).split('\n').filter((l) => /mIsBatterySaver|LocationMode|location_mode/i.test(l)).slice(0, 4).join(' ').trim()}`);
    await settle();
    const since = Date.now();
    const walk = leave([HOME[0] + 0.00225, HOME[1]], WALK);
    await seeMoving('battery saver, somebody walks away with it', since, 150);
    await walk;
    await describe('on foot with battery saver', since, Date.now());
    await showNotes(since);
    await sh('settings put global low_power 0');
    await putHome();
  },

  /** An own silent SOS on a phone whose position nobody can see. */
  async sos() {
    await mock('config', { tracking: { enabled: false } });
    await until(async () => !/kişiyle paylaşılıyor/.test(await shown()), 20_000);
    await sleep(3000);
    const before = await shown(true);
    say(`tracking off, everything it shows: ${before}`);
    const quiet = Date.now();
    await sleep(20_000);
    result('nobody may see it: no position arrives', (await arrived(quiet)).length === 0);
    const since = Date.now();
    await tell('sos', 'silent');
    result('silent SOS: the first position after', await position(since, () => true, 40_000).then((p) => p && (p.came - since) / 1000), 15, ' s');
    await sleep(45_000);
    result('… then one at least every', longest((await arrived(since)).map((p) => p.recorded)), 10, ' s');
    const during = await shown(true);
    result('… and nothing the app shows has changed', during === before);
    if (during !== before) say(`it says: ${during}`);
    await picture('silent-sos');
    await tell('sos-end');
    const ended = Date.now();
    await sleep(30_000);
    result('the SOS is over: no more positions', (await arrived(ended + 15_000)).length === 0);
    await mock('config', { tracking: { enabled: true } });
  },

  /** The licence has ended: nothing looks for the phone any more, but whoever calls for help is found. Then they pay. */
  async off() {
    // The server sends all of this; the plugin has to be right also when it does not.
    const everyday = { tracking: { enabled: true }, crash: { enabled: true, sensitivity: 'normal', countdownSec: 30 } };
    await mock('config', everyday);
    await until(async () => (await asks()).geofences, 60_000, 2000);
    for (const [what, config, how] of [
      ['off', { off: true, tracking: { enabled: false, viewerCount: 0 }, crash: { enabled: false }, geofences: [] }, 'as the server sends it'],
      ['off', { off: true }, 'with everything else as before'],
      ['closed', { off: true, alarms: false }, 'and even alarms are closed'],
    ]) {
      // It ends while somebody watches: that is when the phone holds the most.
      let since = Date.now();
      await mock('send', { template: 'live.start', sec: 240 });
      await position(since, (p) => p.source === 'live');
      const held = await asks();
      result(`while the licence lasts and somebody watches: ${JSON.stringify(held)}`, held.positions > 0 && held.geofences);
      since = Date.now();
      await mock('config', { ...(what === 'off' ? everyday : {}), ...config });
      const rests = await until(async () => {
        const now = await asks();
        return now.positions + now.sensors === 0 && (await noted(since, /^watches no places/)).length > 0;
      }, 60_000, 1000);
      result(`${how}: positions, sensors and geofences are let go after`, rests && (Date.now() - since) / 1000, 30, ' s');
      result('… the notification says nothing about the location', await until(async () => !/konum|canlı/i.test(await shown()), 10_000, 1000));
      say(`now: ${JSON.stringify(await asks())}, the notification: ${await shown() || 'none'}`);
      since = Date.now();
      const isHome = metres(where(since).at, HOME) < 60;
      await (isHome ? leave([HOME[0] + 0.004, HOME[1]], CAR) : arrive(HOME, CAR));
      await sleep(15_000);
      result('… somebody drives about with it, and nothing arrives', (await arrived(since)).length + (await crossings(since)).length === 0);
      if (what === 'off') {
        since = Date.now();
        await tell('sos');
        result('… an SOS: the first position after', await position(since, () => true, 40_000).then((p) => p && (p.came - since) / 1000), 15, ' s');
        await sleep(10_000);
        await tell('sos-end');
        const ended = Date.now();
        await sleep(20_000);
        result('… it is over: no more positions', (await arrived(ended + 10_000)).length === 0);
        say(`now: ${JSON.stringify(await asks())}`);
      }
      since = Date.now();
      await mock('config', { off: false, alarms: true, ...everyday, tracking: { enabled: true, viewerCount: 3 }, geofences: PLACES });
      await open('harness/sync');
      await screenOff();
      const back = await until(async () => (await arrived(since))[0], 60_000, 500);
      result('they have paid: a position after', back && (back.came - since) / 1000, 60, ' s');
      if (back) say(`${metres(back.spot, where(back.recorded).at).toFixed(0)} m off, measured ${((back.came - back.recorded) / 1000).toFixed(0)} s before`);
      result('… Google watches the places again', await until(async () => (await noted(since, /^watches 2 places/)).length, 60_000, 1000));
    }
    await mock('config', { crash: { enabled: false } });
    await putHome();
  },

  /** Somebody signs out in the middle of their own SOS, maybe because they are forced to. */
  async signout(kinds = ['sos', 'silent']) {
    for (const kind of kinds) {
      let since = Date.now();
      await tell('sos', kind);
      result(`${kind}: the first position after`, await position(since, () => true, 40_000).then((p) => p && (p.came - since) / 1000), 15, ' s');
      await open('harness/clear');
      await screenOff();
      since = Date.now();
      await sleep(45_000);
      const points = (await arrived(since)).map((p) => p.recorded);
      result('… signed out: still a position at least every', longest([since, ...points, Date.now()]), 15, ' s');
      const words = await shown(true);
      say(`everything it shows: ${words}`);
      result('… and nothing the app shows tells of it', !/konum|canlı/i.test(words));
      await picture(`signed-out-${kind}`);
      await tell('sos-end');
      const ended = Date.now();
      await sleep(25_000);
      result('… the SOS is over: no more positions', (await arrived(ended + 10_000)).length === 0);
      result('… and the phone rests', await until(async () => (await asks()).positions === 0, 20_000, 1000));
      // The server says good-bye a minute after the end.
      await sleep(40_000);
      await mock('bye', { reason: 'revoked' });
      await sleep(5000);
      await mock('faults', { revoked: false });
      since = Date.now();
      await signIn();
      await screenOff();
      result('signed in again: a position after', await position(since, () => true, 90_000).then((p) => p && (p.came - since) / 1000), 90, ' s');
    }
  },

  /** Half of it, for a short turn. */
  signoutsilent: () => steps.signout(['silent']),

  /** A drive that ends against a wall, as far as the virtual accelerometer can play that. */
  async crash() {
    await mock('config', { crash: { enabled: true, sensitivity: 'normal', countdownSec: 30 } });
    const since = Date.now();
    await settle();
    await leave([HOME[0] + 0.014, HOME[1]], 14);
    const hit = Date.now();
    await adb(['emu', 'sensor', 'set', 'acceleration', '-39:5:20']);
    await adb(['emu', 'sensor', 'set', 'acceleration', '0:0:9.81']);
    say(`the hit took ${Date.now() - hit} ms`);
    result('a crash is noticed', await until(async () => (await noted(hit, /crash: detected/)).length > 0, 90_000, 1000));
    // Nobody touches the phone, so the countdown runs out.
    const sos = await until(async () => (await calls('/device/sos', hit)).find((c) => c.body.kind === 'crash'), 60_000);
    result('… nobody answers: the family is called after', sos && (Date.parse(sos.at) - hit) / 1000, 110, ' s');
    await sleep(20_000);
    const goes = (await arrived(hit)).filter((p) => p.source === 'sos').map((p) => p.recorded);
    result('… and then a position at least every', longest(goes), 10, ' s');
    await showNotes(since);
    writeFileSync(join(OUT, 'crash.png'), await adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
    await tell('sos-end');
    await mock('config', { crash: { enabled: false } });
    await putHome();
  },

  /** A phone on which Google Play services do not work: Android itself has to do. */
  async nogoogle() {
    say(await sh('pm disable-user --user 0 com.google.android.gms'));
    await sleep(3000);
    await kill();
    result('without Google: connected', await connected(Date.now() - 1000, 180_000));
    await settle();
    const since = Date.now();
    const drive = leave([HOME[0] + 0.008, HOME[1]], CAR);
    await seeMoving('… somebody drives away with it', since, 60);
    await drive;
    const there = Date.now();
    // On the way it sends several at a time.
    await position(there, (p) => p.motion === 'still', 180_000);
    const { points, hole } = (await describe('by car without Google', since, there)) ?? {};
    // The rule is one every 15 seconds, and the drive goes on for 45 after it was noticed.
    result('… three positions or more on the way', (points?.filter((p) => p.motion === 'vehicle').length ?? 0) >= 3);
    result('… the longest time without one', hole, 35, ' s');
    seeStaying('… it stands', await arrived(since), there, Date.now(), where(there).at, true);
    await showNotes(since);
    say(await sh('pm enable com.google.android.gms'));
    await putHome();
  },

  /** The battery runs down: the server hears of it at once, and only once until the phone was charged. */
  async battery() {
    const since = Date.now();
    await sh('dumpsys battery unplug; dumpsys battery set level 14');
    result('battery at 14 %: the server knows after', await heartbeat(since, (c) => c.body.battery?.pct === 14), 330, ' s');
    await sh('dumpsys battery set level 13');
    await sleep(75_000);
    say(`signs of life since then: ${(await calls('/device/heartbeat', since)).map((c) => `${clock(Date.parse(c.at))} ${c.body.battery?.pct} %`).join(', ')}`);
    await showNotes(since);
    await sh('dumpsys battery reset; dumpsys battery unplug');
  },

  /** Opening the lock is a sign of the person, a lit screen is none. Somebody waits for one, so each is told at once. */
  async unlock() {
    await mock('config', { inactivity: { enabled: true }, question: true });
    const hadNone = (await sh('locksettings get-disabled')).trim() === 'true';
    await sh(`locksettings set-pin ${PIN}`);
    await lock();
    await nobody('another app claims that the phone was unlocked', 3000, async () => {
      const answer = await sh('am broadcast -a android.intent.action.USER_PRESENT 2>&1');
      say(answer.split('\n').find((line) => /denial/i.test(line))?.trim() ?? 'Android lets it');
    });
    await nobody('the screen goes on', 6000, wake);
    result('… and shows the lock screen', await isLocked());
    await somebody('the code opens the lock', 20, () => sh(`input keyevent WAKEUP; sleep 1; wm dismiss-keyguard; sleep 3; input text ${PIN}; sleep 1; input keyevent ENTER`));
    result('… and it is open', !(await isLocked()));
    await sh(`locksettings clear --old ${PIN}; locksettings set-disabled false`);

    await lock();
    await nobody('the screen goes on, with a lock that takes no code', 6000, wake);
    await somebody('it is pushed aside', 20, () => sh('input keyevent WAKEUP; sleep 3; wm dismiss-keyguard'));
    await sh(`locksettings set-disabled ${hadNone}`);
    await mock('config', { inactivity: { enabled: false }, question: false });
  },

  /** What else may light the screen or push the lock screen aside: calls, and our own question. */
  async person() {
    await mock('config', { inactivity: { enabled: true }, question: true });
    const hadNone = (await sh('locksettings get-disabled')).trim() === 'true';
    await sh('locksettings set-disabled false');

    // A phone may answer by itself, and with the sound off nothing tells that it rang.
    for (const [what, mode] of [['with the sound on', 'NORMAL'], ['with the sound off', 'SILENT']]) {
      await sh(`cmd audio set-ringer-mode ${mode}`);
      await lock();
      const sound = async () => (await sh('dumpsys audio')).match(/MODE_(?:NORMAL|RINGTONE|IN_CALL|CALL_SCREENING)/)?.[0];
      await nobody(`${what}, a call that is answered`, 15_000, async () => {
        await adb(['emu', 'gsm', 'call', '5550001']);
        await sleep(8000);
        const before = await sound();
        await sh('input keyevent CALL');
        await sleep(3000);
        say(`Android's sound: ${before} while it rings, ${await sound()} once it is answered`);
      });
      await adb(['emu', 'gsm', 'cancel', '5550001']);
    }
    await sh('cmd audio set-ringer-mode NORMAL');

    await lock();
    await nobody('our own question, loud and on the whole screen', 30_000, async () => {
      await mock('send', { template: 'checkin.ask', level: 2 });
      await sleep(8000);
      say(`in front: ${(await sh('dumpsys activity activities | grep -m1 topResumedActivity')).trim()}`);
    });
    await sh(`input keyevent HOME; locksettings set-disabled ${hadNone}`);
    await mock('config', { inactivity: { enabled: false }, question: false });
  },

  /** A phone without a lock screen, for which Android calls every light an unlocking. Only touching it tells of a person. */
  async nolock() {
    await mock('config', { inactivity: { enabled: true }, question: true });
    const before = {};
    for (const name of ['system screen_off_timeout', 'global stay_on_while_plugged_in']) before[name] = await sh(`settings get ${name}`);
    await sh('settings put system screen_off_timeout 30000; settings put global stay_on_while_plugged_in 0');
    const hadNone = (await sh('locksettings get-disabled')).trim() === 'true';
    // A lock screen that is there now stays until it was opened once more.
    await sh('locksettings set-disabled true; input keyevent WAKEUP; sleep 1; wm dismiss-keyguard; sleep 2; input keyevent HOME');
    await lock();
    await nobody('no lock at all, the screen goes on and dark again', 40_000, wake);
    const kind = await somebody('no lock at all, and somebody goes on touching it', 200, async () => {
      await wake();
      for (const since = Date.now(); Date.now() - since < 185_000 && !(await signs(since)).length; await sleep(4000)) {
        await sh('input swipe 500 900 500 700 200');
      }
      say(`the screen: ${(await sh('dumpsys power')).match(/mWakefulness=\w+/)?.[0]}, a lock screen: ${await isLocked() ? 'yes' : 'no'}`);
    });
    result('… and not because they touch our own app', kind === 'unlock');
    for (const [name, value] of Object.entries(before)) await sh(value === 'null' ? `settings delete ${name}` : `settings put ${name} ${value}`);
    await sh(`input keyevent HOME; locksettings set-disabled ${hadNone}`);
    await mock('config', { inactivity: { enabled: false }, question: false });
  },

  /** A phone that moves counts only when somebody walks with it: first in a car, and then on foot from there. */
  async carried(parts = ['car', 'foot']) {
    await mock('config', { inactivity: { enabled: true }, question: true });
    await settle();
    let since = Date.now();
    const signs = async () => (await calls('/device/activity', since)).map((c) => c.body.kind);
    const said = (words) => until(async () => (await noted(since, words)).length > 0, 60_000, 1000);
    let there = HOME;
    if (parts.includes('car')) {
      // Only somebody who is on the move for more than a minute is asked about.
      there = [HOME[0] + 0.036, HOME[1]];
      await leave(there, 20);
      result('driven about by a car: the phone has listened for steps', await said(/nobody walks with it/));
      result('… and calls it nobody', !(await signs()).length);
      await showNotes(since);
    }
    if (parts.includes('foot')) {
      since = Date.now();
      // It listens again after four minutes.
      const walk = go([there[0] + 0.0065, there[1]], 2.4);
      await Promise.all([walk, playSteps(300_000)]);
      result('on foot from there: somebody walks with it', await said(/somebody walks with it/));
      result('… and that is a sign of the person', (await signs()).includes('motion'));
      await showNotes(since);
    }
    await mock('config', { inactivity: { enabled: false }, question: false });
    await putHome();
  },

  /** Half of it, for a short turn. */
  driven: () => steps.carried(['car']),

  /** The permission is taken away and given back in the settings of Android, and nobody opens the app. */
  async givenback() {
    const all = ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION'];
    await sh('input keyevent HOME');
    await screenOff();
    let since = Date.now();
    for (const name of all.toReversed()) await permission(name, false);
    result('taken away: the server knows after', await serverTold(since, { location: 'missing' }), 60, ' s');
    await sleep(5000);
    since = Date.now();
    for (const name of all) await permission(name, true);
    result('given back, nobody opens the app: a position after',
      await position(since, (p) => p.accuracy < 50, 420_000).then((p) => p && (p.came - since) / 1000), 360, ' s');
    result('… the server knows after', await serverTold(since, { location: 'ok', backgroundLocation: 'ok' }, 60_000), 360, ' s');
    say(`the notification: ${await shown()}`);
    await showNotes(since);
  },

  /** Somebody switches the phone off. The last step of a turn, because after it there is no phone any more. */
  async goodbye() {
    const since = Date.now();
    await sh('svc power shutdown');
    const word = await until(async () => (await calls('/device/power-off', since))[0], 40_000);
    result('switched off: the server knows after', word && (Date.parse(word.at) - since) / 1000, 20, ' s');
    say(`it says ${JSON.stringify(word?.body)}`);
  },

  /** What a phone at rest costs, with this plugin and without it. */
  async idle() {
    for (const [name, words, config] of [
      ['idle-with', 'at rest', {}],
      ['idle-without', 'the same without a licence, so only the core works', { off: true, tracking: { enabled: false }, geofences: [] }],
    ]) {
      await mock('config', config);
      await screenOff();
      await sleep(20_000);
      const since = Date.now();
      await sh('dumpsys batterystats --reset');
      await sleep(300_000);
      await count(name);
      say(`five minutes ${words}: ${(await calls('/device', since)).map((c) => c.path.split('/').at(-1)).join(', ') || 'no call'}`);
      await showNotes(since);
    }
  },

  /** Puts the phone back in order for the next one. */
  async tidy() {
    // In case the step with the lock was ended in the middle.
    await sh(`locksettings clear --old ${PIN}`);
    await screenOn();
    await airplane(false);
    await sh('svc wifi enable; svc data enable; settings put global low_power 0; cmd location set-location-enabled true');
    await sh('dumpsys deviceidle unforce; dumpsys battery reset; cmd statusbar collapse; pm enable com.google.android.gms');
    await adb(['emu', 'sensor', 'set', 'acceleration', '0:0:9.81']);
    for (const name of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']) await permission(name, true);
    await open('harness/clear');
    await sh('input keyevent HOME');
  },
};

/** The signs of the person that have arrived since then. */
const signs = async (since) => (await calls('/device/activity', since)).filter((c) => Date.parse(c.body.at) >= since - 1000);

/** Nobody touches the phone while [happens]. */
const nobody = async (what, ms, happens) => {
  const since = Date.now();
  await happens();
  await sleep(ms);
  const seen = await signs(since);
  result(`${what}: nobody${seen.length ? `, but it says ${seen.map((c) => c.body.kind)}` : ''}`, !seen.length);
};

/** Somebody does [happens], and [most] seconds later that is known. */
const somebody = async (what, most, happens) => {
  // The core tells two signs only 20 seconds apart.
  await sleep(21_000);
  const since = Date.now();
  await happens();
  const [sign] = (await until(async () => (await signs(since)).length && signs(since), most * 1000, 500)) || [];
  result(`${what}: a person after`, sign && (Date.parse(sign.at) - since) / 1000, most, ' s');
  if (sign) say(`the phone calls it "${sign.body.kind}"`);
  return sign?.body.kind;
};

/** The button at the side: only after that the lock screen comes at once. After any other dark screen it takes its time. */
async function lock() {
  if (/mWakefulness=Awake/.test(await sh('dumpsys power'))) await sh('input keyevent POWER');
  await sleep(7000);
}
const isLocked = async () => /isKeyguardShowing=true/.test(await sh('dumpsys window'));
const wake = () => sh('input keyevent WAKEUP');

/** Lets the virtual accelerometer feel steps, as well as one can from outside: the heel, and then the body going up. */
async function playSteps(ms) {
  const step = [6, 0.5, -2, -2.5, -1.5, -0.5];
  const begun = Date.now();
  for (let i = 0; Date.now() - begun < ms; i++) {
    adb(['emu', 'sensor', 'set', 'acceleration', `0:0:${(9.81 + step[i % step.length]).toFixed(2)}`]);
    await sleep(Math.max(0, begun + (i + 1) * 115 - Date.now()));
  }
  await sleep(500);
  await adb(['emu', 'sensor', 'set', 'acceleration', '0:0:9.81']);
}

/** Somebody left [place] at [left]: when did the phone notice, and when did the server know? */
async function seeLeaving(what, left, place) {
  const first = (await arrived(left)).toSorted((a, b) => a.recorded - b.recorded).find((p) => p.recorded >= left && p.motion !== 'still');
  result(`${what}: noticed after`, first ? (first.recorded - left) / 1000 : null, 200, ' s');
  if (first) say(`${metres(where(first.recorded).at, place).toFixed(0)} m away by then, at the server ${((first.came - first.recorded) / 1000).toFixed(0)} s later`);
}

/** After how many seconds the phone was seen standing at [place], or, which takes longer, resting there. */
function stoodAfter(points, since, until, place, isRest) {
  const still = points.find((p) => p.recorded >= since && p.recorded <= until && p.motion === 'still' &&
    (!isRest || p.source === 'still') && metres(p.spot, place) < 60);
  return still ? (still.recorded - since) / 1000 : null;
}

const waitForRest = (since, place) =>
  until(async () => stoodAfter(await arrived(since), since, Infinity, place, true), 480_000, 2000);

/** With [isShort] it goes on before the phone may take it for a resting place. */
function seeStaying(what, points, since, until, place, isShort = false) {
  result(`${what}: seen standing after`, stoodAfter(points, since, until, place, false), 130, ' s');
  if (!isShort) result('… and resting after', stoodAfter(points, since, until, place, true), 480, ' s');
}

const longest = (times) => times.length < 2 ? null : Math.max(...times.slice(1).map((t, i) => t - times[i])) / 1000;

/** After how many seconds a sign of life came that [isRight]. */
const heartbeat = (since, isRight = () => true) =>
  until(async () => (await calls('/device/heartbeat', since)).find(isRight), 360_000, 1000).then((c) => c && (Date.parse(c.at) - since) / 1000);

// ------------------------------------------------------------------------------------------------ all together

if (apk === 'steps' || !wanted.length || wanted.some((s) => !steps[s])) {
  console.log(`steps: ${Object.keys(steps).join(' ')}`);
  process.exit(apk === 'steps' ? 0 : 1);
}
let failed = false;
try {
  await startServer();
  for (const step of wanted) {
    say(`--- ${step}`);
    await steps[step]();
  }
} catch (e) {
  failed = true;
  console.log(e);
} finally {
  if (wanted.includes('setup')) await keepLog().catch((e) => console.log(e));
  server?.kill();
}
const bad = results.filter((r) => !r.good);
console.log(`\n${results.length - bad.length} of ${results.length} as expected${bad.map((r) => `\n  FAIL ${r.what}: ${r.text}`).join('')}`);
process.exit(failed || bad.length ? 1 : 0);
