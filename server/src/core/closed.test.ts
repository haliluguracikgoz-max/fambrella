import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { expect, test } from 'vitest';
import { CALLS, ENDINGS, nothing, requestOf, type Call } from '../testing/calls.ts';
import { furnish, PEOPLE, ZEYNEP, type Furnished, type Person, type Things } from '../testing/furnished.ts';
import { createKit, type TestMember } from '../testing/kit.ts';
import { leave } from '../testing/later.ts';
import { addressesOf, listenForRoutes, PUBLIC } from '../testing/routes.ts';
import { PhoneFrame } from './link/protocol.ts';
import { ScreenFrame } from './ws.ts';

/**
 * Nothing is open by mistake. The server itself says which calls it has, `testing/calls.ts` says what each of them
 * takes and who may make it, and here everybody else tries them all. A new call that is not in that table makes the first
 * test fail, and one that tells too much one of the others.
 */
const listener = listenForRoutes();
const kit = await createKit({ modules: [listener.module] });
const ours = await furnish(kit, 'bizim');
const theirs = await furnish(kit, 'komsu');
/** Here everything may be changed and taken away, and here even the family. */
const spare = await furnish(kit, 'yedek');
const last = await furnish(kit, 'sonuncu');
const calls = [...CALLS, ...ENDINGS];

type Headers = Record<string, string>;
interface Answer {
  status: number;
  body: string;
}

const isForPhones = ({ route }: Call) => route.split(' ')[1]?.startsWith('/v1/device/') === true;

async function ask(headers: Headers, call: Call, things: Things, fresh?: Things): Promise<Answer> {
  const { request } = requestOf(call, things, fresh);
  const { statusCode, body } = await kit.app.inject({
    ...request,
    headers: { ...request.headers, ...headers },
  });
  return { status: statusCode, body };
}

/** The key that opens this call for this person. */
const keyOf = async (who: TestMember, call: Call): Promise<Headers> =>
  isForPhones(call) ? { authorization: `Device ${who.user.tokens.deviceToken}` } : who.user.bearer();

/** Ids are different in two answers that say the same. */
const withoutIds = ({ status, body }: Answer) =>
  `${status} ${body.replaceAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')}`;

/** Everything in the database that names somebody or something of this family. */
async function traces({ things, people }: Furnished): Promise<string[]> {
  const names = [...Object.values(things), ...Object.values(people).flatMap((one) => [one.id, one.userId])];
  const found: string[] = [];
  for (const [table, rows] of await kit.backup()) {
    for (const row of JSON.parse(rows) as unknown[]) {
      const text = `${table} ${JSON.stringify(row)}`;
      if (names.some((name) => text.includes(name))) found.push(text);
    }
  }
  return found.toSorted();
}

/**
 * Nothing of this family has gone or changed since then, and nothing new is about it. Somebody else may have used an id
 * of ours for something of their own; that is in no way ours.
 */
async function expectUntouched(family: Furnished, before: string[]): Promise<void> {
  const now = await traces(family);
  expect(before.filter((row) => !now.includes(row))).toEqual([]);
  const { things, people } = family;
  const ids = [things.family, ...Object.values(people).flatMap((one) => [one.id, one.userId])];
  const added = now.filter((row) => !before.includes(row));
  expect(added.filter((row) => ids.some((id) => row.includes(id)))).toEqual([]);
}

/** What the phones, open apps and mailboxes of this family were told. */
const heard = ({ people }: Furnished) =>
  Object.values(people).flatMap((who) => [
    ...who.phone.received.map(({ type }) => type),
    ...kit.events(who).map(({ type }) => type),
    ...kit.mails(who.email).map(({ kind }) => kind),
  ]);

test('every call of the server is in the table, and nothing else is', () => {
  const known = new Set([...calls.map(({ route }) => route), ...PUBLIC]);
  expect([...listener.routes.keys()].filter((route) => !known.has(route))).toEqual([]);
  expect([...known].filter((route) => !listener.routes.has(route))).toEqual([]);
  // What stands beside the modules: a health check without a word in it, and the two connections.
  const beside = addressesOf(kit.app).filter((address) => !listener.routes.has(address));
  expect(beside.toSorted()).toEqual(['GET /health', 'GET /v1/device/ws', 'GET /v1/ws']);
});

