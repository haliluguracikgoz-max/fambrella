// A phone without its screens: what the native plugins do with the device token, also while the app is closed.

import { createHash, randomUUID } from 'node:crypto';
import { Refused } from './app.mjs';
import { distance } from './geo.mjs';
import { Inbox, keep } from './inbox.mjs';
import { Link } from './link.mjs';
import { NoAnswer } from './net.mjs';
import { iso, ms, sleep } from './time.mjs';

const GUARDS = [
  'notifications', 'location', 'backgroundLocation', 'exactAlarm', 'fullScreen', 'silentOverride', 'battery', 'sms', 'unused',
];

/** What the person presses goes out even while the protection is stopped, and once a day the configuration comes in. */
const EVEN_STOPPED = /^\/device\/(pause|sos|actions|ok|checkins|config)\b/;

/** All that may arrive on a phone while somebody next to it must not notice the silent SOS. */
const UNNOTICED = ['config.changed', 'live.start', 'live.end', 'sos.reach', 'cancel'];

/** What holds on a phone that has just signed in and does not have its configuration yet: an SOS works at once. */
const UNCONFIGURED = {
  owner: { displayName: '' }, tracking: { movingIntervalSec: 45, movingDistanceM: 75 },
  sos: { serverTimeoutMs: 8000, smsRecipients: [], silentSmsRecipients: [] },
};

const button = (label, token, id) => token && { id, label, kind: 'server', token };
const dial = (label, phone) => phone && { label, kind: 'dial', phone };

/** The buttons a full-screen card draws by itself, next to those in `notify.actions`. */
const CARD = {
  'siren.start': ({ answerToken }) => [button('Buradayım', answerToken)],
  'sos.start': ({ comingToken, seenToken, phone }) => [button('Geliyorum', comingToken), button('Gördüm', seenToken), dial('Ara', phone)],
  'checkin.ask': ({ okToken, helpToken }) => [button('İyiyim', okToken), button('Yardım lazım', helpToken, 'help')],
  'timer.due': ({ okToken }) => [button('İyiyim', okToken)],
  'timer.alert': ({ phone }) => [dial('Ara', phone)],
};

/**
 * The id of the SOS that takes over from a "Yardım lazım" nobody answered. It is made from the button's token, so that the
 * server knows the pair when it had taken the button and only the answer was lost.
 */
