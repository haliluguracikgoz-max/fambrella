import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Duration } from '../../core/time.ts';
import { CALLS, requestOf } from '../../testing/calls.ts';
import { furnish, type Furnished } from '../../testing/furnished.ts';
import { createKit, type Kit, type TestUser } from '../../testing/kit.ts';
import { differences, fix, inOrder, north, plain, stories, type Told } from './testing.ts';

/**
 * Somebody goes out of the family while a silent SOS runs. Zeynep is on her way, and Mehmet, who follows her, has been
 * told that her safety timer has run out. He and Ayşe are left out of the SOS, only Kemal gets it. Before anybody goes,
 * her phone ends the trip in silence and starts another one that only Kemal may see.
 *
 * In the other world her phone is switched off. What Mehmet, Ayşe and whoever holds her tablet see and hear must be the
 * same in both.
 */
type World = 'silent SOS' | 'phone switched off';
type Goes = (family: Furnished, tablet: TestUser) => PromiseLike<unknown>;

async function live(kit: Kit, world: World, goes: Goes): Promise<Told[]> {
  const { help, end } = stories(kit);
  const family = await furnish(kit, 'bizim');
  const { ayse, zeynep, mehmet, kemal } = family.people;
  const tablet = await kit.user('Zeynep', { email: zeynep.email, kind: 'tablet' });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [kemal.id], contacts: 'all' });
  await ayse.post(`/sirens/${family.things.siren}/stop`);
  await ayse.post(`/checkins/${family.things.question}/settle`);
  await kit.clock.advance('122m');
  expect(kit.pushes(mehmet, 'timer.alert')).toHaveLength(1);
  await zeynep.phone.at(north(100), { source: 'live' });
  await zeynep.phone.beat();
  await kit.clock.advance('5s');
  kit.clear();

  const isThere = world === 'silent SOS';
  const told: Told[] = [];
  const look = async (when: string) => {
    for (const [name, who] of Object.entries({ Mehmet: mehmet.user, Ayşe: ayse.user, tablet })) {
      const heard = [
        ...who.screen.events.map(({ type, data }) => ({ type, data })),
        // That there is a new configuration nobody sees, and how loud something is on the tablet stands in
        // `docs/api/device.md`.
        ...who.phone.received
          .filter(({ type }) => type !== 'config.changed')
          .map(({ type, data: { quiet: _, ...data }, notify }) => ({
            type,
            data,
            read: notify && [notify.title, notify.body, notify.link],
          })),
      ].map((one) => plain(JSON.stringify(one), family));
      told.push({ what: `${name} hears, ${when}`, answer: '', heard: heard.toSorted() });
      for (const call of CALLS.filter(({ route }) => route.startsWith('GET '))) {
        const { request } = requestOf(call, family.things);
        const key = call.route.includes('/v1/device/')
          ? { authorization: `Device ${who.tokens.deviceToken}` }
          : await who.bearer();
        const { statusCode, body } = await kit.app.inject({ ...request, headers: key });
        const others = body
          .replaceAll(/"lastSeenAt":"[^"]+","current":true/g, '"current":true')
          .replaceAll(/"sound":"(none|soft|urgent)"/g, '"sound"');
        const answer = inOrder(plain(`${statusCode} ${others}`, family));
        told.push({ what: `${name}: ${call.route}, ${when}`, answer, heard: [] });
      }
    }
    kit.clear();
  };

  const id = randomUUID();
  if (isThere) await help(zeynep, { id, kind: 'silent', point: fix(north(100)) });
  else await zeynep.phone.offline();
  await zeynep.screen.close();
  let metres = 100;
  const goOn = async (after: Duration, isHeard = isThere) => {
    await kit.clock.advance(after);
    metres += 300;
    if (!isHeard) return;
    await zeynep.phone.at(north(metres), { source: 'live' });
    await zeynep.phone.beat();
  };
  await goOn('3m');
  const second = randomUUID();
  if (isThere) {
    await zeynep.post(`/trips/${family.things.trip}/end`);
    await zeynep.post('/trips', {
      id: second,
      dest: { name: 'Karakol', ...north(5000) },
      followerIds: [kemal.id],
    });
  }
  await goOn('2m');
  await look('before');

  await goes(family, tablet);
  await kit.settle();
  await look('at once');
  await goOn('5m');
  await look('five minutes later');
  await goOn('46m');
  await look('when nothing was heard for long');

  if (isThere) {
    // As long as she is in the family. Otherwise it was over when she had to go.
    await zeynep.post(`/trips/${second}/end`).raw();
    await end(zeynep, id);
  } else await zeynep.phone.online();
  await goOn('10s', true);
  await kit.clock.advance('1m');
  await look('when it is over');
  await goOn('4h', true);
  await look('hours later');
  return told;
}

const WAYS: Record<string, Goes> = {
  'Ayşe removes her': ({ people: { ayse, zeynep } }) => ayse.delete(`/members/${zeynep.id}`),
  'Ayşe deletes the family': ({ people: { ayse } }) => ayse.user.delete(`/families/${ayse.familyId}`),
  'she leaves on her tablet': ({ people: { zeynep } }, tablet) =>
    tablet.post(`/families/${zeynep.familyId}/leave`),
  'Mehmet is removed, the only one who had heard of her': ({ people: { ayse, mehmet } }) =>
    ayse.delete(`/members/${mehmet.id}`),
};

test.for(Object.entries(WAYS))(
  '%s: nobody who is left out can tell',
  { timeout: 300_000 },
  async ([, goes]) => {
    const silent = createKit().then((kit) => live(kit, 'silent SOS', goes));
    const off = createKit().then((kit) => live(kit, 'phone switched off', goes));
    expect(differences(await silent, await off)).toEqual([]);
  },
);
