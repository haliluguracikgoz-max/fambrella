import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { NotificationPref } from '../../core/notify.ts';
import type { Point } from '../../core/shapes.ts';
import { plus, type Duration } from '../../core/time.ts';
import {
  closeContacts,
  conversationMembers,
  conversations,
  members,
  notificationPrefs,
  places,
  type SosKind,
} from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import type { Kit, Push, TestMember, TestUser } from '../../testing/kit.ts';
import { DEFAULTS, type SafetySettings } from '../safety/settings.ts';

/** Where the usual family lives. */
export const HOME = { lat: 40.9789, lng: 29.035 };
export const northOfHome = (metres: number): Point => ({
  lat: HOME.lat + metres / 111_195,
  lng: HOME.lng,
});

type Change = { [K in keyof SafetySettings]?: Partial<SafetySettings[K]> };

/** Helpers for the stories of this module and its neighbours. */
export function stories(kit: Kit) {
  const around: Pick<TestUser, 'phone' | 'screen'>[] = [];
  let today = '';

  const family: Kit['family'] = async (options) => {
    const people = await kit.family(options);
    for (const person of Object.values<TestMember>(people)) {
      // As seldom as a phone may ask for it: some stories last for days.
      await person.phone.say({ type: 'network', network: 'wifi', keepaliveSec: 900 });
      around.push(person);
    }
    return people;
  };

  /**
   * All stories of a file share one clock, so each of them gets a day of its own. It begins at noon in Istanbul, when
   * its first family is complete, and the phones of the story before are off.
   */
  async function newDay(): Promise<void> {
    for (const { phone, screen } of around.splice(0)) {
      if (phone.connected) await phone.offline();
      await screen.close();
    }
    const now = kit.clock.now();
    const eve = new Date(`${now.toISOString().slice(0, 10)}T08:59:00.000Z`);
    if (now > eve) eve.setUTCDate(eve.getUTCDate() + 1);
    if (now < eve) await kit.clock.jump(`${Math.round((eve.getTime() - now.getTime()) / 1000)}s`);
    today = eve.toISOString().slice(0, 10);
  }

  /** What somebody reads on their phone: "Title | Body". */
  const read = (push: Push) => `${push.title} | ${push.body}`;
  const last = (who: TestMember, type?: string): Push => {
    const push = kit.pushes(who, type).at(-1);
    if (!push) throw new Error(`${who.name} got no ${type ?? 'message'}`);
    return push;
  };
  /** Who hears first when something is wrong with this person. */
  const close = async (who: TestMember, contacts: TestMember[]): Promise<void> => {
    await kit.ctx.db.delete(closeContacts).where(eq(closeContacts.memberId, who.id));
    const rows = contacts.map(({ id }, position) => ({ memberId: who.id, contactId: id, position }));
    if (rows.length > 0) await kit.ctx.db.insert(closeContacts).values(rows);
  };

  return {
    family,
    newDay,
    last,
    close,
    /** The usual family on a new day. Kemal is the close contact of Nermin, Ayşe the owner. */
    home: async () => {
      await newDay();
      const people = await family({
        members: { ayse: 'owner', mehmet: 'adult', nermin: 'elder', kemal: 'elder', can: 'child' },
      });
      await close(people.nermin, [people.kemal]);
      return people;
    },
    /** A time of this day, or of one some days later: `at('09:10')`. */
    at: (time: string, daysLater = 0): string => {
      const moment = new Date(`${today}T${time}${time.length === 5 ? ':00' : ''}Z`);
      moment.setUTCDate(moment.getUTCDate() + daysLater);
      return moment.toISOString();
    },
    /**
     * A long time, in steps. What is due on the way happens, but up to one step late, so the last stretch before an
     * exact moment needs `kit.clock.to`. Moving through every ping of a whole night takes too long.
     */
    pass: async (until: string, step: Duration = '30m'): Promise<void> => {
      const end = new Date(until);
      while (plus(kit.clock.now(), step) < end) await kit.clock.jump(step);
      await kit.clock.jump(`${(end.getTime() - kit.clock.now().getTime()) / 1000}s`);
    },
    /** One more device of somebody. */
    tablet: async (who: TestMember): Promise<TestUser> => {
      const device = await kit.user(who.name, { email: who.email, kind: 'tablet' });
      around.push(device);
      return device;
    },
    /** Everything this phone has shown since the last `clear`. */
    reads: (who: TestMember, type?: string) => kit.pushes(who, type).map(read),
    /** What the button of a message carries, to press it at another time. */
    token: (push: Push, id: string): string => {
      const button = push.notify?.actions.find((action) => action.id === id);
      if (button?.kind !== 'server') throw new Error(`There is no button ${id}`);
      return button.token;
    },
    /** "Nasılsın?" from one person to another. */
    ask: async (who: TestMember, whom: TestMember, note?: string): Promise<Json> => {
      const { items } = await who.post('/checkins', { id: randomUUID(), memberIds: [whom.id], note });
      return items[0];
    },
    open: async (who: TestMember): Promise<Json[]> => (await who.get('/checkins')).items,
    /** Changes some of the safety settings of a member; the others are as everybody has them at first. */
    set: (by: TestMember, whose: TestMember, change: Change) =>
      by.put(
        `/members/${whose.id}/safety`,
        Object.fromEntries(
          Object.entries(DEFAULTS).map(([name, part]) => [
            name,
            { ...part, ...change[name as keyof SafetySettings] },
          ]),
        ),
      ),
    /** So a position has a name: "Ev", or "Evden 380 m". */
    liveHere: async ({ familyId }: TestMember): Promise<void> => {
      const now = kit.clock.now();
      await kit.ctx.db.insert(places).values({
        familyId,
        name: 'Ev',
        kind: 'home',
        ...HOME,
        radiusM: 100,
        createdAt: now,
        updatedAt: now,
      });
    },
    /** Who gets the silent SOS of this person. Everybody else is left out. */
    meant: async (who: TestMember, to: TestMember[]): Promise<void> =>
      kit.ctx.emergencies.choose(await who.me(), { to: to.map((one) => one.id), contacts: 'all' }),
    /** As the module `sos` does it when a phone reports one. Returns its id. */
    sos: async (who: TestMember, kind: SosKind = 'sos', sosId: string = randomUUID()): Promise<string> => {
      const { emergencies, bus, db } = kit.ctx;
      const { userId } = who;
      const at = kit.clock.now();
      await db.transaction(async () => {
        const { deviceId } = who.phone;
        const { families } = await emergencies.start({ sosId, userId, deviceId, kind, at, point: null });
        const knowers = await emergencies.knowers(userId);
        await bus.emit('sos.started', {
          sosId,
          userId,
          members: families.map(({ person }) => ({ familyId: person.familyId, memberId: person.id })),
          kind,
          at,
          knownBy: knowers && [...knowers],
        });
      });
      await kit.settle();
      return sosId;
    },
    /** "Güvendeyim". */
    safe: async ({ userId, familyId, id: memberId }: TestMember, sosId: string): Promise<void> => {
      const { emergencies, bus, db } = kit.ctx;
      await db.transaction(async () => {
        const knowers = await emergencies.knowers(userId);
        await emergencies.end(sosId);
        await bus.emit('sos.ended', {
          sosId,
          userId,
          members: [{ familyId, memberId }],
          reason: 'safe',
          at: kit.clock.now(),
          knownBy: knowers && [...knowers],
        });
      });
      await kit.settle();
    },
    /** Switches off one kind of notification for somebody. */
    mute: async ({ id: memberId }: TestMember, pref: NotificationPref): Promise<void> => {
      await kit.ctx.db.insert(notificationPrefs).values({ memberId, [pref]: false });
    },
    /** Blocks somebody in the private conversation of the two. */
    block: async (who: TestMember, other: TestMember): Promise<void> => {
      const [memberA, memberB] = [who.id, other.id].sort();
      const id = randomUUID();
      const createdAt = kit.clock.now();
      const { familyId } = who;
      await kit.ctx.db
        .insert(conversations)
        .values({ id, familyId, kind: 'direct', memberA, memberB, createdAt });
      await kit.ctx.db
        .insert(conversationMembers)
        .values({ conversationId: id, memberId: who.id, blockedAt: createdAt });
    },
    leave: async ({ id, familyId, userId }: TestMember): Promise<void> => {
      const leftAt = kit.clock.now();
      await kit.ctx.db.update(members).set({ status: 'left', leftAt }).where(eq(members.id, id));
      await kit.ctx.bus.emit('member.left', { familyId, memberId: id, userId });
      await kit.settle();
    },
    /** The lines of the feed whose type begins like this, as this person sees them. */
    feed: async (who: TestMember, type: string): Promise<Json[]> => {
      const { items } = await who.get('/feed');
      return items.filter((entry: Json) => entry.type.startsWith(type));
    },
  };
}
