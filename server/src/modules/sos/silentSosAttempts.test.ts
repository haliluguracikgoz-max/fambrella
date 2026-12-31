import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { CALLS, ENDINGS, requestOf, type Call } from '../../testing/calls.ts';
import { furnish } from '../../testing/furnished.ts';
import { createKit, type Kit } from '../../testing/kit.ts';
import { fix, HOME, inOrder, north, plain, stories, type Told } from './testing.ts';

/**
 * Ayşe owns the family and is the danger. Zeynep has left her out of the silent SOS and calls for help. Now Ayşe does
 * whatever the server lets anybody do, to Zeynep and to everything that is hers: every call there is, one after the
 * other, up to throwing her out. In a second world, where Zeynep's phone has only lost its connection, she does exactly
 * the same. Every answer and everything she is told has to be the same in both, otherwise she has found out.
 */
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
      // Which phone rings first when she calls for help herself is different every time. The last word counts.
      ...ayse.phone.received
        .filter(({ type, data }) => type !== 'sos.reach' || data['complete'] === true)
        .map(({ type, notify, data, at }) => ({ type, notify, data, at })),
      ...kit.events(ayse).map(({ type, data, at }) => ({ type, data, at })),
      ...kit.mails(ayse.email).map(({ subject, text }) => ({ subject, text })),
    ];
    told.push({
      what,
      answer: inOrder(plain(answer, family)),
      heard: heard.map((one) => plain(JSON.stringify(one), family)).toSorted(),
    });
    kit.clear();
  };
  const tries = async (call: Call, when: string) => {
    const { request } = requestOf(call, family.things);
    const key = call.route.includes('/v1/device/')
      ? { authorization: `Device ${ayse.user.tokens.deviceToken}` }
      : await ayse.user.bearer();
    const { statusCode, body } = await kit.app.inject({
      ...request,
      headers: { ...request.headers, ...key },
    });
    await kit.settle();
    return () => note(`${call.route} ${when}`, `${statusCode} ${body}`);
  };

  let metres = 100;
  const hides = async (calls: Call[], when: string) => {
    const id = randomUUID();
    if (isSilent) await help(zeynep, { id, kind: 'silent', point: fix(north(metres)) });
    else await zeynep.phone.offline();
    note(`it begins ${when}`, '');
    for (const call of calls) {
      const done = await tries(call, when);
      // Whoever is in danger moves, reads and types meanwhile, and help is on its way.
      metres += 50;
      if (isSilent && zeynep.screen.connected) {
        await zeynep.phone.at(north(metres));
        await zeynep.phone.beat();
        await zeynep.screen.say({ type: 'typing', conversationId: family.things.talk });
      }
      await kit.clock.advance('11s');
      done();
    }
    // A siren of the last ten minutes rings on a phone that comes back, but never on one that was hiding.
    await kit.clock.advance('10m');
    note(`before the end ${when}`, '');
    if (isSilent) await end(zeynep, id);
    else await zeynep.phone.online();
    await zeynep.phone.at(north(metres));
    await zeynep.phone.beat();
    await kit.clock.advance('2m');
    note(`it is over ${when}`, '');
    for (const call of CALLS.filter(({ route }) => route.startsWith('GET ')))
      (await tries(call, `after ${when}`))();
  };

  await hides(CALLS, 'the first time');
  // With the others she would leave herself, and there would be nothing more to see.
  const THROWN_OUT = ENDINGS.filter(({ route }) => route.includes('/members/:mid'));
  await hides(THROWN_OUT, 'when she throws her out');
  return told;
}

test('whatever Ayşe tries, she gets the answers of somebody whose daughter has lost her connection', async () => {
  const silent = await live(await createKit(), true);
  const lost = await live(await createKit(), false);
  expect(silent.length).toBeGreaterThan(150);
  expect(silent).toHaveLength(lost.length);
  for (const [i, one] of silent.entries()) expect.soft(one).toEqual(lost[i]);
}, 180_000);