test('the table is right: whoever may make a call can', async () => {
  const wrong: string[] = [];
  for (const call of calls) {
    const { people, things } = CALLS.includes(call) ? spare : last;
    for (const [i, name] of call.may.entries()) {
      const { status, body } = await ask(await keyOf(people[name], call), call, things);
      // 409: right, but something else came first here. For the next ones it may be gone or done, but never forbidden.
      const isWrong = i === 0 ? status >= 400 && status !== 409 : status === 403;
      if (isWrong) wrong.push(`${call.route} by ${name}: ${status} ${body}`);
    }
  }
  expect(wrong).toEqual([]);
}, 60_000);

test('without a right key nothing opens', async () => {
  const { zeynep } = ours.people;
  const other = new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(zeynep.userId);
  const forged = await other.setIssuedAt().setExpirationTime('30m').sign(randomBytes(32));
  const [head, body] = zeynep.user.tokens.accessToken.split('.');
  const none = Buffer.from('{"alg":"none"}').toString('base64url');
  const { accessToken, deviceToken, refreshToken } = zeynep.user.tokens;
  const keys = {
    'no key': {},
    'an empty one': { authorization: '' },
    nonsense: { authorization: 'Bearer abc' },
    'one we did not sign': { authorization: `Bearer ${forged}` },
    'one without a signature': { authorization: `Bearer ${none}.${body}.` },
    'one with a cut signature': { authorization: `Bearer ${head}.${body}.` },
    'the refresh token': { authorization: `Bearer ${refreshToken}` },
    'the key of the app, called one of a phone': { authorization: `Device ${accessToken}` },
    'the key of the phone, called one of the app': { authorization: `Bearer ${deviceToken}` },
  };
  const before = await traces(ours);
  const wrong: string[] = [];
  for (const [what, key] of Object.entries(keys)) {
    for (const call of calls) {
      const { status, body } = await ask(key, call, ours.things);
      if (status !== 401 || body.includes('bizim'))
        wrong.push(`${call.route} with ${what}: ${status} ${body}`);
    }
  }
  // The right key at the wrong door: the native code of a phone sees no family, and the app is no phone.
  for (const call of calls) {
    const key = isForPhones(call) ? await zeynep.user.bearer() : { authorization: `Device ${deviceToken}` };
    const { status } = await ask(key, call, ours.things);
    if (status !== 401) wrong.push(`${call.route} with the key of the other door: ${status}`);
  }
  expect(wrong).toEqual([]);
  await expectUntouched(ours, before);
});

/**
 * Where an answer tells that an id is known. Ids are drawn at random by the phones, so nobody can try them out.
 * - The phone ends its own call for help also before the server has heard of it.
 * - Two contacts cannot have the same id.
 */
const TELLS_IDS = ['POST /v1/device/sos/:id/end', 'PUT /v1/families/:fid/members/:mid/emergency-contacts'];

test('somebody of another family gets the same answer as for what exists nowhere, and changes nothing', async () => {
  const before = await traces(ours);
  kit.clear();
  const wrong: string[] = [];
  for (const call of calls) {
    const key = await keyOf(theirs.people[call.may[0] ?? 'ayse'], call);
    // An invitation is a key by itself: whoever holds the code comes in.
    const named = requestOf(call, theirs.things).named.filter((kind) => kind !== 'code');
    // One thing after the other, and everything around it is right; then all of them together.
    for (const kinds of [...named.map((kind) => [kind]), ...(named.length > 1 ? [named] : [])]) {
      const put = (from: Things) => ({
        ...theirs.things,
        ...Object.fromEntries(kinds.map((kind) => [kind, from[kind]])),
      });
      const foreign = await ask(key, call, put(ours.things));
      const missing = await ask(key, call, put(nothing()));
      const isSame = TELLS_IDS.includes(call.route)
        ? [404, 409].includes(foreign.status)
        : withoutIds(foreign) === withoutIds(missing);
      if (!isSame || foreign.body.includes('bizim')) {
        wrong.push(
          `${call.route} with ${kinds.join(', ')}: ${withoutIds(foreign).slice(0, 200)} and not ${withoutIds(missing).slice(0, 200)}`,
        );
      }
    }
    // Something new with the id of something that exists already, only not here.
    const { made } = requestOf(call, theirs.things);
    if (made.length > 0) {
      const { status, body } = await ask(key, call, theirs.things, ours.things);
      if (body.includes('bizim')) wrong.push(`${call.route} with a used ${made.join()}: ${status} ${body}`);
    }
  }
  await kit.settle();
  expect(wrong).toEqual([]);
  await expectUntouched(ours, before);
  expect(heard(ours)).toEqual([]);
});

