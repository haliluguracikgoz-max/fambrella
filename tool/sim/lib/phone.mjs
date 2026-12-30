// A phone without its screens: what the native plugins do with the device token, also while the app is closed.

import { randomUUID } from 'node:crypto';
import { Refused } from './app.mjs';
import { distance } from './geo.mjs';
import { Inbox } from './inbox.mjs';
import { Link } from './link.mjs';
import { NoAnswer } from './net.mjs';
import { iso, ms, sleep } from './time.mjs';

const GUARDS = ['notifications', 'location', 'backgroundLocation', 'exactAlarm', 'fullScreen', 'silentOverride', 'battery', 'motion', 'sms'];

/** The buttons a full-screen card draws by itself, next to those in `notify.actions`. */
const CARD = {
  'siren.start': ({ answerToken }) => [['Buradayım', answerToken]],
  'sos.start': ({ comingToken, seenToken, phone }) => [['Geliyorum', comingToken], ['Gördüm', seenToken], ['Ara', null, phone]],
  'checkin.ask': ({ okToken, helpToken }) => [['İyiyim', okToken], ['Yardım lazım', helpToken]],
  'timer.due': ({ okToken }) => [['İyiyim', okToken]],
  'timer.alert': ({ phone }) => [['Ara', null, phone]],
};

export class Phone {
  on = false;
  config = null;
  skew = 0; //                    how wrong its clock is, in ms
  battery = { pct: 80, charging: false };
  ringer = 'normal';
  guards = Object.fromEntries(GUARDS.map((guard) => [guard, 'ok']));
  place = null; //                where it really is: { lat, lng, accuracy, motion, speed, heading }
  live = null; //                 { until, intervalSec } while somebody watches
  siren = null; //                what is ringing
  emergency = null; //            the SOS started here
  deaf = false; //                gets envelopes but confirms nothing
  geofencing = true;

  envelopes = new Inbox(); //     each envelope once
  deliveries = []; //             every delivery, also repeated ones
  rang = new Inbox(); //          reminders, each time they ring
  shown = new Map(); //           tag → envelope: the notifications on the lock screen
  betrayals = []; //              what would have shown itself during a silent SOS
  sms = []; //                    { at, name, to, text }
  dialled = [];
  opened = [];
  calls = []; //                  { at, method, path, body, status, answer }
  refusals = []; //               calls the phone made by itself that the server did not accept
  signedOut = false;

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
  #reminded = new Map();
  #pace = null;
  #gone = false;

