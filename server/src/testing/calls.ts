import { randomUUID } from 'node:crypto';
import type { Json } from './client.ts';
import { picture } from '../modules/me/testing.ts';
import { fileOf, KINDS, PEOPLE, recordingOf, SCHOOL, type Person, type Things } from './furnished.ts';

/**
 * Every route with what it takes, about the things of a furnished family, and who of that family gets an answer to it.
 * Whoever adds a route is told by `core/closed.test.ts` to add it here, and with that says who may call it.
 */
export interface Call {
  /** For example `GET /v1/families/:fid/trips/:id`. */
  route: string;
  /** The first one proves that the call is right, the others may too, and everybody else must be refused. */
  may: readonly Person[];
  /** They may not either, but they see the thing, so they may be told why. For everybody else it does not exist. */
  knows: readonly Person[];
  query?: (things: Things) => Record<string, string>;
  /** `fresh` is the id of what is new. The app makes it, so a call that comes twice counts once. */
  body?: (things: Things, fresh: Things) => Json;
  /** A file instead of a body. */
  file?: 'recording' | 'picture';
}

const everybody = PEOPLE;
const admins = ['ayse'] as const;
const self = ['zeynep'] as const;
const both = ['zeynep', 'ayse'] as const;
/** Everybody towards Zeynep. She may too, but not towards herself, and hears so. */
const towardsHer = [...PEOPLE.filter((name) => name !== 'zeynep'), 'zeynep'] as const;
/** Who may write into what belongs to the whole family. */
const adults = ['ayse', 'zeynep', 'mehmet', 'kemal'] as const;
/** Medicines are seen by the person, admins, caregivers and the close contacts, and written by all but the last. */
const nurses = ['zeynep', 'ayse', 'selin'] as const;

const TODAY = '2027-03-01';
const days = { from: TODAY, to: '2027-03-07' };
const NOON = '2027-03-01T09:00:00.000Z';
const EVENING = '2027-03-01T17:00:00.000Z';

const fix = {
  ...SCHOOL,
  accuracy: 10,
  speed: null,
  heading: null,
  altitude: null,
  motion: 'still',
  mock: false,
};
const safety = {
  inactivity: { enabled: false, hours: 4, from: '09:00', to: '22:00', pausedUntil: null },
  escalation: { louderMin: 5, closeMin: 10, familyMin: 20 },
  battery: { alertPct: 15 },
  unreachable: { tellClose: false },
  crash: { enabled: false, sensitivity: 'normal' },
  siren: { allow: 'family' },
};
const card = {
  bloodType: null,
  allergies: [],
  conditions: [],
  notes: null,
  birthDate: null,
  includeMeds: false,
  showOnLockScreen: false,
};

type Rest = Partial<Omit<Call, 'route' | 'may'>>;
const call = (route: string, may: readonly Person[], rest: Rest = {}): Call => {
  const [method, path = ''] = route.split(' ');
  return { route: `${method} /v1${path}`, may, knows: [], ...rest };
};
/** Below `/v1/families/:fid`. */
const home = (route: string, may: readonly Person[], rest?: Rest): Call =>
  call(route.replace(' ', ' /families/:fid').replace(/\/$/, ''), may, rest);