/** What of this family can be read by whom, by the words of `testing/furnished.ts`. See `docs/FEATURES.md` 21. */
const READERS: Record<string, readonly Person[]> = {
  family: PEOPLE,
  place: PEOPLE,
  event: PEOPLE,
  list: PEOPLE,
  item: PEOPLE,
  mood: PEOPLE,
  chat: PEOPLE,
  trip: ['zeynep', 'mehmet'],
  timer: ['zeynep'],
  question: ['ayse', 'zeynep'],
  siren: ['ayse', 'zeynep'],
  // Not even the phone in danger shows it.
  sos: ['ayse'],
  med: ['ayse', 'zeynep', 'mehmet', 'selin'],
  card: ['ayse', 'zeynep', 'selin'],
  contact: ['zeynep'],
  talk: ['ayse', 'zeynep'],
  recording: ['ayse', 'zeynep'],
  // The place that waits for somebody. How to get in is only for admins, see below.
  invite: PEOPLE,
  quick: ['zeynep'],
  // Only we read it.
  report: [],
};

/** Whatever this person can get to see, by where it stands. */
async function everythingFor(who: TestMember, { things, people }: Furnished): Promise<Map<string, string>> {
  const seen = new Map<string, string>();
  for (const call of calls.filter(({ route }) => route.startsWith('GET '))) {
    const key = await keyOf(who, call);
    const { named } = requestOf(call, things);
    const about = named.includes('person') ? Object.values(people).map(({ id }) => id) : [things.person];
    for (const person of about) {
      for (const talk of named.includes('talk') ? [things.talk, things.family] : [things.talk]) {
        for (const query of call.query ? [call.query, undefined] : [undefined]) {
          const { status, body } = await ask(key, { ...call, query }, { ...things, person, talk });
          const [old = ''] = [seen.get(call.route)];
          if (status < 400) seen.set(call.route, `${old}\n${body}`);
        }
      }
    }
  }
  seen.set('the messages to the phone', JSON.stringify(who.phone.frames));
  seen.set('the open app', JSON.stringify(kit.events(who)));
  seen.set('mails', JSON.stringify(kit.mails(who.email)));
  return seen;
}

/** The words of this family in it, and where they stand. */
function wordsIn(seen: Map<string, string>, { word }: Furnished): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const [where, text] of seen) {
    for (const [, kind = ''] of text.matchAll(new RegExp(`${word('')}(\\w+)`, 'g'))) {
      const places = (found[kind] ??= []);
      if (!places.includes(where)) places.push(where);
    }
  }
  return found;
}

test('in the family everybody reads what is for them, and nothing else', async () => {
  for (const name of PEOPLE) {
    const seen = await everythingFor(ours.people[name], ours);
    const words = wordsIn(seen, ours);
    const expected = Object.keys(READERS).filter((kind) => READERS[kind]?.includes(name));
    expect({ name, reads: Object.keys(words).toSorted() }, JSON.stringify(words, null, 2)).toEqual({
      name,
      reads: expected.toSorted(),
    });
    const all = [...seen.values()].join('\n');
    for (const other of PEOPLE.filter((one) => one !== name)) {
      const { email, user, phone } = ours.people[other];
      const { accessToken, refreshToken, deviceToken } = user.tokens;
      const secrets = [email, phone.deviceId, accessToken, refreshToken, deviceToken];
      expect(
        secrets.filter((secret) => all.includes(secret)),
        `${other}, read by ${name}`,
      ).toEqual([]);
    }
    expect({ name, readsCode: all.includes(ours.things.code) }).toEqual({ name, readsCode: name === 'ayse' });
  }
});