  constructor({ world, api, network, deviceId, deviceToken, patience = 1 }) {
    Object.assign(this, { world, api, network, deviceId, token: deviceToken, patience });
    this.#lastActivity = world.now();
    this.link = new Link({
      api, network, token: deviceToken, patience,
      greeting: () => ({ configVersion: this.config?.version ?? 0, battery: this.battery, protection: this.guards }),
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

  /** The end of the simulation for this phone. */
  dispose() {
    this.on = false;
    this.#gone = true;
    clearTimeout(this.emergency?.follow);
    this.#goLive(null);
    this.link.close();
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
    this.#ahead = Date.parse(serverTime) - this.world.now() - this.skew;
  }

  /** What happens by itself as time goes by: reminders, a sign of life every 15 minutes. */
  async tick() {
    if (!this.on || this.signedOut) return;
    this.#remind();
    if (this.live && this.now() >= Date.parse(this.live.until)) this.#goLive(null);
    if (this.now() - this.#lastSign >= ms('14.5 min')) await this.#quietly(this.heartbeat());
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
    this.calls.push({ at: this.iso(), method, path, body, status: answer.status, answer: answer.body });
    if (answer.status === 401) this.#revoked();
    return answer;
  }

  /** What must not be lost: tried again until there is an answer, in the order in which it happened. */
  deliver(method, path, body, { key = path } = {}) {
    const done = (this.#queues.get(key) ?? Promise.resolve()).then(() => this.#insist(method, path, body));
    this.#queues.set(key, done.catch(() => {}));
    return done;
  }

  /** Everything the phone wanted to tell the server has arrived. */
  async settled() {
    await Promise.all([...this.#queues.values(), this.#sending, this.#fetching]);
  }

  async #insist(method, path, body) {
    for (let tries = 0; ; tries++) {
      while (!this.on || !this.network.online) {
        if (this.#gone) throw new NoAnswer('this phone is gone');
        await sleep('50 ms');
      }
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

  /** For what the phone does by itself: nobody waits for it, so a refusal is only noted. */
  #quietly(call) {
    return call.catch((error) => {
      if (!(error instanceof NoAnswer)) this.refusals.push(error.message);
    });
  }

  // ------------------------------------------------------------------------------------------------ configuration

  fetchConfig() {
    this.#fetching ??= (async () => {
      for (let tries = 0; tries === 0 || this.config.version < this.#newest; tries++) {
        if (tries > 5) throw new Error(`Version ${this.#newest} was announced, but the configuration stays at ${this.config.version}`);
        this.config = await this.deliver('GET', '/device/config');
        this.#setClock(this.config.serverTime);
      }
      const { tracking, sos } = this.config;
      this.#goLive(tracking.live);
      if (this.emergency?.id === sos.activeId) this.emergency.known = true;
      else if (this.emergency?.known) this.emergency = null; // somebody else has ended it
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
    this.deliveries.push({ at: this.now(), via, id: envelope.id, type: envelope.type });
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
    } else if (type === 'siren.stop') {
      if (this.siren?.data.sirenId === data.sirenId) this.siren = null;
    } else if (type === 'sos.reach') {
      this.#reach(data);
    } else if (type === 'sos.end' && this.emergency?.id === data.sosId) {
      this.emergency = null;
    }
    if (this.silent && (notify || type === 'siren.start')) this.betrayals.push(envelope);
    if (notify) {
      this.shown.set(notify.tag ?? envelope.id, envelope);
      this.receipt(envelope, 'shown');
    }
    if (type === 'siren.start') {
      this.siren = envelope;
      this.receipt(envelope, 'ringing');
    }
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
  }

  // ------------------------------------------------------------------------------------------------ the person's hands

  /** What stands on the buttons of a notification, a reminder or a full-screen card. */
  buttons(on) {
    const actions = (on.notify ?? on.reminder)?.actions ?? [];
    const card = (CARD[on.type]?.(on.data) ?? []).filter(([, token, phone]) => token || phone);
    return [
      ...actions,
      ...card.map(([label, token, phone]) => (token ? { label, kind: 'server', token } : { label, kind: 'dial', phone })),
    ];
  }

  /** Presses a button by the word on it. */
  async press(on, label, input) {
    const buttons = this.buttons(on);
    const button = buttons.find((one) => one.label === label);
    if (!button) throw new Error(`No "${label}" on ${on.type}, only ${buttons.map((one) => one.label).join(', ') || 'nothing'}`);
    if (button.kind === 'dial') return void this.dialled.push(button.phone);
    if (button.kind === 'link') return void this.opened.push(button.link);
    if (button.kind === 'snooze') return void this.#reminded.set(on.reminder.id, this.now() + ms(`${button.minutes} min`));
    if (on.reminder) this.#reminded.set(on.reminder.id, Infinity);
    if (on === this.siren) this.siren = null;
    return this.deliver('POST', '/device/actions', { token: button.token, at: this.iso(), ...(input !== undefined && { input }) });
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
    if (!this.network.online) return;
    this.#lastSign = this.now();
    const answer = await this.deliver('POST', '/device/heartbeat', {
      at: this.iso(), battery: this.battery, lastActivityAt: iso(this.#lastActivity), ringer: this.ringer,
      protection: this.guards, configVersion: this.config?.version ?? 0,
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
  async report({ source, at = this.iso(), anyway = false } = {}) {
    const allowed = this.config?.tracking.enabled || this.live || this.emergency;
    if (!this.place || !(allowed || anyway)) return;
    const reason = this.emergency ? 'sos' : this.live ? 'live' : this.place.motion === 'still' ? 'still' : 'moving';
    this.#lastReport = { ...this.place, at: Date.parse(at) };
    this.#points.push({ at, ...this.place, source: source ?? reason, mock: false });
    await this.#flush();
  }

  /** While it is carried around: reports every 45 seconds or 75 metres, as the configuration says. */
  async carry(spot, how) {
    this.put(spot, how);
    const { movingIntervalSec, movingDistanceM } = this.config.tracking;
    const last = this.#lastReport;
    const due = !last || this.now() - last.at >= movingIntervalSec * 1000 || distance(last, spot) >= movingDistanceM;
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
    if (!this.geofencing) return;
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
    return this.place && { at: this.iso(), ...this.place, source, mock: false };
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
      this.#reminded.set(reminder.id, reminder.repeatEveryMin ? this.now() + ms(`${reminder.repeatEveryMin} min`) : Infinity);
      this.rang.add({ type: reminder.kind, at: this.now(), reminder });
    }
  }

  // ------------------------------------------------------------------------------------------------ SOS

  get silent() {
    return this.emergency?.kind === 'silent';
  }

  /** The button was held. Comes back when the server knows, or when the SMS have been sent instead. */
  async sos({ kind = 'sos', note = null } = {}) {
    const sos = { id: randomUUID(), kind, note, at: this.iso(), told: null, texted: new Set() };
    this.emergency = sos;
    await new Promise((done, failed) => {
      const late = setTimeout(() => this.#textSos(sos).then(done), this.config.sos.serverTimeoutMs);
      this.#tellSos(sos).then(() => done(clearTimeout(late)), failed);
    });
    return sos;
  }

  /** The silent one becomes loud. */
  async makeLoud() {
    this.emergency.kind = 'sos';
    await this.#tellSos(this.emergency);
  }

  async safe(reason = 'safe') {
    const { id, follow } = this.emergency;
    clearTimeout(follow);
    this.emergency = null;
    await this.deliver('POST', `/device/sos/${id}/end`, { reason }, { key: '/device/sos' });
  }

  async #tellSos(sos) {
    const { items } = await this.deliver('POST', '/device/sos', {
      id: sos.id, kind: sos.kind, at: sos.at, point: this.#point('sos'), note: sos.note, smsSentTo: [...sos.texted],
    });
    sos.told = items;
    if (items.every(({ responses }) => !responses.length)) await this.#textSos(sos);
  }

  /** An SMS to everybody who may know and has not had one yet. Then the server learns who got one. */
  async #textSos(sos, only = () => true) {
    const { smsRecipients, silentSmsRecipients } = this.config.sos;
    const open = (sos.kind === 'silent' ? silentSmsRecipients : smsRecipients)
      .filter(({ phone }) => !sos.texted.has(phone) && only(phone));
    if (!open.length) return;
    const { displayName } = this.config.owner;
    const where = this.place ? `https://www.google.com/maps?q=${this.place.lat.toFixed(5)},${this.place.lng.toFixed(5)}` : '';
    for (const { name, phone } of open) {
      sos.texted.add(phone);
      this.sms.push({ at: this.now(), name, to: phone, text: `SOS: ${displayName}, ${iso(this.now())} ${where}`.trim() });
    }
    this.#quietly(this.#tellSos(sos));
  }

  /** Who could not be reached gets an SMS, twenty seconds after the start. */
  #reach({ sosId, unreached }) {
    const sos = this.emergency;
    if (sos?.id !== sosId) return;
    sos.unreached = unreached.map(({ phone }) => phone);
    sos.follow ??= setTimeout(() => {
      if (this.emergency === sos) this.#textSos(sos, (phone) => sos.unreached.includes(phone));
    }, 20_000 - Math.min(20_000, this.now() - Date.parse(sos.at)));
  }
}
