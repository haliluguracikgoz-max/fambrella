import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { App } from '../../core/http.ts';
import { localDay, plus } from '../../core/time.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type Kit, type TestMember } from '../../testing/kit.ts';
import { openWith, say } from '../chat/testing.ts';
import { FAR, fix, HOME, north, stories } from './testing.ts';

/**
 * Two worlds in which the same things happen at the same moments. In one of them Zeynep starts a silent SOS and leaves
 * out Kemal, who owns the family. In the other one her phone has lost its connection. Kemal looks at everything he can
 * reach, all the time. As long as both look the same to him, he cannot know which one he lives in.
 */
const silentWorld = await createKit();
const lostWorld = await createKit();

/** Every address that can be read, as the server itself lists them, so that nobody forgets a new one here. */
function readable(app: App): string[] {
  const found: string[] = [];
  const path: string[] = [];
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const [, indent = '', piece = '', methods = ''] =
      /^((?:[│ ] {3})*)[├└]── (\S+) \((.+)\)$/.exec(line) ?? [];
    if (piece === '') continue;
    path.length = indent.length / 4;
    path.push(piece);
    if (methods.split(', ').includes('GET')) found.push(path.join(''));
  }
  return found;
}

type People = Record<'kemal' | 'ayse' | 'zeynep' | 'can', TestMember>;

/** What comes in the same moment has no order. */
function inOrder(events: Json[]): Json[] {
  const key = (event: Json) => `${event.at} ${JSON.stringify(event)}`;
  return events.toSorted((a, b) => (key(a) < key(b) ? -1 : 1));
}

/** What Kemal can find out at this moment, by where he looks. `ids` are those he can put into an address. */
async function everything(kit: Kit, people: People, ids: string[]): Promise<Record<string, Json>> {
  const { kemal, zeynep } = people;
  const now = kit.clock.now();
  const query = {
    memberId: zeynep.id,
    day: localDay(now, 'Europe/Istanbul'),
    from: plus(now, '-24h').toISOString(),
    to: plus(now, '24h').toISOString(),
    state: 'recent',
  };
  const received = kemal.phone.received.map(({ type, priority, notify, data }) => ({
    type,
    priority,
    notify,
    data,
  }));
  const isQuiet = ({ type }: Json) => type === 'config.changed';
  const seen: Record<string, Json> = {
    phone: received.filter((one) => !isQuiet(one)),
    // Nobody sees or hears these, and within the same moment they have no order.
    'phone, unseen': received.filter(isQuiet),
    app: kit.events(kemal).map(({ type, at, data }) => ({ type, at, data })),
    mails: kit.mails(kemal.email).map(({ subject, text }) => ({ subject, text })),
  };
  for (const path of readable(kit.app)) {
    const headers = path.startsWith('/v1/device')
      ? { authorization: `Device ${kemal.user.tokens.deviceToken}` }
      : await kemal.user.bearer();
    const about = path.replace(':fid', kemal.familyId).replace(':mid', zeynep.id);
    for (const [number, id] of (/:\w+/.test(about) ? ids : ['']).entries()) {
      const url = about.replaceAll(/:\w+/g, id);
      for (const asked of [{}, query]) {
        const answer = await kit.app.inject({ method: 'GET', url, headers, query: asked });
        const where = [path, id && `with id ${number}`, Object.keys(asked).length > 0 && 'about Zeynep'];
        seen[where.filter(Boolean).join(' ')] = [answer.statusCode, answer.body];
      }
    }
  }
  await kit.settle();
  return seen;
}

const isDated = (one: unknown) => typeof one === 'object' && one !== null && 'at' in one;