export const CALLS: Call[] = [
  // Whoever is signed in, about themselves.
  call('GET /me', everybody),
  call('PATCH /me', everybody, { body: () => ({ lang: 'tr' }) }),
  call('PUT /me/photo', everybody, { file: 'picture' }),
  call('DELETE /me/photo', everybody),
  call('PUT /me/consents/:kind', everybody, { body: () => ({ version: '1', given: true }) }),
  call('GET /me/devices', everybody),
  call('PATCH /me/devices/:id', self, { body: () => ({ main: true }) }),
  call('GET /me/export', everybody),
  call('GET /me/licence', everybody),
  call('POST /me/licence/refresh', everybody),
  call('GET /me/sos', everybody),
  call('GET /me/sos/:id', admins),
  call('GET /notifications', everybody),
  call('POST /notifications/read', everybody, { body: () => ({ upTo: NOON }) }),
  call(
    'POST /families',
    PEOPLE.filter((name) => name !== 'can'),
    { body: (_, fresh) => ({ id: fresh.family, name: 'Yeni' }) },
  ),
  call('POST /invites/:code/accept', everybody, { body: () => ({ mode: 'off' }) }),
  call('GET /media/:id', both),

  // The native code of a phone, about itself.
  call('GET /device/config', everybody),
  call('GET /device/envelopes', everybody),
  call('POST /device/actions', self, { body: ({ button }) => ({ token: button, at: NOON }) }),
  call('POST /device/activity', everybody, { body: () => ({ at: NOON, kind: 'app' }) }),
  call('POST /device/checkins', towardsHer, {
    body: ({ person }, fresh) => ({ id: fresh.question, memberIds: [person] }),
  }),
  call('POST /device/geofence', everybody, {
    body: ({ place }) => ({ events: [{ placeId: place, kind: 'enter', at: NOON, point: null }] }),
  }),
  call('POST /device/heartbeat', everybody, {
    body: () => ({
      at: NOON,
      timezone: 'Europe/Istanbul',
      battery: null,
      lastActivityAt: null,
      ringer: 'normal',
      protection: {},
      configVersion: null,
    }),
  }),
  call('POST /device/locations', everybody, {
    body: () => ({ points: [{ ...fix, at: NOON, source: 'moving' }], battery: null }),
  }),
  call('POST /device/ok', everybody, { body: () => ({ at: NOON }) }),
  call('POST /device/pause', everybody, { body: () => ({ at: NOON, paused: false }) }),
  call('POST /device/power-off', everybody, { body: () => ({ at: NOON, battery: null }) }),
  call('POST /device/receipts', everybody, {
    body: ({ envelope }) => ({ items: [{ id: envelope, state: 'answered', at: NOON }] }),
  }),
  call('POST /device/sos', everybody, {
    body: (_, fresh) => ({ id: fresh.sos, kind: 'sos', at: NOON, point: null, note: null, smsSentTo: [] }),
  }),
  call('POST /device/sos/:id/end', ['nermin'], { body: () => ({ reason: 'safe' }) }),

  // The family and its members.
  home('GET /', everybody),
  home('PATCH /', admins, { knows: everybody, body: () => ({ name: 'Başka' }) }),
  home('GET /feed', everybody),
  home('GET /notification-prefs', everybody),
  home('PUT /notification-prefs', everybody, { body: () => ({ moods: true }) }),
  home('PATCH /members/:mid', both, { knows: everybody, body: () => ({ colorIndex: 3 }) }),
  home('PATCH /members/:mid', self, { knows: everybody, body: () => ({ phone: '+905550000077' }) }),
  home('PATCH /members/:mid', admins, { knows: everybody, body: () => ({ role: 'admin' }) }),
  // She is one again. For herself that changes nothing.
  home('PATCH /members/:mid', both, { knows: everybody, body: () => ({ role: 'adult' }) }),
  home('GET /members/:mid/protection', both, { knows: everybody }),
  home('PUT /members/:mid/close-contacts', self, {
    knows: everybody,
    body: ({ friend }) => ({ memberIds: [friend] }),
  }),
  home('GET /members/:mid/emergency-contacts', self, { knows: everybody }),
  home('PUT /members/:mid/emergency-contacts', self, {
    knows: everybody,
    body: ({ contact }) => ({
      items: [{ id: contact, name: 'Elif', phone: '+905550000099', relation: null }],
    }),
  }),
  // Whoever does not see where she is gets a day without anything in it.
  home('GET /members/:mid/history', everybody, { query: () => ({ day: TODAY }) }),
  home('GET /members/:mid/safety', both, { knows: everybody }),
  home('PUT /members/:mid/safety', self, { knows: everybody, body: () => safety }),
  home('GET /members/:mid/silent-sos', self, { knows: everybody }),
  home('PUT /members/:mid/silent-sos', self, {
    knows: everybody,
    body: ({ friend, contact }) => ({ to: [friend], contacts: [contact], sameNumber: [contact] }),
  }),
  home('GET /members/:mid/health-card', nurses, { knows: everybody }),
  home('PUT /members/:mid/health-card', both, { knows: everybody, body: () => card }),
  home('POST /reports', towardsHer, {
    body: ({ person }, fresh) => ({ id: fresh.report, kind: 'member', targetId: person, reason: 'other' }),
  }),
  // Zeynep has written it herself.
  home('POST /reports', ['ayse', 'zeynep'], {
    body: ({ message }, fresh) => ({ id: fresh.report, kind: 'message', targetId: message, reason: 'other' }),
  }),
  home('GET /invites', admins, { knows: everybody }),
  home('POST /invites', admins, {
    knows: everybody,
    body: (_, fresh) => ({ id: fresh.invite, role: 'adult' }),
  }),

  // Where everybody is.
  home('GET /locations', everybody),
  home('GET /shares', everybody),
  home('PUT /shares', everybody, { body: () => ({ mode: 'precise' }) }),
  home('PUT /shares/:memberId', towardsHer, { body: () => ({ mode: 'precise' }) }),
  home('GET /places', everybody),
  home('POST /places', adults, {
    knows: everybody,
    body: (_, fresh) => ({ id: fresh.place, name: 'Park', kind: 'other', ...SCHOOL }),
  }),
  home('PATCH /places/:id', adults, { knows: everybody, body: () => ({ radiusM: 200 }) }),
  home('GET /places/alerts', everybody),
  home('PUT /places/:id/alerts', towardsHer, {
    body: ({ person }) => ({ items: [{ memberId: person, onArrive: true, onLeave: true }] }),
  }),
  home('GET /place-events', everybody, {
    query: ({ person, place }) => ({ memberId: person, placeId: place }),
  }),
  home('GET /trips', everybody, { query: ({ person }) => ({ memberId: person }) }),
  home('GET /trips/:id', ['zeynep', 'mehmet']),
  home('GET /trips/:id/way', ['zeynep', 'mehmet']),
  home('POST /trips/estimate', everybody, { body: ({ place }) => ({ dest: { placeId: place } }) }),
  home('POST /trips/:id/end', self, { knows: ['mehmet'] }),
  home('POST /trips', towardsHer, {
    body: ({ place, person }, fresh) => ({ id: fresh.trip, dest: { placeId: place }, followerIds: [person] }),
  }),

  // Safety.
  home('POST /protection/test', everybody),
  home('GET /timers', everybody),
  home('GET /timers/:id', self),
  // By person, because a timer may outlive the family.
  call('GET /me/timers', everybody),
  call('GET /me/timers/:id', self),
  call('POST /me/timers/:id/extend', self, { body: () => ({ minutes: 15 }) }),
  home('POST /timers/:id/extend', self, { body: () => ({ minutes: 15 }) }),
  home('POST /timers/:id/done', self),
  home('POST /timers/:id/cancel', self),
  call('POST /me/timers/:id/done', self),
  call('POST /me/timers/:id/cancel', self),
  home('POST /timers', towardsHer, {
    body: ({ person }, fresh) => ({ id: fresh.timer, minutes: 15, alertIds: [person] }),
  }),
  home('GET /checkins', everybody),
  home('GET /checkins/:id', ['ayse', 'zeynep']),
  home('POST /checkins', towardsHer, {
    body: ({ person }, fresh) => ({ id: fresh.question, memberIds: [person], note: 'Neredesin?' }),
  }),
  home('POST /checkins/:id/answer', self, { knows: ['ayse'], body: () => ({ answer: 'ok' }) }),
  home('POST /checkins/:id/settle', ['ayse'], { knows: ['zeynep'] }),
  home('POST /checkins/:id/cancel', ['ayse'], { knows: ['zeynep'] }),
  home('POST /ok', everybody, { body: (_, fresh) => ({ id: fresh.ok }) }),
  home('GET /sirens', everybody),
  home('POST /sirens/:id/stop', ['ayse', 'zeynep']),
  home('POST /sirens', towardsHer, {
    body: ({ person }, fresh) => ({ id: fresh.siren, memberIds: [person], message: null }),
  }),
  home('POST /sos/:id/respond', admins, { knows: ['nermin'], body: () => ({ state: 'coming' }) }),
  home('POST /sos/:id/end', ['nermin'], { knows: ['ayse'], body: () => ({ reason: 'safe' }) }),

  // Medicines.
  home('GET /meds', everybody, { query: ({ person }) => ({ memberId: person }) }),
  home('GET /doses', everybody, { query: ({ person }) => ({ memberId: person, ...days }) }),
  home('POST /doses/:id', nurses, { knows: ['mehmet'], body: () => ({ state: 'taken', at: NOON }) }),
  home('POST /meds/:id/restock', nurses, {
    knows: ['mehmet'],
    body: (_, fresh) => ({ id: fresh.restock, add: 5 }),
  }),
  home('PATCH /meds/:id', nurses, { knows: ['mehmet'], body: () => ({ dose: '2' }) }),
  home('POST /meds', nurses, {
    knows: everybody,
    body: ({ person }, fresh) => ({
      id: fresh.med,
      memberId: person,
      name: 'Demir',
      dose: '1',
      times: ['13:00'],
      days: { kind: 'daily' },
    }),
  }),

  // Chat.
  home('GET /conversations', everybody),
  home('POST /conversations', towardsHer, { body: ({ person }) => ({ memberId: person }) }),
  home('PATCH /conversations/:id', both, { body: () => ({ muted: true }) }),
  home('GET /conversations/:id/messages', both),
  home('POST /conversations/:id/messages', both, {
    body: (_, fresh) => ({ id: fresh.message, kind: 'text', body: 'Merhaba' }),
  }),
  home('POST /conversations/:id/messages', self, {
    body: ({ upload }, fresh) => ({
      id: fresh.message,
      kind: 'voice',
      voice: { mediaId: upload, ms: 1000, wave: [1] },
    }),
  }),
  home('POST /conversations/:id/read', ['ayse', 'zeynep'], {
    body: ({ message }) => ({ messageId: message }),
  }),
  home('GET /quick-replies', everybody),
  home('PUT /quick-replies', everybody, { body: () => ({ items: ['Tamam'] }) }),
  home('POST /media', everybody, { file: 'recording' }),

  // Calendar, lists, mood.
  home('GET /events', everybody, { query: () => days }),
  home('GET /events/:id', everybody),
  home('POST /events', everybody, {
    body: ({ person }, fresh) => ({
      id: fresh.event,
      title: 'Pazar',
      startsAt: EVENING,
      memberIds: [person],
    }),
  }),
  home('PATCH /events/:id', ['zeynep', 'ayse', 'selin'], {
    knows: everybody,
    body: () => ({ remindMin: [60] }),
  }),
  home('GET /lists', everybody),
  home('GET /lists/suggestions', everybody, { query: () => ({ kind: 'tasks' }) }),
  home('POST /lists', everybody, { body: (_, fresh) => ({ id: fresh.list, kind: 'tasks', title: 'Liste' }) }),
  home('PATCH /lists/:id', everybody, { body: () => ({ title: 'Liste' }) }),
  home('POST /lists/:id/items', everybody, {
    body: ({ person }, fresh) => ({ id: fresh.item, text: 'Ekmek', assigneeId: person }),
  }),
  home('PATCH /lists/:id/items/:itemId', everybody, {
    body: ({ person }) => ({ done: true, assigneeId: person }),
  }),
  home('POST /lists/:id/clear-done', everybody, { body: ({ item }) => ({ itemIds: [item] }) }),
  home('GET /moods', everybody, { query: () => days }),
  home('PUT /mood', everybody, { body: () => ({ day: TODAY, level: 4 }) }),
  home('GET /mood-reminder', everybody),
  home('PUT /mood-reminder', everybody, { body: () => ({ enabled: false, at: '20:00' }) }),
  home('GET /today', everybody),

  // What takes something away comes last.
  home('DELETE /messages/:id', self, { knows: ['ayse'] }),
  home('DELETE /moods/:day', everybody),
  home('DELETE /events/:id', ['zeynep', 'ayse', 'selin'], { knows: everybody }),
  home('DELETE /lists/:id/items/:itemId', everybody),
  home('DELETE /lists/:id', everybody),
  home('DELETE /places/:id', adults, { knows: everybody }),
  home('DELETE /meds/:id', nurses, { knows: ['mehmet'] }),
  home('DELETE /invites/:id', admins, { knows: everybody }),
  home('POST /owner', admins, { knows: everybody, body: ({ person }) => ({ memberId: person }) }),
  // Zeynep is the owner now.
  call('DELETE /me/devices', everybody),
  call('DELETE /me/devices/:id', self),
];