/** Every position in it, as `[lat, lng]`. */
function positionsIn(text: string): [number, number][] {
  const number = String.raw`(-?\d+\.\d+)`;
  const forms = [`"lat":${number},"lng":${number}`, `\\[\\d+,${number},${number},`];
  return forms.flatMap((form) =>
    [...text.matchAll(new RegExp(form, 'g'))].map(([, lat, lng]): [number, number] => [
      Number(lat),
      Number(lng),
    ]),
  );
}
const isZeynep = ([lat, lng]: [number, number]) =>
  Math.abs(lat - ZEYNEP.lat) < 0.0002 && Math.abs(lng - ZEYNEP.lng) < 0.0002;

test('where Zeynep is stands nowhere for whoever may not see it, neither exactly nor by the name of a place', async () => {
  const seenBy: Person[] = [];
  for (const name of PEOPLE) {
    const text = [...(await everythingFor(ours.people[name], ours)).values()].join('\n');
    if (positionsIn(text).some(isZeynep)) seenBy.push(name);
  }
  // Kemal and Can by her choice, and a caregiver until she says otherwise.
  expect(seenBy).toEqual(PEOPLE.filter((name) => !['kemal', 'can', 'selin'].includes(name)));
}, 60_000);

test('in the family everybody else is refused, and what they cannot see does not exist for them', async () => {
  const before = await traces(ours);
  kit.clear();
  const wrong: string[] = [];
  for (const call of calls) {
    const { named } = requestOf(call, ours.things);
    const hidden = named.filter((kind) => !['family', 'person', 'friend'].includes(kind));
    for (const name of PEOPLE.filter((one) => !call.may.includes(one))) {
      const key = await keyOf(ours.people[name], call);
      const real = await ask(key, call, ours.things);
      const what = `${call.route} by ${name}: ${withoutIds(real).slice(0, 200)}`;
      // 410: a button of somebody else's phone. 400: somebody else's recording, beside words that are right.
      const isRefused = [403, 404, 410].includes(real.status) || (real.status === 400 && hidden.length > 1);
      if (!isRefused || real.body.includes('bizim-')) wrong.push(what);
      else if (call.knows.includes(name)) {
        if (real.status !== 403) wrong.push(`${what} and not 403`);
      } else if (!TELLS_IDS.includes(call.route)) {
        // Perhaps they see one of these things, and only the other does not exist for them.
        const missing: string[] = [];
        for (const kinds of [hidden, ...hidden.map((kind) => [kind])]) {
          const none = Object.fromEntries(kinds.map((kind) => [kind, nothing()[kind]]));
          missing.push(withoutIds(await ask(key, call, { ...ours.things, ...none })));
        }
        if (!missing.includes(withoutIds(real))) {
          wrong.push(`${what} and not ${missing.map((one) => one.slice(0, 200)).join(' or ')}`);
        }
      }
    }
  }
  await kit.settle();
  expect(wrong).toEqual([]);
  await expectUntouched(ours, before);
  expect(heard(ours)).toEqual([]);
});

/** Everything a phone or an open app can say over its connection. Whoever adds something says here how it is tried. */
const SPOKEN: Record<string, (things: Things) => object> = {
  // To the open app.
  watch: ({ family }) => ({ familyId: family, on: true }),
  typing: ({ talk }) => ({ conversationId: talk }),
  // To the phone. What a `call` may do is tried above, it goes the way of every other request.
  receipts: ({ envelope }) => ({ items: [{ id: envelope, state: 'answered', at: kit.clock.now() }] }),
  call: ({ sos }) => ({
    id: 'one',
    method: 'POST',
    path: `/device/sos/${sos}/end`,
    body: { reason: 'safe' },
  }),
};
/** They name nobody. */
const HARMLESS = ['auth', 'hello', 'network', 'ping', 'pong'];