/** With names in the place of ids, which are different in every world. */
function plain(seen: Record<string, Json>, people: People): Json {
  let text = JSON.stringify(seen, (_, value) => {
    if (typeof value !== 'string') return value;
    try {
      const inner: unknown = value.startsWith('{') ? JSON.parse(value) : value;
      return inner;
    } catch {
      return value;
    }
  });
  for (const [name, member] of Object.entries(people)) {
    text = text.replaceAll(member.id, name).replaceAll(member.userId, `user of ${name}`);
  }
  return JSON.parse(
    text
      .replaceAll(people.kemal.familyId, 'family')
      .replaceAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')
      .replaceAll(/"[\w-]{40,}(\.[\w-]+)*"/g, '"token"')
      .replaceAll(/"(code|url)":"[^"]*"/g, '"$1":"of an invitation"')
      // The phones here answer at once. One that was spared takes a second or two, as in real life: `checkins/spared.ts`.
      .replaceAll(/(T\d\d:\d\d:\d)\d\.(?!000)\d{3}Z/g, '$10.000Z')
      // Where his own circle lies hangs on a secret of his own.
      .replaceAll(/"myCircle":\{[^}]*\}/g, '"myCircle":"his own"'),
    (_, value: Json) => (Array.isArray(value) && value.every(isDated) ? inOrder(value) : value),
  );
}

interface Moment {
  what: string;
  seen: Json;
}

async function live(kit: Kit, isSilent: boolean): Promise<Moment[]> {
  const { addPlaces, end, help } = stories(kit);
  const people = await kit.family({
    members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult', can: 'child' },
  });
  const { kemal, ayse, zeynep, can } = people;
  await addPlaces(kemal);
  for (const member of [kemal, zeynep, can]) await member.phone.at(HOME);
  await ayse.phone.at(FAR);
  await zeynep.phone.beat();
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  const together = kemal.familyId;
  const alone = await openWith(kemal, zeynep);
  await say(kemal, alone, 'Akşam geç kalma');
  await kit.clock.advance('1m');
  kit.clear();

  const sosId = randomUUID();
  const moments: Moment[] = [];
  const look = async (what: string) => {
    moments.push({ what, seen: plain(await everything(kit, people, [sosId, together, alone]), people) });
  };
  /** Only in the world in which her phone is really there. */
  const inSilence = async (what: () => PromiseLike<unknown>) => {
    if (isSilent) await what();
  };
  const tries: Json[] = [];
  const attempt = async (path: string, body: Json) => {
    const answer = await kemal.post(path, body).raw();
    tries.push([path, answer.statusCode, answer.body === '' ? null : answer.json()]);
  };

  await look('before');
  if (isSilent) await help(zeynep, { id: sosId, kind: 'silent', point: fix(HOME) });
  else await zeynep.phone.offline();
  await look('at once');

  await attempt('/sirens', { id: randomUUID(), memberIds: [zeynep.id], message: 'Neredesin?' });
  await attempt('/checkins', { id: randomUUID(), memberIds: [zeynep.id], note: 'Neredesin?' });
  await attempt(`/sos/${sosId}/respond`, { state: 'seen' });
  await attempt(`/sos/${sosId}/end`, { reason: 'helped' });
  const written = [await say(kemal, alone, 'Neredesin?'), await say(kemal, together, 'Zeynep nerede?')];
  await look('after he has tried to reach her');
  const reads = async () => {
    await zeynep.post(`/conversations/${alone}/read`, { messageId: written[0]?.id });
    await zeynep.post(`/conversations/${together}/read`, { messageId: written[1]?.id });
  };
  await inSilence(async () => {
    await reads();
    for (const conversationId of [alone, together]) {
      await zeynep.screen.say({ type: 'typing', conversationId });
    }
  });
  await look('after she has read it');

  await kit.clock.advance('8s');
  await inSilence(() => zeynep.phone.at(north(300)));
  await inSilence(() => ayse.post(`/sos/${sosId}/respond`, { state: 'coming' }));
  await look('while she runs away');
  await kit.clock.advance('2s');
  await look('after ten seconds');

  let metres = 300;
  for (const minutes of [1, 1, 3, 6, 5, 14, 14, 1, 1, 15]) {
    await kit.clock.advance(`${minutes}m`);
    metres += 200;
    await inSilence(() => zeynep.phone.at(north(metres)));
    await inSilence(() => zeynep.phone.beat({ battery: { pct: 12, charging: false } }));
    await look(`${minutes} minutes later`);
  }
  await attempt('/sirens', { id: randomUUID(), memberIds: [zeynep.id], message: null });
  await look('after he has tried once more');
  // Longer than a siren waits for a phone that comes back, see "a siren from before the end".
  await kit.clock.advance('11m');

  // What the phone says first when it is back is what it had said last to those who know.
  await inSilence(() => zeynep.phone.beat());
  if (isSilent) await end(zeynep, sosId);
  else await zeynep.phone.online();
  await zeynep.phone.beat();
  // A phone that is switched on again finds out where it is, and after a silent SOS the server asks it. Until then
  // nobody can say that she is somewhere else.
  await kit.clock.advance('1s');
  await zeynep.phone.at(north(metres));
  await look('it is over');
  // Only now she can have read what was written meanwhile, also if she had read it in silence.
  await kit.clock.advance('1m');
  for (const id of [alone, together]) await zeynep.get(`/conversations/${id}/messages`);
  await reads();
  await look('when she opens the talks');
  // She rests, so her phone gives signs of life without a new position.
  await kit.clock.advance('11m');
  await zeynep.phone.beat();
  await look('while she rests');
  await kit.clock.advance('1m');
  await zeynep.phone.at(north(metres + 100));
  await look('when she goes on');
  await kit.clock.advance('1h');
  // A phone answers the server's pings at moments of its own, counted from when it connected.
  await zeynep.phone.beat();
  await look('an hour later');
  return [...moments, { what: 'what he was told when he tried', seen: plain({ tries }, people) }];
}

