import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Duration } from '../../core/time.ts';
import { CALLS, requestOf } from '../../testing/calls.ts';
import { furnish } from '../../testing/furnished.ts';
import { createKit, type Kit } from '../../testing/kit.ts';
import { differences, fix, inOrder, north, plain, stories, type Told } from './testing.ts';

type Story = 'stopped long before' | 'made to stop it meanwhile' | 'signed out from her tablet meanwhile';

/**
 * A silent SOS also works on a phone whose protection is stopped, and stopping it meanwhile does not end the SOS. Ayşe
 * is left out and may be the one who has made Zeynep stop it. She sees a phone that is stopped, or one that has lost its
 * connection and is stopped once it is back, and nothing else: everything she can ask for and is told, for a day.
 */
async function ayseSees(kit: Kit, story: Story, isSilent: boolean): Promise<Told[]> {
  const { help, end, received } = stories(kit);
  const family = await furnish(kit, 'bizim');
  const { ayse, zeynep, mehmet } = family.people;
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
  await ayse.post(`/sirens/${family.things.siren}/stop`);
  await ayse.post(`/checkins/${family.things.question}/settle`);
  await zeynep.post(`/trips/${family.things.trip}/end`);
  const tablet =
    story === 'signed out from her tablet meanwhile' &&
    (await kit.user('Zeynep', { email: zeynep.email, kind: 'tablet' }));
  const beat = () => zeynep.phone.beat({ battery: { pct: 34, charging: false } });
  await beat();
  await kit.clock.advance('1m');

  /** When a tablet that is there has answered a ping is no news: a minute earlier or later is the same. */
  const evenly = (text: string) =>
    text.replaceAll(/"lastSeenAt":"([^"]+)"/g, (all, at: string) =>
      tablet && kit.clock.now().getTime() - Date.parse(at) < 5 * 60_000 ? '"lastSeenAt":"now"' : all,
    );
  const told: Told[] = [];
  const look = async (when: string) => {
    // A phone that comes back only to say that it is stopped may look well for a second. The last word counts.
    const presence = new Map(
      kit
        .events(ayse)
        .filter(({ type }) => type === 'presence.changed')
        .map(({ type, data }) => [data['memberId'], { type, data }]),
    );
    const heard = [
      ...received(ayse).map(({ type, notify, data }) => ({ type, notify, data })),
      ...kit
        .events(ayse)
        .filter(({ type }) => type !== 'presence.changed')
        .map(({ type, data }) => ({ type, data })),
      ...presence.values(),
    ].map((one) => evenly(plain(JSON.stringify(one), family)));
    told.push({ what: `what she is told, ${when}`, answer: '', heard: heard.toSorted() });
    for (const call of CALLS.filter(({ route }) => route.startsWith('GET /v1/families/'))) {
      const { request } = requestOf(call, family.things);
      const { statusCode, body } = await kit.app.inject({ ...request, headers: await ayse.user.bearer() });
      const answer = inOrder(evenly(plain(`${statusCode} ${body}`, family)));
      told.push({ what: `${call.route}, ${when}`, answer, heard: [] });
    }
    kit.clear();
  };

  const stop = (at = kit.clock.now()) => zeynep.phone.post('/pause', { at: at.toISOString(), paused: true });
  const wasStopped = story === 'stopped long before';
  if (wasStopped) {
    await stop();
    await zeynep.phone.offline();
    await kit.clock.advance('2h');
  }
  kit.clear();

  const id = randomUUID();
  if (isSilent) {
    await help(zeynep, { id, kind: 'silent', point: fix(north(100)) });
    if (wasStopped) await zeynep.phone.online();
  } else if (!wasStopped) await zeynep.phone.offline();
  await zeynep.screen.close();

  let metres = 100;
  const goOn = async (after: Duration) => {
    await kit.clock.advance(after);
    metres += 300;
    if (!isSilent) return;
    await zeynep.phone.at(north(metres), { source: 'live' });
    await beat();
  };
  // Before that nobody can tell a lost connection from one that is slow to answer.
  await goOn('5m');
  const pressedAt = kit.clock.now();
  if (tablet) await tablet.delete(`/me/devices/${zeynep.phone.deviceId}`);
  else if (isSilent && !wasStopped) await stop();
  await look('5 minutes later');
  for (const after of ['20m', '30m'] as const) {
    await goOn(after);
    await look(`${after} after that`);
  }

  // It is over, and now the phone does what was asked of it.
  if (isSilent) await end(zeynep, id);
  else if (!wasStopped && !tablet) {
    await zeynep.phone.online();
    await beat();
    await stop(pressedAt);
  }
  // It may still say a few words before it is silent again.
  if (wasStopped) await goOn('10s');
  if (isSilent || !wasStopped) await zeynep.phone.offline();
  for (const after of ['1m', '1h', '1d'] as const) {
    await kit.clock.advance(after);
    await look(`${after} after the end`);
  }
  return told;
}

const compared = async (story: Story) => {
  const both = [true, false].map(async (isSilent) => ayseSees(await createKit(), story, isSilent));
  const [silent, lost] = await Promise.all(both);
  return differences(silent ?? [], lost ?? []);
};

test('a silent SOS on a phone whose protection somebody makes her stop meanwhile', async () => {
  expect(await compared('made to stop it meanwhile')).toEqual([]);
}, 180_000);

test('a silent SOS on a phone whose protection was stopped long before', async () => {
  expect(await compared('stopped long before')).toEqual([]);
}, 180_000);

test('a silent SOS on a phone that somebody signs out from her tablet meanwhile', async () => {
  expect(await compared('signed out from her tablet meanwhile')).toEqual([]);
}, 180_000);

test('it speaks again on another day, or as soon as she starts it', async () => {
  const kit = await createKit();
  const { help, end } = stories(kit);
  const { ayse, zeynep } = await kit.family({ members: { ayse: 'owner', zeynep: 'adult', can: 'child' } });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: 'family', contacts: 'all' });
  const beat = (pct: number) => zeynep.phone.beat({ battery: { pct, charging: false } });
  const pause = (paused: boolean) =>
    zeynep.phone.post('/pause', { at: kit.clock.now().toISOString(), paused });
  const seen = async () => {
    const { members } = await ayse.get('');
    const { state, battery, lastSeenAt } = members.find(
      (one: { id: string }) => one.id === zeynep.id,
    ).presence;
    return { state, pct: battery.pct, lastSeenAt };
  };
  await beat(90);
  await pause(true);
  await zeynep.phone.offline();
  await kit.clock.advance('2h');
  const before = await seen();
  const { id } = await help(zeynep, { kind: 'silent', point: fix(north(100)) });
  await beat(40);
  await end(zeynep, id);
  // The last words of that evening.
  await kit.clock.advance('5m');
  await beat(39);
  expect(await seen()).toEqual(before);
  // Whoever needs help again in these minutes has a phone like any other.
  const loud = await help(zeynep, { point: fix(north(200)) });
  await beat(38);
  expect(await seen()).toMatchObject({ state: 'sos', pct: 38 });
  await end(zeynep, loud.id);

  // She opens the app the next morning.
  await kit.clock.advance('10h');
  await beat(70);
  const now = kit.clock.now().toISOString();
  expect(await seen()).toEqual({ state: 'paused', pct: 70, lastSeenAt: now });

  // Or starts the protection the moment it is over.
  const next = await help(zeynep, { kind: 'silent', point: fix(north(100)) });
  await end(zeynep, next.id);
  await pause(false);
  await beat(60);
  expect(await seen()).toMatchObject({ state: 'ok', pct: 60 });
}, 60_000);
