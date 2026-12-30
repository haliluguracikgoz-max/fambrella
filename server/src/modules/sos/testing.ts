import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { localTime, plus, type Duration } from '../../core/time.ts';
import { notifications, places } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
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