/** They end what the others need, so whoever tries them does it with a family of its own. */
export const ENDINGS: Call[] = [
  home('DELETE /members/:mid', admins, { knows: everybody }),
  // The owner has to hand over first.
  home('POST /leave', ['mehmet', ...PEOPLE]),
  home('DELETE /', admins, { knows: everybody }),
  call('DELETE /me', everybody, { body: () => ({ confirm: true }) }),
];

/** What stands in a path after this piece: `places/:id` is a place. */
const IN_PATH: Record<string, keyof Things> = {
  families: 'family',
  members: 'person',
  shares: 'person',
  places: 'place',
  trips: 'trip',
  timers: 'timer',
  checkins: 'question',
  sirens: 'siren',
  sos: 'sos',
  meds: 'med',
  doses: 'dose',
  events: 'event',
  lists: 'list',
  items: 'item',
  conversations: 'talk',
  messages: 'message',
  media: 'recording',
  devices: 'device',
};
/** What is no id. */
const WORDS: Record<string, string> = { ':day': TODAY, ':kind': 'health' };

export interface Request {
  method: 'GET';
  url: string;
  query?: Record<string, string>;
  payload?: Json;
  headers: Record<string, string>;
}

/** Whoever looks something up in it leaves the name behind. */
const watched = (things: Things, seen: Set<keyof Things>): Things =>
  new Proxy(things, {
    get(target, key: keyof Things) {
      seen.add(key);
      return target[key];
    },
  });

