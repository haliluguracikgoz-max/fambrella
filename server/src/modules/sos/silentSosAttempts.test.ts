import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { CALLS, ENDINGS, requestOf } from '../../testing/calls.ts';
import { furnish, type Furnished } from '../../testing/furnished.ts';
import { createKit, type Kit } from '../../testing/kit.ts';
import { fix, HOME, north, stories } from './testing.ts';

/**
 * Ayşe owns the family and is the danger. Zeynep has left her out of the silent SOS and calls for help. Now Ayşe does
 * whatever the server lets anybody do, to Zeynep and to everything that is hers: every call there is, one after the
 * other, up to throwing her out. In a second world, where Zeynep's phone has only lost its connection, she does exactly
 * the same. Every answer and everything she is told has to be the same in both, otherwise she has found out.
 */
interface Told {
  what: string;
  answer: string;
  heard: string[];
}

/** Names instead of ids, which are different in every world, and nothing of what is a secret of its own. */
function plain(text: string, { people, things }: Furnished): string {
  let told = text;
  const known = [
    ...Object.entries(things),
    ...Object.entries(people).flatMap(([name, { id, userId }]) => [
      [name, id],
      [`user of ${name}`, userId],
    ]),
  ];
  for (const [name, id] of known) told = told.replaceAll(String(id), String(name));
  return told
    .replaceAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')
    .replaceAll(/"[\w-]{40,}(\.[\w-]+)*"/g, '"token"')
    .replaceAll(/"code":"\w+"|\/i\/\w+/g, 'code')
    .replaceAll(/[\w.]+@example\.com/g, 'address')
    .replaceAll(/"(configVersion|version)":\d+/g, '"version"')
    .replaceAll(/"myCircle":\{[^}]*\}/g, '"myCircle":"her own"');
}

async function live(kit: Kit, isSilent: boolean): Promise<Told[]> {
  const { help, end } = stories(kit);
  const family = await furnish(kit, 'bizim');
  const { ayse, zeynep, mehmet } = family.people;
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
  await ayse.phone.at(HOME);
  await kit.clock.advance('1m');
  kit.clear();

  const told: Told[] = [];
  const note = (what: string, answer: string) => {
    const heard = [
      ...ayse.phone.received.map(({ type, notify, data, at }) => ({ type, notify, data, at })),
      ...kit.events(ayse).map(({ type, data, at }) => ({ type, data, at })),
      ...kit.mails(ayse.email).map(({ subject, text }) => ({ subject, text })),
    ];
    told.push({
      what,
      answer: plain(answer, family),
      heard: heard.map((one) => plain(JSON.stringify(one), family)).toSorted(),
    });
    kit.clear();
  };

  const sosId = randomUUID();
  if (isSilent) await help(zeynep, { id: sosId, kind: 'silent', point: fix(north(100)) });
  else await zeynep.phone.offline();
  note('it begins', '');

  let metres = 100;
  for (const call of [...CALLS, ...ENDINGS]) {
    // With them she would leave herself, and there would be nothing more to see.
    if (['DELETE /v1/me', 'POST /v1/families/:fid/leave'].includes(call.route)) continue;
    if (call.route === 'DELETE /v1/families/:fid') continue;
    const { request } = requestOf(call, family.things);
    const key = call.route.includes('/v1/device/')
      ? { authorization: `Device ${ayse.user.tokens.deviceToken}` }
      : await ayse.user.bearer();
    const { statusCode, body } = await kit.app.inject({
      ...request,
      headers: { ...request.headers, ...key },
    });
    await kit.settle();
    // Whoever is in danger moves, reads and types meanwhile, and help is on its way.
    metres += 50;
    if (isSilent && !call.route.startsWith('DELETE')) {
      await zeynep.phone.at(north(metres));
      await zeynep.phone.beat({ battery: { pct: 12, charging: false } });
      await zeynep.screen.say({ type: 'typing', conversationId: family.things.talk });
    }
    await kit.clock.advance('11s');
    note(call.route, `${statusCode} ${body}`);
  }

  if (isSilent) await end(zeynep, sosId);
  else await zeynep.phone.online();
  await zeynep.phone.beat();
  await kit.clock.advance('1m');
  note('it is over', '');
  return told;
}

test('whatever Ayşe tries, she gets the answers of somebody whose daughter has lost her connection', async () => {
  const silent = await live(await createKit(), true);
  const lost = await live(await createKit(), false);
  expect(silent.length).toBeGreaterThan(100);
  for (const [i, one] of silent.entries()) expect.soft(one).toEqual(lost[i]);
}, 120_000);

/** Everything her tablet at home can show, while her phone is on its way and calls for help or not. */
async function tablet(kit: Kit, isSilent: boolean): Promise<Told[]> {
  const { help, end } = stories(kit);
  const family = await furnish(kit, 'bizim');
  const { zeynep, mehmet } = family.people;
  const { email } = zeynep;
  const other = await kit.user('Zeynep', { email, kind: 'tablet' });
  await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: [mehmet.id], contacts: 'all' });
  await kit.clock.advance('1m');

  const told: Told[] = [];
  const look = async (when: string) => {
    for (const call of CALLS.filter(({ route }) => route.startsWith('GET '))) {
      const { request } = requestOf(call, family.things);
      const key = call.route.includes('/v1/device/')
        ? { authorization: `Device ${other.tokens.deviceToken}` }
        : await other.bearer();
      const { statusCode, body } = await kit.app.inject({ ...request, headers: key });
      told.push({ what: `${call.route} ${when}`, answer: `${statusCode} ${plain(body, family)}`, heard: [] });
    }
  };
  const walk = async (metres: number) => {
    await zeynep.phone.at(north(metres));
    await zeynep.phone.beat({ battery: { pct: 12, charging: false } });
    await kit.clock.advance('1m');
  };

  const sosId = randomUUID();
  if (isSilent) await help(zeynep, { id: sosId, kind: 'silent', point: fix(north(100)) });
  await walk(200);
  await look('while it runs');
  if (isSilent) await end(zeynep, sosId);
  await walk(400);
  await look('afterwards');
  return told;
}

test('her own tablet shows nothing, whoever is holding it', async () => {
  const silent = await tablet(await createKit(), true);
  const ordinary = await tablet(await createKit(), false);
  expect(silent.length).toBeGreaterThan(50);
  for (const [i, one] of silent.entries()) expect.soft(one).toEqual(ordinary[i]);
}, 120_000);
