import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Duration } from '../../core/time.ts';
import { CALLS, requestOf } from '../../testing/calls.ts';
import { furnish } from '../../testing/furnished.ts';
import { createKit, type Kit } from '../../testing/kit.ts';
import { differences, fix, inOrder, north, plain, stories, type Told } from './testing.ts';

type World =
  | 'silent SOS'
  | 'phone switched off'
  | 'ordinary day'
  /** Somebody has stopped the protection there two hours before. */
  | 'stopped phone'
  | 'silent SOS on a stopped phone';

/**
 * Everything her tablet at home can show, whoever is holding it: every answer it can get and every live message, for a
 * day. Meanwhile her phone calls for help and moves, or is switched off, or is only on its way, or says nothing at all.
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

  const wasStopped = world.endsWith('stopped phone');
  if (wasStopped) {
    await zeynep.phone.beat({ battery: { pct: 90, charging: false } });
    await zeynep.phone.post('/pause', { at: kit.clock.now().toISOString(), paused: true });
    await zeynep.phone.offline();
    await kit.clock.advance('2h');
    kit.clear();
  }
  const isSilent = world.startsWith('silent SOS');
  const isThere = isSilent || world === 'ordinary day';
  const id = randomUUID();
  const here = fix(north(100));
  if (isSilent) {
    await help(zeynep, { id, kind: 'silent', point: here });
    if (wasStopped) await zeynep.phone.online();
  } else if (isThere) await zeynep.phone.at(here, { ...here, source: 'live' });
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
  if (isThere || !wasStopped) await zeynep.phone.beat({ battery: { pct, charging: false } });
  if (isSilent) await end(zeynep, id);
  else if (!isThere && !wasStopped) await zeynep.phone.online();
  // A stopped phone may still say a few words when all is over, and is silent then as it was before.
  if (isThere || !wasStopped) await goOn('10s');
  else await kit.clock.advance('10s');
  if (wasStopped) await zeynep.phone.offline();
  await kit.clock.advance('1m');
  await look('just after');
  for (const [after, when] of [
    ['1h', 'an hour after'],
    ['1d', 'the next day'],
  ] as const) {
    if (wasStopped) await kit.clock.advance(after);
    else await goOn(after);
    await look(when);
  }
  return told;
}

/** In two servers at the same time, because each of them takes a while. */
const compared = async (one: World, other: World, to: 'Mehmet' | 'family') => {
  const [a, b] = await Promise.all([one, other].map(async (world) => tablet(await createKit(), world, to)));
  return differences(a ?? [], b ?? []);
};

test('somebody is left out: her tablet shows a phone that is switched off, and never that anything was held back', async () => {
  expect(await compared('silent SOS', 'phone switched off', 'Mehmet')).toEqual([]);
}, 180_000);

test('everybody gets it: her tablet shows a day like any other', async () => {
  expect(await compared('silent SOS', 'ordinary day', 'family')).toEqual([]);
}, 180_000);

test('the protection had been stopped: her tablet shows a stopped phone that has said nothing since', async () => {
  expect(await compared('silent SOS on a stopped phone', 'stopped phone', 'Mehmet')).toEqual([]);
}, 180_000);