test('for Kemal her phone has lost its connection, and nothing else', async () => {
  const silent = await live(silentWorld, true);
  const lost = await live(lostWorld, false);
  expect(silent.map(({ what }) => what)).toEqual(lost.map(({ what }) => what));
  for (const [index, { what, seen }] of silent.entries()) {
    for (const [where, answer] of Object.entries(seen)) {
      expect.soft({ what, where, answer }).toEqual({ what, where, answer: lost[index]?.seen[where] });
    }
  }
  // The net is only as good as what it looks at. New addresses fall into it by themselves.
  expect(Object.keys(silent[0]?.seen)).toEqual(
    expect.arrayContaining([
      '/v1/families/:fid',
      '/v1/families/:fid/feed',
      '/v1/families/:fid/today about Zeynep',
      '/v1/me/sos/:id with id 0',
      '/v1/families/:fid/conversations/:id/messages with id 1',
      '/v1/device/config',
    ]),
  );
}, 120_000);

/**
 * The same with everything she can do on purpose. What he can see of it stays visible, all of it and with all that
 * belongs to it, and in the world in which her phone is really lost, it is there each time only for as long as it takes
 * to say this one thing. What is held back from him is held back everywhere: there it never happens.
 */
async function liveOnPurpose(kit: Kit, isSilent: boolean): Promise<Moment[]> {
  const { addPlaces, end, help } = stories(kit);
  const people = await kit.family({
    members: { kemal: 'owner', ayse: 'admin', zeynep: 'admin', can: 'child' },
  });
  const { kemal, ayse, zeynep, can } = people;
  const { clock } = kit;
  const together = kemal.familyId;
  const day = () => localDay(clock.now(), 'Europe/Istanbul');
  const inHours = (hours: number) => plus(clock.now(), `${hours}h`).toISOString();
  await addPlaces(kemal);
  const placeId = (await kemal.get('/places')).items[0].id;
  for (const member of [kemal, ayse, zeynep, can]) await member.phone.at(HOME);
  await zeynep.phone.beat();

  for (const who of [kemal, ayse, zeynep, can]) {
    await who.user.put('/me/consents/health', { version: '1', given: true });
    if (who !== can) await who.put('/mood', { day: day(), level: 4 });
  }
  const her = (path: string) => `/members/${zeynep.id}${path}`;
  await zeynep.put(her('/silent-sos'), { to: [ayse.id], contacts: 'all' });
  await zeynep.put(her('/close-contacts'), { memberIds: [ayse.id, kemal.id] });
  const card = {
    bloodType: 'A+',
    allergies: ['Fıstık'],
    conditions: [],
    notes: null,
    birthDate: null,
    includeMeds: true,
    showOnLockScreen: true,
  };
  await zeynep.put(her('/health-card'), card);
  const local = (hours: number) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', timeStyle: 'short' }).format(
      plus(clock.now(), `${hours}h`),
    );
  const { id: medId } = await zeynep.post('/meds', {
    memberId: zeynep.id,
    name: 'Ventolin',
    dose: '1 puf',
    times: [local(1), local(4)],
    days: { kind: 'daily' },
    stock: { left: 12, perDose: 1, warnDays: 5 },
  });
  const alone = await openWith(kemal, zeynep);
  const apart = await openWith(ayse, zeynep);
  const listId = randomUUID();
  await kemal.post('/lists', { id: listId, kind: 'shopping', title: 'Pazar' });
  const bread = (await kemal.post(`/lists/${listId}/items`, { text: 'Ekmek' })).id;
  const eggs = (await kemal.post(`/lists/${listId}/items`, { text: 'Yumurta' })).id;
  const { id: tripId } = await zeynep.post('/trips', {
    id: randomUUID(),
    dest: { name: 'Okul', ...FAR },
    followerIds: [kemal.id],
  });
  const { id: timerId } = await zeynep.post('/timers', {
    minutes: 60,
    note: 'Bodrumdayım',
    alertIds: [ayse.id],
  });
  await clock.advance('1m');
  kit.clear();

  const sosId = randomUUID();
  const moments: Moment[] = [];
  const look = async (what: string) => {
    const seen = plain(
      await everything(kit, people, [sosId, together, alone, medId, tripId, timerId]),
      people,
    );
    moments.push({ what, seen });
  };
  const does = async (what: string, act: () => PromiseLike<unknown>) => {
    await clock.advance('1m');
    if (!isSilent) await zeynep.phone.get('/config');
    await act();
    await look(what);
  };
  const waiting: (() => PromiseLike<unknown>)[] = [];
  /** What he hears of afterwards waits on her phone in the other world until that is back. */
  const inSilence = async (
    what: string,
    act: (at: string) => PromiseLike<unknown>,
    { isToldLater = false } = {},
  ) => {
    await clock.advance('1m');
    const at = clock.now().toISOString();
    if (isSilent) await act(at);
    else if (isToldLater) waiting.push(() => act(at));
    await look(`${what}, in silence`);
  };
  /** Her phone is there all the time, and Kemal must not find out. */
  const later = async (minutes: number) => {
    for (let left = minutes; left > 0; left -= 10) {
      await clock.advance(`${Math.min(left, 10)}m`);
      if (isSilent) await zeynep.phone.beat();
    }
    await look(`${minutes} minutes later`);
  };
  const doses = async () => (await zeynep.get('/doses', { memberId: zeynep.id })).items;
  const takeDose = async (at: string) => {
    const [first] = (await doses()).filter((one: Json) => one.day === day() && one.at === null);
    await zeynep.post(`/doses/${first.id}`, { state: 'taken', at });
  };

  if (isSilent) await help(zeynep, { id: sosId, kind: 'silent', point: fix(HOME) });
  else await zeynep.phone.offline();
  await later(12);

  // Nothing of these reaches him.
  await inSilence('a mood', () => zeynep.put('/mood', { day: day(), level: 1, note: 'Yorgunum' }));
  await inSilence('no mood', () => zeynep.delete(`/moods/${day()}`));
  await inSilence('the end of the trip', () => zeynep.post(`/trips/${tripId}/end`), { isToldLater: true });
  const dest = { name: 'Sinema', ...north(3000) };
  await inSilence('another trip', () => zeynep.post('/trips', { dest, followerIds: [kemal.id] }));
  await inSilence('a word to Ayşe', () => say(zeynep, apart, 'Kemal burada, polisi ara'));
  await inSilence('more time', () => zeynep.post(`/timers/${timerId}/extend`, { minutes: 15 }));
  await inSilence('her own replies', () => zeynep.put('/quick-replies', { items: ['Yoldayım'] }));
  await later(35);
  await inSilence('a dose', takeDose, { isToldLater: true });
  await later(20);

  // Everything of these does.
  const change = (path: string, body: Json) => zeynep.patch(`/lists/${listId}${path}`, body);
  let wordId = '';
  await does('she writes to him', async () => {
    ({ id: wordId } = await say(zeynep, alone, 'Geç kalacağım'));
  });
  await does('she takes it back', () => zeynep.delete(`/messages/${wordId}`));
  await does('she says that she is fine, on the widget', () =>
    zeynep.phone.post('/ok', { at: clock.now().toISOString() }),
  );
  await does('she ticks the bread', () => change(`/items/${bread}`, { done: true }));
  await does('she ticks the last thing', () => change(`/items/${eggs}`, { done: true }));
  await does('she asks him for milk', () =>
    zeynep.post(`/lists/${listId}/items`, { id: randomUUID(), text: 'Süt', assigneeId: kemal.id }),
  );
  await does('she gives the list a name', () => change('', { title: 'Hafta sonu' }));
  await later(50);
  await does('she takes the ticked things off', () => zeynep.post(`/lists/${listId}/clear-done`, {}));
  await does('she takes the list away', () => zeynep.delete(`/lists/${listId}`));
  let eventId = '';
  const event = { kind: 'appointment', allDay: false, startsAt: inHours(30), endsAt: null };
  const both = [kemal.id, zeynep.id];
  await does('she writes into the calendar', async () => {
    ({ id: eventId } = await zeynep.post('/events', { ...event, title: 'Diş hekimi', memberIds: both }));
  });
  await later(20);
  await does('she moves it', () => zeynep.patch(`/events/${eventId}`, { startsAt: inHours(40) }));
  await does('she removes it', () => zeynep.delete(`/events/${eventId}`));
  await does('she asks him how he is', () =>
    zeynep.post('/checkins', { id: randomUUID(), memberIds: [kemal.id], note: null }),
  );
  const siren = randomUUID();
  await does('she lets his phone ring', () =>
    zeynep.post('/sirens', { id: siren, memberIds: [kemal.id], message: 'Beni ara' }),
  );
  await does('she stops it', () => zeynep.post(`/sirens/${siren}/stop`));
  await does('she has a new entry on her card', () =>
    zeynep.put(her('/health-card'), { ...card, bloodType: 'B+' }),
  );
  await does('she gets another medicine', () =>
    zeynep.patch(`/meds/${medId}`, { dose: '2 puf', note: 'Aç karnına' }),
  );
  await does('she has a new box', () => zeynep.post(`/meds/${medId}/restock`, { add: 30 }));
  await does('she has a new name', () => zeynep.user.patch('/me', { displayName: 'Zeyno' }));
  await does('she is no longer shown to him', () => zeynep.put(`/shares/${kemal.id}`, { mode: 'off' }));
  await does('she is shown to him again', () => zeynep.put(`/shares/${kemal.id}`, { mode: 'precise' }));
  await does('she makes the place larger', () => zeynep.patch(`/places/${placeId}`, { radiusM: 250 }));
  const { items } = await kemal.post('/checkins', { id: randomUUID(), memberIds: [zeynep.id], note: null });
  await does('she answers him', () => zeynep.post(`/checkins/${items[0].id}/answer`, { answer: 'ok' }));
  const added: string[] = [];
  await does('she adds what the family has together', async () => {
    const gym = { name: 'Spor', kind: 'other', ...north(5000), radiusM: 150 };
    const pill = { memberId: zeynep.id, name: 'Demir', dose: '1 tablet', times: [local(6)] };
    const { id: invited } = await zeynep.post('/invites', { role: 'adult', name: 'Deniz' });
    added.push(`/invites/${invited}`);
    added.push(`/places/${(await zeynep.post('/places', gym)).id}`);
    added.push(`/meds/${(await zeynep.post('/meds', { ...pill, days: { kind: 'daily' }, stock: null })).id}`);
  });
  await does('she takes it away again', async () => {
    for (const path of added) await zeynep.delete(path);
  });
  await does('she decides who is told', async () => {
    const neighbour = { id: randomUUID(), name: 'Komşu', phone: '+905550000091', relation: null };
    await zeynep.put(her('/emergency-contacts'), { items: [neighbour] });
    await zeynep.put(her('/close-contacts'), { memberIds: [ayse.id] });
    const safety = await zeynep.get(her('/safety'));
    await zeynep.put(her('/safety'), { ...safety, battery: { alertPct: 20 } });
  });
  await later(70);

  if (isSilent) await end(zeynep, sosId);
  else await zeynep.phone.online();
  await zeynep.phone.beat();
  for (const act of waiting) await act();
  await clock.advance('1s');
  await zeynep.phone.at(north(100));
  await look('it is over');
  return moments;
}

