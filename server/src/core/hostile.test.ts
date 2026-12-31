import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Json } from '../testing/client.ts';
import { CALLS, requestOf, type Call } from '../testing/calls.ts';
import { furnish, SCHOOL } from '../testing/furnished.ts';
import { createKit } from '../testing/kit.ts';

/**
 * Whatever somebody sends, the server refuses it or takes it, and never breaks over it. Every call there is, from the
 * same table as `closed.test.ts`, with each of its values replaced by what no app of ours would ever send.
 */
const kit = await createKit();
// So many calls at once are stopped by the limits, and that is not the question here.
Object.assign(kit.ctx.limits, { take: () => 99, check: () => undefined, allows: () => true });

const TEXTS = [
  '',
  ' ',
  'a\0b',
  '\ud800',
  '\u202eabc',
  'x'.repeat(200_000),
  "'; drop table users; --",
  '../../etc/passwd',
  '0001-01-01T00:00:00.000Z',
  '9999-12-31T23:59:59.999Z',
  '9999-12-31',
  '0000-01-01',
];
const NUMBERS = [-1, 0, 0.5, 2 ** 31, 2 ** 53, 1e308, -1e308];
const OTHERS = [null, true, {}, [], [[]], { a: { b: 'a\0b' } }, 12, 'text'];

type Path = (string | number)[];

/** Where in a body something stands. */
function placesIn(value: unknown, path: Path = []): { path: Path; value: unknown }[] {
  const here = path.length > 0 ? [{ path, value }] : [];
  if (value === null || typeof value !== 'object') return here;
  // One of a list is as good as the others.
  const inside = Array.isArray(value) ? Object.entries(value.slice(0, 1)) : Object.entries(value);
  return [
    ...here,
    ...inside.flatMap(([key, one]) => placesIn(one, [...path, Array.isArray(value) ? Number(key) : key])),
  ];
}

/** The same with something else in this place. */
function replaced(body: unknown, [key, ...rest]: Path, value: unknown): unknown {
  if (key === undefined) return value;
  if (Array.isArray(body)) return body.map((one, i) => (i === key ? replaced(one, rest, value) : one));
  const before = body as Record<string, unknown>;
  return { ...before, [key]: replaced(before[key], rest, value) };
}

const insteadOf = (value: unknown): unknown[] => {
  if (typeof value === 'string') return [...TEXTS, ...OTHERS];
  if (typeof value === 'number') return [...NUMBERS, ...OTHERS];
  if (Array.isArray(value)) return [...OTHERS, Array.from({ length: 5000 }, () => value[0] ?? 'x')];
  return [...OTHERS, ...TEXTS.slice(0, 4), ...NUMBERS];
};

test('nothing that anybody sends breaks a call', async () => {
  const { people, things } = await furnish(kit, 'bizim');
  const broken = new Set<string>();
  let sent = 0;

  const send = async (
    call: Call,
    change: { query?: Record<string, string>; payload?: unknown },
    what: string,
  ) => {
    const { request } = requestOf(call, things);
    const who = people[call.may[0] ?? 'zeynep'];
    const key = call.route.includes('/v1/device/')
      ? { authorization: `Device ${who.user.tokens.deviceToken}` }
      : await who.user.bearer();
    const payload = 'payload' in change ? JSON.stringify(change.payload) : undefined;
    const { statusCode } = await kit.app.inject({
      method: request.method,
      url: request.url,
      query: change.query ?? request.query,
      headers: { ...key, ...(payload !== undefined && { 'content-type': 'application/json' }) },
      payload,
    });
    sent += 1;
    if (statusCode >= 500) broken.add(`${call.route} ${what}: ${statusCode}`);
  };
  const short = (value: unknown) => JSON.stringify(value).slice(0, 40);

  for (const call of CALLS) {
    if (call.file) continue;
    const { request } = requestOf(call, things);
    for (const [name, value] of Object.entries(request.query ?? {})) {
      for (const text of TEXTS.filter(({ length }) => length < 1000)) {
        await send(
          call,
          { query: { ...request.query, [name]: text } },
          `?${name}=${short(text)} not ${value}`,
        );
      }
    }
    const body = request.payload as Json | undefined;
    if (body === undefined) continue;
    for (const { path, value } of placesIn(JSON.parse(JSON.stringify(body)))) {
      for (const other of insteadOf(value)) {
        await send(call, { payload: replaced(body, path, other) }, `${path.join('.')} = ${short(other)}`);
      }
    }
    for (const whole of OTHERS) await send(call, { payload: whole }, `whole body ${short(whole)}`);
    await kit.settle();
  }

  expect(sent).toBeGreaterThan(2000);
  expect([...broken]).toEqual([]);
  expect(kit.errors()).toEqual([]);
}, 600_000);

test('nor does an address', async () => {
  const { people } = await furnish(kit, 'komsu');
  const key = await people.zeynep.user.bearer();
  const odd = ['%00', '%', '..%2f..', 'a'.repeat(5000), 'null', '0', '%ff', "'"];
  const broken: string[] = [];
  for (const { route } of CALLS) {
    const [method = '', path = ''] = route.split(' ');
    if (!path.includes(':')) continue;
    for (const one of odd) {
      const headers = path.startsWith('/v1/device/')
        ? { authorization: `Device ${people.zeynep.user.tokens.deviceToken}` }
        : key;
      const url = path.replaceAll(/:\w+/g, one);
      const { statusCode } = await kit.app.inject({ method: method as 'GET', url, headers });
      if (statusCode >= 500 || statusCode < 400) broken.push(`${method} ${url.slice(0, 80)}: ${statusCode}`);
    }
  }
  expect(broken).toEqual([]);
  expect(kit.errors()).toEqual([]);
}, 300_000);

test('an SOS and a batch of positions arrive, whatever stands in one of their details', async () => {
  const { zeynep, mehmet } = (await furnish(kit, 'yedek')).people;
  const at = kit.clock.now().toISOString();
  await zeynep.phone.post('/sos', {
    id: randomUUID(),
    kind: 'sos',
    at,
    point: null,
    note: 'im\0dat',
    smsSentTo: [],
  });
  await kit.settle();
  expect(kit.pushes(mehmet, 'sos.start').at(-1)?.notify?.body).toContain('imdat');

  await kit.clock.advance('1m');
  const point = {
    ...SCHOOL,
    at: kit.clock.now().toISOString(),
    accuracy: 10,
    motion: 'walking',
    source: 'moving',
    mock: false,
  };
  await zeynep.phone.post('/locations', {
    points: [{ ...point, speed: 1e308, heading: null, altitude: -1e308 }],
    battery: null,
  });
  expect(
    (await kit.ctx.positions.current(await mehmet.me(), [await zeynep.me()])).items[0]?.point,
  ).toMatchObject({
    lat: SCHOOL.lat,
    speed: 1_000_000,
    altitude: -1_000_000,
  });
}, 60_000);
