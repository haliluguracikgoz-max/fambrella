import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { localTime, plus, type Duration } from '../../core/time.ts';
import { notifications, places } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import type { Furnished } from '../../testing/furnished.ts';
import type { Kit, Push, TestMember, TestUser } from '../../testing/kit.ts';
import { join } from '../families/membership.ts';

/** Helpers for the stories of this module. */

export const HOME = { lat: 40.9789, lng: 29.035 };
/** Metres to the north of our home. */
export const north = (metres: number) => ({ lat: HOME.lat + metres / 111_195, lng: HOME.lng });
/** 1.2 km from home. */
export const SCHOOL = north(1200);
/** Further than any family is close by. */
export const FAR = north(40_000);

/** A fix as the phone in danger sends it. */
export const fix = (point: { lat: number; lng: number }, more: Json = {}) => ({
  ...point,
  accuracy: 8,
  speed: null,
  heading: null,
  altitude: null,
  motion: 'unknown',
  source: 'sos',
  mock: false,
  ...more,
});

export function stories(kit: Kit) {
  const now = () => kit.clock.now().toISOString();

  return {
    /** The phone of this person calls for help, as its native code does. Answers what the server says to the phone. */
    help: async (
      who: { phone: TestMember['phone'] },
      { id = randomUUID(), ...more }: Json = {},
    ): Promise<{ id: string; items: Json[] }> => {
      const at = more.at ?? now();
      const body = { kind: 'sos', point: null, note: null, smsSentTo: [], ...more, id, at };
      const { items } = await who.phone.post('/sos', body);
      return { id: items[0]?.id ?? id, items };
    },

    /** The person says on the phone that it is over. */
    end: async (who: { phone: TestMember['phone'] }, id: string, reason = 'safe'): Promise<void> => {
      await who.phone.post(`/sos/${id}/end`, { reason });
    },

    /** Moments of a story, counted from this one: `at('20s')`, `at.local()`. */
    from: () => {
      const start = kit.clock.now();
      const at = (after: Duration = '0s') => plus(start, after).toISOString();
      return Object.assign(at, {
        sec: (after: Duration = '0s') => plus(start, after).getTime() / 1000,
        local: () => localTime(start, 'Europe/Istanbul'),
      });
    },

    /** The alarms that came to this phone, oldest first. */
    alarms: (who: TestMember | TestUser): Push[] => kit.pushes(who, 'sos.start'),
    /** Everything the phone got, except that its configuration has changed. */
    received: (who: TestMember | TestUser): Push[] =>
      who.phone.received.filter(({ type }) => type !== 'config.changed'),
    /** What stands in the list of notifications in the app. */
    listed: (who: TestMember | TestUser) =>
      kit.ctx.db
        .select({ type: notifications.type, title: notifications.title })
        .from(notifications)
        .where(eq(notifications.userId, 'user' in who ? who.user.id : who.id))
        .orderBy(asc(notifications.createdAt)),

    /** Everything the phone in danger has heard about who knows, oldest first. */
    reports: (who: { phone: TestMember['phone'] }): Json[] =>
      who.phone.received.filter(({ type }) => type === 'sos.reach').map(({ data }) => data),
    /** What it heard last. */
    reach: (who: { phone: TestMember['phone'] }): Json =>
      who.phone.received.findLast((message) => message.type === 'sos.reach')?.data,

    /** The family has a home, and a school 1.2 km away. */
    addPlaces: async ({ familyId }: { familyId: string }): Promise<void> => {
      const at = kit.clock.now();
      await kit.ctx.db.insert(places).values([
        // The older one comes first in the list.
        { familyId, name: 'Ev', kind: 'home', ...HOME, createdAt: plus(at, '-1s'), updatedAt: at },
        { familyId, name: 'Okul', kind: 'school', ...SCHOOL, createdAt: at, updatedAt: at },
      ]);
    },

    /** Somebody new comes into the family. */
    joins: async (
      name: string,
      { familyId }: { familyId: string },
      mode: 'precise' | 'off' = 'precise',
    ): Promise<{ id: string; user: TestUser }> => {
      const user = await kit.user(name);
      const newcomer = { familyId, userId: user.id, displayName: name, role: 'adult' as const, mode };
      const { id } = await join(kit.ctx, newcomer);
      await kit.settle();
      return { id, user };
    },

    /** An admin throws somebody out of the family. */
    remove: async (member: TestMember): Promise<void> => {
      await kit.ctx.accounts.leave(await member.me(), { removed: true });
      await kit.settle();
    },
  };
}

