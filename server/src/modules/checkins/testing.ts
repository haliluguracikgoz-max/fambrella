import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { closeContacts, conversationMembers, conversations, members } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import type { Kit, Push, TestMember } from '../../testing/kit.ts';

/** Helpers for the stories of this module and its neighbours. */
export function stories(kit: Kit) {
  /** What somebody reads on their phone: "Title | Body". */
  const read = (push: Push) => `${push.title} | ${push.body}`;
  const last = (who: TestMember, type?: string): Push => {
    const push = kit.pushes(who, type).at(-1);
    if (!push) throw new Error(`${who.name} got no ${type ?? 'message'}`);
    return push;
  };

  return {
    last,
    /** Everything this phone has shown since the last `clear`. */
    reads: (who: TestMember, type?: string) => kit.pushes(who, type).map(read),
    /** The newest message makes itself heard on this phone. */
    async rings(who: TestMember, type?: string): Promise<void> {
      await who.phone.confirm(last(who, type), 'ringing');
    },
    /** What the button of a message carries, to press it at another time. */
    token(push: Push, id: string): string {
      const button = push.notify?.actions.find((action) => action.id === id);
      if (button?.kind !== 'server') throw new Error(`There is no button ${id}`);
      return button.token;
    },
    /** "Nasılsın?" from one person to another. */
    async ask(who: TestMember, whom: TestMember, note?: string): Promise<Json> {
      const { items } = await who.post('/checkins', { id: randomUUID(), memberIds: [whom.id], note });
      return items[0];
    },
    open: async (who: TestMember): Promise<Json[]> => (await who.get('/checkins')).items,
    /** Who hears first when something is wrong with this person. */
    async close(who: TestMember, contacts: TestMember[]): Promise<void> {
      await kit.ctx.db.delete(closeContacts).where(eq(closeContacts.memberId, who.id));
      const rows = contacts.map(({ id }, position) => ({ memberId: who.id, contactId: id, position }));
      if (rows.length > 0) await kit.ctx.db.insert(closeContacts).values(rows);
    },
    /** Blocks somebody in the private conversation of the two. */
    async block(who: TestMember, other: TestMember): Promise<void> {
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
    async leave({ id, familyId, userId }: TestMember): Promise<void> {
      const leftAt = kit.clock.now();
      await kit.ctx.db.update(members).set({ status: 'left', leftAt }).where(eq(members.id, id));
      await kit.ctx.bus.emit('member.left', { familyId, memberId: id, userId });
      await kit.settle();
    },
    /** The lines of the feed whose type begins like this, as this person sees them. */
    async feed(who: TestMember, type: string): Promise<Json[]> {
      const { items } = await who.get('/feed');
      return items.filter((entry: Json) => entry.type.startsWith(type));
    },
  };
}