test('over the live connections a stranger hears nothing and changes nothing', async () => {
  const kinds = [...ScreenFrame.options, ...PhoneFrame.options].map(({ shape }) => shape.type.value);
  expect(kinds.toSorted()).toEqual([...Object.keys(SPOKEN), ...HARMLESS].toSorted());

  const before = await traces(ours);
  kit.clear();
  const { ayse: elif } = theirs.people;
  for (const [type, about] of Object.entries(SPOKEN)) {
    const frame = { type, ...about(ours.things) };
    await elif.screen.say(frame);
    await elif.phone.say(frame);
    // Without saying first who it is, a connection is closed at the first word.
    const closed: number[] = [];
    const heardThere: string[] = [];
    const nobody = kit.server.screens.accept({
      send: (text) => void heardThere.push(text),
      close: (code) => void closed.push(code),
    });
    nobody.message(JSON.stringify(frame));
    await kit.settle();
    const isForScreens = ScreenFrame.options.some(({ shape }) => shape.type.value === type);
    expect({ type, closed, heardThere }).toEqual({
      type,
      closed: isForScreens ? [4401] : [],
      heardThere: [],
    });
    nobody.closed();
  }
  await expectUntouched(ours, before);
  expect(heard(ours)).toEqual([]);

  // What happens in the family now is no news for somebody who only knows its ids.
  kit.clear();
  const { zeynep, ayse } = ours.people;
  await zeynep.phone.at({ lat: ZEYNEP.lat + 0.01, lng: ZEYNEP.lng });
  await zeynep.post(`/conversations/${zeynep.familyId}/messages`, {
    id: randomUUID(),
    kind: 'text',
    body: 'bizim-news',
  });
  expect(kit.events(ayse).length).toBeGreaterThan(0);
  expect(heard(theirs)).toEqual([]);
});

test('whoever has left, was removed or is signed out finds nothing any more', async () => {
  const { ayse, zeynep, mehmet, selin } = ours.people;
  await leave(kit, mehmet);
  await ayse.delete(`/members/${selin.id}`);
  kit.clear();
  await zeynep.phone.at(ZEYNEP);
  await zeynep.post(`/conversations/${zeynep.familyId}/messages`, {
    id: randomUUID(),
    kind: 'text',
    body: 'bizim-chat',
  });
  await zeynep.post(`/trips/${ours.things.trip}/end`);

  const wrong: string[] = [];
  for (const who of [mehmet, selin]) {
    expect([...who.phone.received, ...kit.events(who)].map(({ type }) => type)).toEqual([]);
    const seen = await everythingFor(who, ours);
    // The file with everything about them says in which families they were, and whoever was removed reads from which.
    const words = { family: ['GET /v1/me/export', ...(who === selin ? ['GET /v1/notifications'] : [])] };
    expect({ who: who.name, words: wordsIn(seen, ours) }).toEqual({ who: who.name, words });
    for (const call of calls.filter(({ route }) => route.includes('/:fid'))) {
      const key = await keyOf(who, call);
      const real = withoutIds(await ask(key, call, ours.things));
      const missing = withoutIds(await ask(key, call, nothing()));
      if (real !== missing) wrong.push(`${call.route} by ${who.name}: ${real} and not ${missing}`);
    }
  }
  expect(wrong).toEqual([]);

  const keys = [await zeynep.user.bearer(), { authorization: `Device ${zeynep.user.tokens.deviceToken}` }];
  const { refreshToken } = zeynep.user.tokens;
  await kit.app.inject({ method: 'POST', url: '/v1/auth/logout', payload: { refreshToken } });
  await kit.settle();
  kit.clear();
  await ayse.post(`/conversations/${zeynep.familyId}/messages`, {
    id: randomUUID(),
    kind: 'text',
    body: 'bizim-chat',
  });
  expect(zeynep.phone.connected || zeynep.screen.connected).toBe(false);
  expect([...zeynep.phone.received, ...kit.events(zeynep)].map(({ type }) => type)).toEqual([]);
  for (const call of calls) {
    for (const key of keys) {
      const { status } = await ask(key, call, ours.things);
      if (status !== 401) wrong.push(`${call.route} after signing out: ${status}`);
    }
  }
  const renewed = await kit.app.inject({
    method: 'POST',
    url: '/v1/auth/refresh',
    payload: { refreshToken },
  });
  expect(renewed.statusCode).toBe(401);
  expect(wrong).toEqual([]);
}, 60_000);