export function sosOfHelp(token) {
  const id = createHash('sha256').update(`help:${token}`).digest().subarray(0, 16);
  id[6] = (id[6] & 0x0f) | 0x80; // a UUID of version 8
  id[8] = (id[8] & 0x3f) | 0x80;
  return id.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export class Phone {
  on = false;
  stopped = false; //             the person stopped the protection
  config = null;
  skew = 0; //                    how wrong its clock is, in ms
  battery = { pct: 80, charging: false };
  ringer = 'normal'; //           'normal', 'vibrate', 'silent' or 'total_silence'
  guards = Object.fromEntries(GUARDS.map((guard) => [guard, 'ok']));
  place = null; //                where it really is: { lat, lng, accuracy, motion, speed, heading }
  live = null; //                 { until, intervalSec } while somebody watches
  siren = null; //                what is ringing
  emergency = null; //            the SOS started here
  deaf = false; //                gets envelopes but confirms nothing
  geofencing = true;

  envelopes = new Inbox(); //     each envelope once
  deliveries = []; //             every delivery, also repeated ones
  said = []; //                   every position it has told of, once, however often it was sent
  rang = new Inbox(); //          reminders, each time they ring
  shown = new Map(); //           tag → envelope: the notifications on the lock screen
  alarms = new Inbox(); //        what sounded above silent mode and filled the screen
  betrayals = []; //              what the server should not have sent during a silent SOS
  sms = []; //                    { at, name, to, text }
  dialled = [];
  opened = [];
  calls = []; //                  { at, method, path, body, status, answer }
  refusals = []; //               calls the phone made by itself that the server did not accept
  signedOut = false;
  smsAfter = { notRinging: '20 s', noReaction: '3 min' }; // of an SOS, see "When the phone sends SMS"

  #ahead = 0; //                  what it learned about its own clock
  #known = new Set();
  #queues = new Map();
  #points = [];
  #sending = null;
  #fetching = null;
  #newest = 0;
  #lastSign = 0;
  #lastActivity;
  #lastReport = null;
  #inside = new Set();
  #held = []; //                  held back while a silent SOS runs
  #reminded = new Map();
  #pace = null;
  #lastFetch = 0;
  #lastSos = null;
  #gone = false;

  constructor({ world, api, network, deviceId, deviceToken, patience = 1 }) {
    Object.assign(this, { world, api, network, deviceId, token: deviceToken, patience });
    this.timezone = world.zone;
    this.#lastActivity = world.now();
    this.link = new Link({
      api, network, token: deviceToken, patience,
      greeting: () => ({
        configVersion: this.config?.version ?? 0, timezone: this.timezone, battery: this.battery, protection: this.#protection(),
      }),
      onWelcome: (frame) => {
        this.#setClock(frame.serverTime);
        this.#heard(frame);
        this.#flush();
      },
      onEnvelope: (envelope) => this.#receive(envelope, 'link'),
      onRevoked: () => this.#revoked(),
      onFailure: () => this.#fetchEnvelopes(),
    });
  }

  // ------------------------------------------------------------------------------------------------ power, network, clock

  switchOn() {
    this.on = true;
    this.world.phones.add(this);
    this.link.open();
    this.#quietly(this.fetchConfig());
    return this;
  }

  /** Switched off properly, with a last word to the server. `lastWords: false` is a battery that died. */
  async switchOff({ lastWords = true } = {}) {
    if (lastWords) await this.deliver('POST', '/device/power-off', { at: this.iso(), battery: this.battery });
    this.on = false;
    this.#goLive(null);
    if (lastWords) this.link.close();
    else this.link.abandon();
  }

  /** "Korumayı durdur": from here on it says nothing by itself until the person switches it on again. */
  async pause() {
    this.stopped = true;
    this.#goLive(null);
    this.link.close(); // so this one goes over HTTP
    await this.deliver('POST', '/device/pause', { at: this.iso(), paused: true });
  }

  async resume() {
    this.stopped = false;
    await this.deliver('POST', '/device/pause', { at: this.iso(), paused: false });
    this.link.open();
  }

  /** An SOS only interrupts it. */
  get paused() {
    return this.stopped && !this.emergency;
  }

  /** The end of the simulation for this phone. */
  dispose() {
    this.on = false;
    this.#gone = true;
    this.#held = [];
    this.stopped = false;
    this.#over();
    this.#goLive(null);
    this.link.dispose();
    this.world.phones.delete(this);
  }

  /** The time as this phone knows it, corrected by what the server said. */
  now() {
    return this.world.now() + this.skew + this.#ahead;
  }

  iso(ago = 0) {
    return iso(this.now() - ms(ago));
  }

  #setClock(serverTime) {
    this.world.heard(Date.parse(serverTime));
    this.#ahead = -this.skew;
  }

  /** What happens by itself as time goes by: reminders, SMS, a sign of life every 15 minutes. */
  async tick() {
    if (!this.on || this.signedOut) return;
    this.#remind();
    this.#sendDueSms();
    if (this.live && this.now() >= Date.parse(this.live.until)) this.#goLive(null);
    if (this.paused) {
      if (this.now() - this.#lastFetch >= ms('1 d')) await this.#quietly(this.fetchConfig());
    } else if (this.now() - this.#lastSign >= ms('14.5 min')) await this.#quietly(this.heartbeat());
  }

  // ------------------------------------------------------------------------------------------------ calls

  /** One try, over the link when it is open, otherwise over HTTP. */
  async ask(method, path, body) {
    const http = async () => {
      const answer = await this.network.request(`${this.api}/v1${path}`, {
        method,
        body: body && JSON.stringify(body),
        headers: { authorization: `Device ${this.token}`, ...(body && { 'content-type': 'application/json' }) },
      });
      for (const envelope of answer.body?.envelopes ?? []) this.#receive(envelope, 'http');
      return answer;
    };
    const link = () => this.link.call(method, path, body);
    const answer = this.link.ready ? await this.network.carry(link, http) : await this.network.carry(http);
    keep(this.calls, { at: this.iso(), method, path, body, status: answer.status, answer: answer.body });
    if (answer.status === 401 && answer.body?.error) this.#revoked(); // the sign-in page of a hotel is no refusal
    return answer;
  }

  /** What must not be lost: tried again until there is an answer or the phone gives it up, in the order in which it happened. */
  deliver(method, path, body, { key = path, giveUp } = {}) {
    const done = (this.#queues.get(key) ?? Promise.resolve()).then(() => this.#insist(method, path, body, giveUp));
    this.#queues.set(key, done.catch(() => {}));
    return done;
  }

  /** Everything the phone wanted to tell the server has arrived. */
  async settled() {
    await Promise.all([...this.#queues.values(), this.#sending, this.#fetching]);
  }

  async #insist(method, path, body, giveUp) {
    for (let tries = 0; ; tries++) {
      while (!this.on || !this.network.online || (this.paused && !EVEN_STOPPED.test(path))) {
        if (this.#gone) throw new NoAnswer('this phone is gone');
        if (giveUp?.aborted) break;
        await sleep('50 ms');
      }
      if (giveUp?.aborted) throw new NoAnswer('given up');
      try {
        const answer = await this.ask(method, path, body);
        if (answer.status < 400) return answer.body;
        if (answer.status < 500 && answer.body?.error?.code) throw new Refused(`${method} ${path}`, answer);
      } catch (error) {
        if (!(error instanceof NoAnswer)) throw error;
      }
      if (this.signedOut) throw new NoAnswer('signed out');
      await sleep(Math.min(300 * 2 ** tries, 5000) * this.patience);
    }
  }

  /**
   * For what the phone does by itself: nobody waits for it, so a refusal is only noted. That it is signed out is news and
   * no refusal, and this is one way to learn it.
   */
  #quietly(call) {
    return call.catch((error) => {
      if (!(error instanceof NoAnswer || this.signedOut)) this.refusals.push(error.message);
    });
  }

  // ------------------------------------------------------------------------------------------------ configuration

  fetchConfig() {
    this.#fetching ??= (async () => {
      let stuck = 0;
      do {
        const before = this.config?.version;
        this.config = await this.deliver('GET', '/device/config');
        this.#setClock(this.config.serverTime);
        this.#lastFetch = this.now();
        stuck = this.config.version === before ? stuck + 1 : 0;
        if (stuck > 5) throw new Error(`Version ${this.#newest} was announced, but the configuration stays at ${before}`);
      } while (this.config.version < this.#newest);
      const { tracking, sos } = this.config;
      this.#goLive(tracking.live);
      if (this.emergency?.id === sos.activeId) this.emergency.known = true;
      else if (this.emergency?.known) this.#over(); // somebody else has ended it
    })().finally(() => (this.#fetching = null));
    return this.#fetching;
  }

  /** Waits until the configuration on the phone is like this. */
  async configured(fits, { within = '5 s', what = 'a fitting configuration' } = {}) {
    const end = Date.now() + ms(within);
    while (!(this.config && fits(this.config))) {
      if (Date.now() > end) throw new Error(`${what} did not reach the phone within ${ms(within) / 1000} s`);
      await sleep(50);
    }
    return this.config;
  }

  /** What every answer to a sign of life says along the way. */
  #heard({ configVersion, live }) {
    if (configVersion > (this.config?.version ?? 0)) {
      this.#newest = Math.max(this.#newest, configVersion);
      this.#quietly(this.fetchConfig());
    }
    if (live !== undefined) this.#goLive(live);
  }

  // ------------------------------------------------------------------------------------------------ what arrives

  #receive(envelope, via) {
    if (!this.on) return;
    keep(this.deliveries, { at: this.now(), via, id: envelope.id, type: envelope.type });
    if (this.deaf) return;
    this.receipt(envelope, 'delivered');
    if (this.#known.has(envelope.id)) return;
    this.#known.add(envelope.id);
    if (envelope.expiresAt && Date.parse(envelope.expiresAt) <= this.now()) return;
    this.#react(envelope);
    this.envelopes.add(envelope);
  }

  #react(envelope) {
    const { type, data, notify } = envelope;
    if (type === 'config.changed') {
      this.#heard({ configVersion: data.version });
    } else if (type === 'live.start') {
      this.#goLive(data);
    } else if (type === 'live.end') {
      this.#goLive(null);
    } else if (type === 'cancel') {
      this.shown.delete(data.tag);
      if (this.siren?.notify?.tag === data.tag) this.siren = null; // answered on another device
    } else if (type === 'siren.stop') {
      if (this.siren?.data.sirenId === data.sirenId) this.siren = null;
    } else if (type === 'sos.reach') {
      if (this.emergency?.id === data.sosId) this.emergency.reach = data;
    } else if (type === 'sos.end' && this.emergency?.id === data.sosId) {
      this.#over();
    }
    if (this.silent && this.emergency.told && (notify || !UNNOTICED.includes(type))) this.betrayals.push(envelope);
    if (!notify && type !== 'siren.start' && type !== 'sos.start') return;
    if (this.silent) this.#held.push(envelope);
    else this.#show(envelope);
  }

  #show(envelope) {
    const { type, data, notify } = envelope;
    if (notify) this.shown.set(notify.tag ?? envelope.id, envelope);
    if (envelope.priority !== 'critical' || data.quiet) return this.receipt(envelope, 'shown');
    if (!this.#canRing()) return this.receipt(envelope, 'failed');
    if (type === 'siren.start') this.siren = envelope;
    this.alarms.add(envelope);
    this.receipt(envelope, 'ringing');
  }

  /** Silent mode and "do not disturb" are no obstacle, "total silence" and a missing permission are. */
  #canRing() {
    const { notifications, silentOverride } = this.#protection();
    return notifications === 'ok' && silentOverride === 'ok';
  }

  #protection() {
    return this.ringer === 'total_silence' ? { ...this.guards, silentOverride: 'missing' } : this.guards;
  }

  receipt(envelope, state) {
    const item = { id: envelope.id, state, at: this.iso() };
    if (this.link.ready) this.link.receipts([item]);
    if (!this.link.ready || this.network.twice) this.#quietly(this.deliver('POST', '/device/receipts', { items: [item] }));
  }

  async #fetchEnvelopes() {
    if (!this.network.online) return;
    const { status, body } = await this.ask('GET', '/device/envelopes').catch(() => ({}));
    if (status === 200) for (const envelope of body.items) this.#receive(envelope, 'http');
  }

  #revoked() {
    if (this.signedOut) return;
    this.signedOut = true;
    this.#goLive(null);
    this.link.close();
    if (this.emergency) this.#textSos(this.emergency); // it goes on without the internet
  }

  // ------------------------------------------------------------------------------------------------ the person's hands

  /** What stands on the buttons of a notification, a reminder or a full-screen card. */
  buttons(on) {
    return [...((on.notify ?? on.reminder)?.actions ?? []), ...(CARD[on.type]?.(on.data) ?? []).filter(Boolean)];
  }

  /** Presses a button by the word on it. */
  async press(on, label, input) {
    const buttons = this.buttons(on);
    const pressed = buttons.find((one) => one.label === label);
    if (!pressed) throw new Error(`No "${label}" on ${on.type}, only ${buttons.map((one) => one.label).join(', ') || 'nothing'}`);
    if (pressed.kind === 'dial') return void this.dialled.push(pressed.phone);
    if (pressed.kind === 'link') return void this.opened.push(pressed.link);
    if (pressed.kind === 'snooze') return void this.#reminded.set(on.reminder.id, this.now() + ms(`${pressed.minutes} min`));
    if (on.reminder) {
      this.#reminded.set(on.reminder.id, Infinity);
      if (on.reminder.tag) this.reminderDone(on.reminder.tag);
    }
    if (on === this.siren) this.siren = null;
    const call = { token: pressed.token, at: this.iso(), ...(input !== undefined && { input }) };
    return pressed.id === 'help' ? this.#helpOrSos(call) : this.deliver('POST', '/device/actions', call);
  }

  /**
   * "Yardım lazım" never waits in silence: without an answer, or when the question is over, it becomes an SOS, which can
   * also go out as an SMS.
   */
  async #helpOrSos(call) {
    const button = new AbortController();
    const late = setTimeout(() => button.abort(), this.#settings.sos.serverTimeoutMs);
    const lost = new Promise((_, failed) => button.signal.addEventListener('abort', () => failed(new NoAnswer('too late'))));
    try {
      return await Promise.race([this.deliver('POST', '/device/actions', call, { giveUp: button.signal }), lost]);
    } catch {
      return await this.sos({ id: sosOfHelp(call.token) });
    } finally {
      clearTimeout(late);
    }
  }

  /** "Buradayım" on the siren card: a receipt and the button at once, which is one answer. */
  async answerSiren() {
    const siren = this.siren;
    this.receipt(siren, 'answered');
    await this.press(siren, 'Buradayım');
  }

  /** Unlocks it, takes steps, uses the app. */
  async use(kind = 'unlock') {
    this.#lastActivity = this.now();
    if (this.paused) return;
    await this.deliver('POST', '/device/activity', { at: this.iso(), kind });
  }

  async ok() {
    await this.deliver('POST', '/device/ok', { at: this.iso() });
  }

  async askHowAreYou(...memberIds) {
    return (await this.deliver('POST', '/device/checkins', { id: randomUUID(), memberIds })).items;
  }

  // ------------------------------------------------------------------------------------------------ signs of life, position

  /** The past is of no interest here, so without a network there is nothing to send later. */
  async heartbeat() {
    if (this.paused || !this.network.online) return;
    this.#lastSign = this.now();
    const answer = await this.deliver('POST', '/device/heartbeat', {
      at: this.iso(), timezone: this.timezone, battery: this.battery, lastActivityAt: iso(this.#lastActivity),
      ringer: this.ringer, protection: this.#protection(), configVersion: this.config?.version ?? 0,
    });
    this.#heard(answer);
  }

  async batteryAt(pct, { charging = false } = {}) {
    this.battery = { pct, charging };
    await this.heartbeat();
  }

  /** Is somewhere else now, without telling anybody yet. */
  put({ lat, lng }, { motion = 'still', speed = null, heading = null, accuracy = 8 } = {}) {
    this.place = { lat, lng, accuracy, speed, heading, altitude: null, motion };
  }

  /** Is somewhere else now. The phone notices, reports it and crosses the fences around places. */
  async goTo(spot, how) {
    this.put(spot, how);
    await Promise.all([this.report(), this.#fences()]);
  }

  /** One position to the server, if this phone reports at all. */
  async report({ source, at, anyway = false } = {}) {
    const allowed = !this.paused && (this.config?.tracking.enabled || this.live || this.emergency);
    if (!this.place || !(allowed || anyway)) return;
    const reason = this.emergency ? 'sos' : this.live ? 'live' : this.place.motion === 'still' ? 'still' : 'moving';
    // The server sets the clock of the phone by some milliseconds now and then, but a later position is never older.
    at ??= iso(Math.max(this.now(), (this.#lastReport?.at ?? 0) + 1));
    this.#lastReport = { ...this.place, at: Date.parse(at) };
    this.#points.push({ at, ...this.place, source: source ?? reason, mock: false });
    keep(this.said, { at: Date.parse(at), ...this.place });
    await this.#flush();
  }

  /** While it is carried around: reports every 45 seconds or 75 metres, as the configuration says. At rest it is quiet. */
  async carry(spot, how) {
    this.put(spot, how);
    const { movingIntervalSec, movingDistanceM } = this.#settings.tracking;
    const last = this.#lastReport;
    const rests = last?.motion === 'still' && this.place.motion === 'still';
    const due = !last || distance(last, spot) >= movingDistanceM || (!rests && this.now() - last.at >= movingIntervalSec * 1000);
    if (due) await Promise.all([this.report(), this.#fences()]);
  }

  /** The points wait on the phone until there is a network. */
  #flush() {
    if (!this.network.online) return;
    this.#sending ??= (async () => {
      while (this.#points.length) {
        const points = this.#points.slice(0, 200);
        const answer = await this.deliver('POST', '/device/locations', { points, battery: this.battery });
        this.#points.splice(0, points.length);
        this.#lastSign = this.now();
        this.#heard(answer);
      }
    })().finally(() => (this.#sending = null));
    return this.#quietly(this.#sending);
  }

  async #fences() {
    if (!this.geofencing || this.paused) return;
    const events = [];
    for (const { placeId, lat, lng, radiusM } of this.config?.geofences ?? []) {
      const inside = distance(this.place, { lat, lng }) <= radiusM;
      if (inside === this.#inside.has(placeId)) continue;
      if (inside) this.#inside.add(placeId);
      else this.#inside.delete(placeId);
      events.push({ placeId, kind: inside ? 'enter' : 'exit', at: this.iso(), point: this.#point('geofence') });
    }
    if (!events.length) return;
    const told = this.#quietly(this.deliver('POST', '/device/geofence', { events }));
    if (this.network.online) await told;
  }

  #point(source) {
    if (!this.place) return this.place;
    const at = this.iso();
    keep(this.said, { at: Date.parse(at), ...this.place });
    return { at, ...this.place, source, mock: false };
  }

  #goLive(live) {
    if (live && this.live?.intervalSec === live.intervalSec) return void (this.live = live);
    clearInterval(this.#pace);
    this.live = live;
    if (!live || !this.on) return;
    this.report();
    this.#pace = setInterval(() => this.report(), live.intervalSec * 1000);
  }

  // ------------------------------------------------------------------------------------------------ reminders

  /** Rings what is due, with or without internet. */
  #remind() {
    for (const reminder of this.config?.reminders ?? []) {
      const due = this.#reminded.get(reminder.id) ?? Date.parse(reminder.at);
      if (this.now() < due || this.now() >= Date.parse(reminder.expiresAt) || this.silent) continue;
      const again = reminder.repeatEveryMin ? this.now() + ms(`${reminder.repeatEveryMin} min`) : Infinity;
      this.#reminded.set(reminder.id, reminder.repeatUntil && again > Date.parse(reminder.repeatUntil) ? Infinity : again);
      this.rang.add({ type: reminder.kind, at: this.now(), reminder });
    }
  }

  /** Answered here or in the app: whatever has the same tag is quiet from now on, also without internet. */
  reminderDone(tag) {
    for (const reminder of this.config?.reminders ?? []) if (reminder.tag === tag) this.#reminded.set(reminder.id, Infinity);
  }

  // ------------------------------------------------------------------------------------------------ SOS

  get #settings() {
    return this.config ?? UNCONFIGURED;
  }

  get silent() {
    return this.emergency?.kind === 'silent';
  }

  /** The button was held. Comes back when the server knows, or when the SMS have been sent instead. */
  async sos({ id = randomUUID(), kind = 'sos', note = null } = {}) {
    const sos = { id, kind, note, at: this.iso(), told: null, reach: null, texted: new Set() };
    sos.watch = setInterval(() => this.#sendDueSms(), 200);
    clearInterval(this.emergency?.watch);
    this.emergency = sos;
    if (this.stopped) this.link.open(); // for as long as it lasts
    await new Promise((done, failed) => {
      const late = setTimeout(() => this.#textSos(sos).then(done), this.#settings.sos.serverTimeoutMs);
      this.#tellSos(sos).then(() => done(clearTimeout(late)), (refused) => this.#textSos(sos).then(() => failed(refused)));
    });
    return sos;
  }

  /** The silent one becomes loud. */
  async makeLoud() {
    this.emergency.kind = 'sos';
    this.#release();
    await this.#tellSos(this.emergency);
  }

  async safe(reason = 'safe') {
    const { id } = this.emergency;
    this.#over();
    await this.deliver('POST', `/device/sos/${id}/end`, { reason }, { key: '/device/sos' });
  }

  /** "Yanlışlıkla bastım" up to ten minutes after "Güvendeyim". */
  async mistake() {
    await this.deliver('POST', `/device/sos/${this.#lastSos}/end`, { reason: 'mistake' }, { key: '/device/sos' });
  }

  #over() {
    if (!this.emergency) return;
    clearInterval(this.emergency.watch);
    this.#lastSos = this.emergency.id;
    this.emergency = null;
    this.#release();
    if (!this.stopped) return;
    this.#goLive(null);
    this.link.close();
  }

  /** Nobody needs to be careful any more: what was held back shows itself now. */
  #release() {
    for (const envelope of this.#held.splice(0)) this.#show(envelope);
  }

  async #tellSos(sos) {
    const { items } = await this.deliver('POST', '/device/sos', {
      id: sos.id, kind: sos.kind, at: sos.at, point: this.#point('sos'), note: sos.note, smsSentTo: [...sos.texted],
    });
    sos.told = items;
    sos.id = items[0]?.id ?? sos.id; // one that was already running keeps its id
    if (items.every(({ responses }) => !responses.length)) await this.#textSos(sos);
  }

  /** An SMS to everybody who may know and has not had one yet. Then the server learns who got one. */
  async #textSos(sos, only = () => true) {
    const { sos: { smsRecipients, silentSmsRecipients }, owner: { displayName } } = this.#settings;
    const open = (sos.kind === 'silent' ? silentSmsRecipients : smsRecipients)
      .filter(({ phone }) => !sos.texted.has(phone) && only(phone));
    if (!open.length) return;
    const where = this.place ? `https://www.google.com/maps?q=${this.place.lat.toFixed(5)},${this.place.lng.toFixed(5)}` : '';
    for (const { name, phone } of open) {
      sos.texted.add(phone);
      this.sms.push({ at: this.now(), name, to: phone, text: `SOS: ${displayName}, ${iso(this.now())} ${where}`.trim() });
    }
    this.#quietly(this.#tellSos(sos));
  }

  /**
   * Twenty seconds after the start: everybody if nobody was reached, otherwise those who were not, unless it is silent.
   * When only the first good news has arrived, also those of the family of whom nobody has spoken.
   * Three minutes after the start: everybody if nobody has reacted, because a phone that rings unheard is no help.
   * Never whoever is close to a silent one: an SMS rings and shows the name next to the danger.
   */
  #sendDueSms() {
    const sos = this.emergency;
    if (!sos) return;
    const { reached = [], unreached = [], seen = [], coming = [], quiet = [], complete = true } = sos.reach ?? {};
    const family = this.config?.summary?.members ?? []; // nobody any more after the last family is gone, and it goes on
    const closeBy = sos.kind === 'silent' ? family.filter(({ memberId }) => quiet.includes(memberId)) : [];
    const isFar = (number) => !closeBy.some(({ phone }) => phone === number);
    const knowing = [...reached, ...seen, ...coming];
    const goneBy = this.now() - Date.parse(sos.at);
    if (goneBy >= ms(this.smsAfter.noReaction) && !seen.length && !coming.length) this.#textSos(sos, isFar);
    if (goneBy < ms(this.smsAfter.notRinging)) return;
    if (!knowing.length) return void this.#textSos(sos, isFar);
    if (sos.kind === 'silent') return;
    const known = family.filter(({ memberId }) => knowing.includes(memberId));
    this.#textSos(sos, (number) => complete
      ? unreached.some(({ phone }) => phone === number)
      : !known.some(({ phone }) => phone === number)); // of the others nothing was said
  }
}
