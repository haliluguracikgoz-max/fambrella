import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { users } from '../../db/schema/index.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';

const kit = await createKit();
const { ctx } = kit;

/** Elif in two families: her own number in both, and in the second one another name. */
async function elifInTwo() {
  const elif = await kit.user('Elif');
  await elif.patch('/me', { displayName: 'Elif', phone: '+905550000007' });
  const seat = { role: 'adult', user: elif, phone: null } as const;
  const first = await kit.family({ members: { ayse: 'owner', elif: seat } });
  const second = await kit.family({ name: 'Kaya', members: { kemal: 'owner', elif: seat } });
  await second.elif.patch(`/members/${second.elif.id}`, { displayName: 'Elif Abla' });
  kit.clear();
  return { elif, ayse: first.ayse, kemal: second.kemal };
}
const nameFor = async (who: TestMember, person: TestUser): Promise<string> =>
  (await who.get('/')).members.find((one: Json) => one.userId === person.id).displayName;

describe('what a person says about themselves', () => {
  test('is there after signing in, with every family', async () => {
    const { elif, ayse, kemal } = await elifInTwo();
    const { user, memberships } = await elif.get('/me');
    expect(user).toMatchObject({
      id: elif.id,
      email: elif.email,
      displayName: 'Elif',
      phone: '+905550000007',
      lang: 'tr',
      timezone: 'Europe/Istanbul',
    });
    expect(memberships).toMatchObject([
      { family: { id: ayse.familyId, name: 'Yılmaz', plan: 'free' }, role: 'adult' },
      { family: { id: kemal.familyId, name: 'Kaya' }, role: 'adult' },
    ]);
  });

  test('a new name is seen everywhere, but a family that calls them something else goes on doing so', async () => {
    const { elif, ayse, kemal } = await elifInTwo();
    const { user } = await elif.patch('/me', { displayName: ' Elif Kaya ' });
    expect(user.displayName).toBe('Elif Kaya');
    expect(await nameFor(ayse, elif)).toBe('Elif Kaya');
    expect(await nameFor(kemal, elif)).toBe('Elif Abla');
    expect(kit.events(ayse, 'member.changed')).toHaveLength(1);
    expect(ayse.phone.received.some((push) => push.type === 'config.changed')).toBe(true);
    // Somebody changes their own name without a message to everybody.
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('changes only what was sent, also when two of their phones do it at the same moment', async () => {
    const { elif } = await elifInTwo();
    await Promise.all([
      elif.patch('/me', { displayName: 'Elif Kaya' }),
      elif.patch('/me', { phone: '+905550000008' }),
      elif.patch('/me', { lang: 'en' }),
      elif.patch('/me', { timezone: 'Europe/Berlin' }),
    ]);
    expect((await elif.get('/me')).user).toMatchObject({
      displayName: 'Elif Kaya',
      phone: '+905550000008',
      lang: 'en',
      timezone: 'Europe/Berlin',
    });
    const [before] = await ctx.db.select().from(users).where(eq(users.id, elif.id));
    await elif.patch('/me', {});
    expect(await ctx.db.select().from(users).where(eq(users.id, elif.id))).toEqual([before]);
  });

  test('the language is that of the next message, also on a phone without internet', async () => {
    const { elif, ayse } = await elifInTwo();
    await elif.patch('/me', { lang: 'en' });
    expect(elif.phone.received.some((push) => push.type === 'config.changed')).toBe(true);
    await ayse.patch(`/members/${(await elif.get('/me')).memberships[0].memberId}`, { simpleMode: true });
    expect(kit.pushes(elif).map((push) => push.title)).toEqual(['Ayşe turned on big-button mode for you']);
  });

  test('has to make sense', async () => {
    const elif = await kit.user('Elif');
    const wrong = [
      { displayName: '  ' },
      { displayName: null },
      { displayName: 'x'.repeat(61) },
      { phone: '0555 000 00 07' },
      { lang: 'xx' },
      { timezone: 'Mars/Olympus' },
    ];
    for (const body of wrong) await elif.patch('/me', body).fails('invalid_request');
    await elif.patch('/me', { displayName: 'Elif', phone: '+905550000007' });
    expect((await elif.patch('/me', { phone: null })).user.phone).toBeNull();
  });
});

describe('what somebody has agreed to', () => {
  const answer = (who: TestUser, kind: string, version: string, given: boolean) =>
    who.put(`/me/consents/${kind}`, { version, given });

  test('stands there with the version and the time, and only a newer version changes it', async () => {
    const elif = await kit.user('Elif');
    const { health } = (await answer(elif, 'health', '1', true)).user.consents;
    expect(health).toEqual({ version: '1', at: kit.clock.now().toISOString() });
    await kit.clock.advance('1m');
    expect((await answer(elif, 'health', '1', true)).user.consents.health).toEqual(health);
    const newer = (await answer(elif, 'health', '2', true)).user.consents.health;
    expect(newer).toEqual({ version: '2', at: kit.clock.now().toISOString() });
  });

  test('can be taken back, except the terms without which there is no account', async () => {
    const elif = await kit.user('Elif');
    await answer(elif, 'health', '1', true);
    await answer(elif, 'terms', '2027-01', true);
    for (const _ of [1, 2]) {
      expect((await answer(elif, 'health', '1', false)).user.consents.health).toBeNull();
    }
    await answer(elif, 'terms', '2027-01', false).fails('invalid_request');
    expect((await elif.get('/me')).user.consents).toMatchObject({
      terms: { version: '2027-01' },
      health: null,
    });
    await answer(elif, 'newsletter', '1', true).fails('not_found');
  });
});
