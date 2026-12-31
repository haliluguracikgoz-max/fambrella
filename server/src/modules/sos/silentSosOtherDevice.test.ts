import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Duration } from '../../core/time.ts';
import { CALLS, requestOf } from '../../testing/calls.ts';
import { furnish } from '../../testing/furnished.ts';
import { createKit, type Kit } from '../../testing/kit.ts';
import { fix, inOrder, north, plain, stories, type Told } from './testing.ts';

type World = 'silent SOS' | 'phone switched off' | 'ordinary day';

/**
 * Everything her tablet at home can show, whoever is holding it: every answer it can get and every live message, for a
 * day. Meanwhile her phone calls for help and moves, or is switched off, or is only on its way.
 */
async function tablet(kit: Kit, world: World, to: 'Mehmet' | 'family'): Promise<Told[]> {
  const { help, end } = stories(kit);
  const family = await furnish(kit, 'bizim');
  const { ayse, zeynep, mehmet } = family.people;
  const other = await kit.user('Zeynep', { email: zeynep.email, kind: 'tablet' });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, {
    to: to === 'family' ? to : [mehmet.id],
    contacts: 'all',
  });
  await ayse.post(`/sirens/${family.things.siren}/stop`);
  await ayse.post(`/checkins/${family.things.question}/settle`);
  await kit.clock.advance('1m');
  kit.clear();

  const told: Told[] = [];
  const look = async (when: string) => {
    const heard = [
      ...other.screen.events,
      // What else its notifications say or keep back meanwhile stands in `docs/api/device.md`.
      ...other.phone.received.filter(({ type }) => /^(sos|live)\./.test(type)),
    ].map(({ type, data }) => plain(JSON.stringify({ type, data }), family));
    told.push({ what: `live messages, ${when}`, answer: '', heard: heard.toSorted() });
    for (const call of CALLS.filter(({ route }) => route.startsWith('GET '))) {
      const { request } = requestOf(call, family.things);
      const key = call.route.includes('/v1/device/')
        ? { authorization: `Device ${other.tokens.deviceToken}` }
        : await other.bearer();
      const { statusCode, body } = await kit.app.inject({ ...request, headers: key });
      // The tablet itself is there all the time, and says so with everything it gets.
      const others = body
        .replaceAll(/"lastSeenAt":"[^"]+","current":true/g, '"current":true')
        // Reminders are silent there meanwhile: `silentSosDevices.test.ts`.
        .replaceAll(/"sound":"(none|soft|urgent)"/g, '"sound"');
      const answer = inOrder(plain(`${statusCode} ${others}`, family));
      told.push({ what: `${call.route}, ${when}`, answer, heard: [] });
    }
    kit.clear();
  };

  const isThere = world !== 'phone switched off';
  const id = randomUUID();
  const here = fix(north(100));
  if (world === 'silent SOS') await help(zeynep, { id, kind: 'silent', point: here });
  else if (isThere) await zeynep.phone.at(here, { ...here, source: 'live' });
  else await zeynep.phone.offline();
  await zeynep.screen.close();

  let metres = 100;
  let pct = 80;
  const goOn = async (after: Duration) => {
    await kit.clock.advance(after);
    metres += 300;
    pct -= 1;
    await zeynep.phone.at(north(metres), { source: 'live' });
    await zeynep.phone.beat({ battery: { pct, charging: false } });
  };
  for (const after of ['1m', '4m', '20m', '30m'] as const) {
    if (isThere) await goOn(after);
    else {
      await kit.clock.advance(after);
      metres += 300;
      pct -= 1;
    }
    if (after === '4m') {
      const message = { id: randomUUID(), kind: 'text', body: 'bizim-chat' };
      await ayse.post(`/conversations/${family.things.talk}/messages`, message);
    }
    await look(`${after} later`);
  }

  // It has been charged by then, and whatever connects again says that first.
  pct = 80;
  await zeynep.phone.beat({ battery: { pct, charging: false } });
  if (world === 'silent SOS') await end(zeynep, id);
  else if (!isThere) await zeynep.phone.online();
  await goOn('10s');
  await kit.clock.advance('1m');
  await look('just after');
  await goOn('1h');
  await look('an hour after');
  await goOn('1d');
  await look('the next day');
  return told;
}

/** What is not the same, in a few words: the first place where the two part. */
async function differences(a: Promise<Told[]>, b: Promise<Told[]>): Promise<string[]> {
  const [one, other] = [await a, await b];
  expect(one.length).toBeGreaterThan(200);
  expect(one).toHaveLength(other.length);
  return one.flatMap(({ what, ...told }, i) => {
    const { what: _, ...expected } = other[i] ?? { what };
    const [is, should] = [JSON.stringify(told), JSON.stringify(expected)];
    if (is === should) return [];
    let at = 0;
    while (is[at] === should[at]) at += 1;
    const from = Math.max(0, at - 60);
    return [`${what}: ${is.slice(from, from + 160)} and not ${should.slice(from, from + 160)}`];
  });
}

test('somebody is left out: her tablet shows a phone that is switched off, and never that anything was held back', async () => {
  const silent = createKit().then((kit) => tablet(kit, 'silent SOS', 'Mehmet'));
  const off = createKit().then((kit) => tablet(kit, 'phone switched off', 'Mehmet'));
  expect(await differences(silent, off)).toEqual([]);
}, 180_000);

test('everybody gets it: her tablet shows a day like any other', async () => {
  const silent = createKit().then((kit) => tablet(kit, 'silent SOS', 'family'));
  const ordinary = createKit().then((kit) => tablet(kit, 'ordinary day', 'family'));
  expect(await differences(silent, ordinary)).toEqual([]);
}, 180_000);
