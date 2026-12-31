import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { CALLS, ENDINGS, requestOf, type Call } from '../testing/calls.ts';
import { furnish, type Furnished } from '../testing/furnished.ts';
import { createKit, type Kit } from '../testing/kit.ts';
import { differences, inOrder, plain, type Told } from '../modules/sos/testing.ts';

/**
 * A phone on a bad connection sends a call again because it has not heard the answer, a finger taps twice, and two
 * devices do the same at the same moment. Whatever comes three times at once counts once: every call there is, in one
 * world sent once and in the other three times. After each of them every table has as many rows in both, and at the end
 * everybody reads the same.
 */

/** Two uploads are two files, and what nothing uses is gone after a week. */
const NEW_EACH_TIME = ['media'];

async function world(times: number) {
  const kit = await createKit();
  Object.assign(kit.ctx.limits, { take: () => 99, check: () => undefined, allows: () => true });
  return { kit, times, family: await furnish(kit, 'bizim') };
}

async function rows(kit: Kit): Promise<Record<string, number>> {
  const names = await kit.ctx.db.execute<{ name: string }>(
    sql`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`,
  );
  const each = names.rows
    .filter(({ name }) => !NEW_EACH_TIME.includes(name))
    .map(({ name }) => {
      // Only what somebody is told. The rest asks a phone to look again, or takes a card away that is gone.
      const which = name === 'envelopes' ? sql`where jsonb_typeof(body->'notify') = 'object'` : sql``;
      return sql`select ${name}::text as name, count(*)::int as rows from ${sql.identifier(name)} ${which}`;
    });
  const counted = await kit.ctx.db.execute<{ name: string; rows: number }>(sql.join(each, sql` union all `));
  return Object.fromEntries(counted.rows.map(({ name, rows }) => [name, rows]));
}

async function send(kit: Kit, times: number, { people, things }: Furnished, call: Call): Promise<number[]> {
  const { request } = requestOf(call, things);
  // As the app does: more time on top of the end that the person sees.
  if (call.route.endsWith('/extend'))
    request.payload = {
      ...request.payload,
      endsAt: (await people.zeynep.get(`/timers/${things.timer}`)).endsAt,
    };
  // Mehmet where he may: whoever owns a family has to hand it over before they go.
  const who =
    people[call.may.includes('mehmet') && ENDINGS.includes(call) ? 'mehmet' : (call.may[0] ?? 'zeynep')];
  const key = call.route.includes('/v1/device/')
    ? { authorization: `Device ${who.user.tokens.deviceToken}` }
    : await who.user.bearer();
  const answers = await Promise.all(
    Array.from({ length: times }, () =>
      kit.app.inject({ ...request, headers: { ...request.headers, ...key } }),
    ),
  );
  await kit.settle();
  return answers.map(({ statusCode }) => statusCode);
}

/** Everything everybody can read. */
async function reads({ kit, family }: Awaited<ReturnType<typeof world>>): Promise<Told[]> {
  const told: Told[] = [];
  for (const [name, { user }] of Object.entries(family.people)) {
    for (const { route, ...call } of CALLS.filter(({ route }) => route.startsWith('GET /v1/families/'))) {
      const { request } = requestOf({ route, ...call }, family.things);
      const { statusCode, body } = await kit.app.inject({ ...request, headers: await user.bearer() });
      told.push({
        what: `${route} as ${name}`,
        // Where a circle lies around somebody who shares only roughly is different for every account.
        answer: inOrder(plain(`${statusCode} ${body}`, family)).replaceAll(
          /"lat":[\d.]+,"lng":[\d.]+(?=[^}]*"accuracy":1500\b)/g,
          '"roughly":"there"',
        ),
        heard: [],
      });
    }
  }
  return told;
}

test('what comes three times at the same moment counts once', async () => {
  const [once, thrice] = [await world(1), await world(3)];
  const wrong: string[] = [];
  let before = [await rows(once.kit), await rows(thrice.kit)];
  expect(before[1]).toEqual(before[0]);
  for (const call of CALLS) {
    const [expected = 0] = await send(once.kit, 1, once.family, call);
    const got = await send(thrice.kit, 3, thrice.family, call);
    // One of them may find that it is done already, but the caller must not take that for "it did not work".
    if (!got.includes(expected) || got.some((code) => code >= 500))
      wrong.push(`${call.route}: ${got.join(', ')} and not ${expected}`);
    const now = [await rows(once.kit), await rows(thrice.kit)];
    // Whoever tries out three times whether the phone rings hears it three times.
    if (!call.route.endsWith('/protection/test'))
      for (const name of Object.keys(now[0] ?? {})) {
        const [one, three] = now.map((all, i) => (all[name] ?? 0) - (before[i]?.[name] ?? 0));
        if (one !== three) wrong.push(`${call.route}: ${three} rows in ${name} and not ${one}`);
      }
    before = now;
  }
  expect(wrong).toEqual([]);
  expect(differences(await reads(thrice), await reads(once))).toEqual([]);
  for (const { kit } of [once, thrice]) expect(kit.errors()).toEqual([]);
}, 600_000);

test('nor does what ends something break when it comes three times', async () => {
  const wrong: string[] = [];
  for (const call of ENDINGS) {
    const { kit, family } = await world(3);
    const got = await send(kit, 3, family, call);
    if (!got.some((code) => code < 300) || got.some((code) => code >= 500))
      wrong.push(`${call.route}: ${got.join(', ')}`);
    expect(kit.errors()).toEqual([]);
  }
  expect(wrong).toEqual([]);
}, 300_000);