test('what she does on purpose is there with all that belongs to it, or not at all', async () => {
  const silent = await liveOnPurpose(silentWorld, true);
  const lost = await liveOnPurpose(lostWorld, false);
  expect(silent.map(({ what }) => what)).toEqual(lost.map(({ what }) => what));
  for (const [index, { what, seen }] of silent.entries()) {
    for (const [where, answer] of Object.entries(seen)) {
      expect.soft({ what, where, answer }).toEqual({ what, where, answer: lost[index]?.seen[where] });
    }
  }
}, 240_000);

/** How often the server lets her phone speak in the two minutes after it is back, in seconds. Kemal follows her trip. */
async function pacesAfterwards(kit: Kit, isSilent: boolean): Promise<(number | null)[]> {
  const { end, help } = stories(kit);
  const { kemal, ayse, zeynep } = await kit.family({
    members: { kemal: 'owner', ayse: 'admin', zeynep: 'adult' },
  });
  await zeynep.phone.at(HOME);
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  await zeynep.post('/trips', { id: randomUUID(), dest: { name: 'Okul', ...FAR }, followerIds: [kemal.id] });
  const sosId = randomUUID();
  if (isSilent) await help(zeynep, { id: sosId, kind: 'silent', point: fix(HOME) });
  else await zeynep.phone.offline();
  await kit.clock.advance('12m');
  if (isSilent) await end(zeynep, sosId);
  else await zeynep.phone.online();
  const paces: (number | null)[] = [];
  for (let seconds = 0; seconds < 120; seconds += 10) {
    const { tracking } = await zeynep.phone.get('/config');
    paces.push(tracking.live?.intervalSec ?? null);
    await kit.clock.advance('10s');
  }
  return paces;
}

test('on a trip her phone is asked afterwards for as many positions as one that was lost', async () => {
  // Another pace shows in the number of her positions. When it ends her phone says once more where she is, and then
  // her last position and the time at which she arrives are newer than those of a phone that was lost.
  const lost = await pacesAfterwards(lostWorld, false);
  expect(lost).not.toContain(null);
  expect(await pacesAfterwards(silentWorld, true)).toEqual(lost);
});