/** What was tried in one of several worlds, and everything that was to be seen and heard after it. */
export interface Told {
  what: string;
  answer: string;
  heard: string[];
}

/** Names instead of ids, which are different in every world, and nothing of what is a secret of its own. */
export function plain(text: string, { people, things }: Furnished): string {
  let told = text;
  const known = [
    ...Object.entries(things),
    ...Object.entries(people).flatMap(([name, { id, userId }]) => [
      [name, id],
      [`user of ${name}`, userId],
    ]),
  ];
  for (const [name, id] of known) told = told.replaceAll(String(id), String(name));
  return (
    told
      .replaceAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')
      .replaceAll(/"[\w-]{40,}(\.[\w-]+)*"/g, '"token"')
      .replaceAll(/"code":"\w+"/g, '"code":"code"')
      .replaceAll(/\/i\/\w+/g, '/i/code')
      .replaceAll(/[\w.]+@example\.com/g, 'address')
      .replaceAll(/"(configVersion|version)":\d+/g, '"version":0')
      .replaceAll(/"myCircle":\{[^}]*\}/g, '"myCircle":"her own"')
      .replaceAll(/&key=[\w-]+/g, '&key=signature')
      // Between telling somebody and the word of their phone passes a moment, and no two are the same: `spared.ts`.
      .replaceAll(/"reachedAt":"[^"]+"/g, '"reachedAt":"soon"')
      .replaceAll(/("type":"checkin.changed".*"at":")[^"]+/g, '$1soon')
      // Whoever was told in the same moment stands in the order of ids too.
      .replaceAll(/(?<="told":\[)[^\]]+/g, (all) =>
        all
          .split(/(?<=\}),/)
          .toSorted()
          .join(','),
      )
  );
}

/** What happened in the same second stands in the order of ids, which nobody can know before. */
export function inOrder(answer: string): string {
  // The file with everything about somebody, which has a line for each fact.
  if (/^\d+ \{\n/.test(answer)) return answer.split('\n').toSorted().join('\n');
  const start = answer.indexOf('{"items":[{');
  if (start === -1) return answer;
  const { items } = JSON.parse(answer.slice(start)) as { items: { at?: string; startedAt?: string }[] };
  const lines = items.map((item) => `${item.at ?? item.startedAt} ${JSON.stringify(item)}`);
  const isByTime = lines.every(
    (line, i) => i === 0 || line.slice(0, 24) <= (lines[i - 1] ?? '').slice(0, 24),
  );
  return isByTime ? lines.toSorted().join('\n') : answer;
}

/** What is not the same, in a few words: the first place where the two part. */
export function differences(one: Told[], other: Told[]): string[] {
  if (one.length < 200 || one.length !== other.length) return [`${one.length} answers and ${other.length}`];
  return one.flatMap(({ what, ...told }, i) => {
    const { what: _, ...expected } = other[i] ?? { what };
    const [is, should] = [JSON.stringify(told), JSON.stringify(expected)];
    if (is === should) return [];
    const at = Math.max(0, is.split('').findIndex((sign, n) => sign !== should[n]) - 60);
    return [`${what}: ${is.slice(at, at + 160)} and not ${should.slice(at, at + 160)}`];
  });
}