/** Ids that belong to nothing. */
export const nothing = (): Things => ({
  ...(Object.fromEntries(KINDS.map((kind) => [kind, randomUUID()])) as Things),
  code: 'QQQQQQ',
  button: 'x',
});

/** This call about these things, for `kit.app.inject`, which of them it names, and what it would make. */
export function requestOf(
  call: Call,
  things: Things,
  fresh: Things = nothing(),
): { request: Request; named: (keyof Things)[]; made: (keyof Things)[] } {
  const named = new Set<keyof Things>();
  const made = new Set<keyof Things>();
  const known = watched(things, named);
  const [method = '', path = ''] = call.route.split(' ');
  const pieces = path.split('/');
  const url = pieces.map((piece, i) => {
    if (!piece.startsWith(':')) return piece;
    if (piece === ':code') return known.code;
    const word = WORDS[piece];
    if (word) return word;
    const before = pieces[i - 1] ?? '';
    const kind = before === 'invites' ? 'invite' : IN_PATH[before];
    if (!kind) throw new Error(`testing/calls.ts does not know what ${piece} is in ${call.route}`);
    return known[kind];
  });
  const sent = () => ({ headers: {}, payload: call.body?.(known, watched(fresh, made)) });
  const file = { recording: () => recordingOf(''), picture: () => fileOf('image/jpeg', picture()) };
  return {
    request: {
      method: method as 'GET',
      url: url.join('/'),
      query: call.query?.(known),
      ...(call.file ? file[call.file] : sent)(),
    },
    named: [...named],
    made: [...made],
  };
}
