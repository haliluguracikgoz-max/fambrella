import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { members, notificationPrefs, type Role } from '../../db/schema/index.ts';
import type { Call, Client, Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { silentSos } from '../../testing/later.ts';

const kit = await createKit();
const { ctx, clock } = kit;

/** One of every role. */
const everyRole = () =>
  kit.family({
    members: {
      ayse: 'owner',
      mehmet: 'admin',
      elif: 'adult',
      nermin: 'elder',
      can: 'child',
      kemal: 'caregiver',
    },
  });
const seenBy = async (who: TestMember, person: { id: string }): Promise<Json> =>
  (await who.get('/')).members.find((one: Json) => one.id === person.id);
const messages = (who: { phone: TestMember['phone'] }) =>
  kit.pushes(who).map(({ title, body }) => `${title}: ${body}`);
const newsOf = async (who: TestMember): Promise<Json[]> => (await who.get('/feed')).items;
const statusOf = async (call: Call) => (await call.raw()).statusCode;
/** At the same moment, each on its own connection. */
const together = (...calls: Call[]) => Promise.all(calls.map(statusOf));
const ownersOf = async (who: TestMember) =>
  (await ctx.access.family(who.familyId)).filter((member) => member.role === 'owner');
/** Whether the phone was told to fetch what it needs without internet. */
const isRefreshed = ({ phone }: TestMember) => phone.received.some((push) => push.type === 'config.changed');

describe('founding a family', () => {
  test('makes whoever does it the owner', async () => {
    const ayse = await kit.user('Ayşe');
    await ayse.patch('/me', { displayName: 'Ayşe' });
    const state = await ayse.post('/families', { name: 'Yılmaz' });
    expect(state).toMatchObject({
      family: { name: 'Yılmaz' },
      members: [{ id: state.me, userId: ayse.id, displayName: 'Ayşe', role: 'owner', status: 'active' }],
    });
  });

  test('twice, because the answer was lost, makes one', async () => {
    const [ayse, stranger] = [await kit.user('Ayşe'), await kit.user('Selin')];
    for (const who of [ayse, stranger]) await who.patch('/me', { displayName: who.name });
    const body = { id: randomUUID(), name: 'Yılmaz' };
    const [first, second] = await Promise.all([ayse.post('/families', body), ayse.post('/families', body)]);
    expect(second.me).toBe(first.me);
    expect((await ayse.post('/families', body)).family.id).toBe(body.id);
    expect((await ayse.get('/me')).memberships).toHaveLength(1);
    // For everybody else a family that exists already looks like one that does not.
    await stranger.post('/families', body).fails('not_found');
  });

  test('needs a name for the family, and one for the person', async () => {
    const ayse = await kit.user('Ayşe');
    const { message } = await ayse.post('/families', { name: 'Yılmaz' }).fails('invalid_request');
    expect(message).toBe('Önce adını yaz. Ailen seni bu adla görecek.');
    await ayse.patch('/me', { displayName: 'Ayşe' });
    for (const name of ['', '   ', 'x'.repeat(61), undefined]) {
      await ayse.post('/families', { name }).fails('invalid_request');
    }
  });

  test('can be done by somebody who is in one already', async () => {
    const { mehmet } = await everyRole();
    await mehmet.user.patch('/me', { displayName: 'Mehmet' });
    await clock.advance('1m');
    await mehmet.user.post('/families', { name: 'Kaya' });
    const { memberships } = await mehmet.user.get('/me');
    expect(memberships).toMatchObject([
      { family: { name: 'Yılmaz' }, memberId: mehmet.id, role: 'admin' },
      { family: { name: 'Kaya' }, role: 'owner' },
    ]);
  });
});

describe('somebody of 13 to 17', () => {
  test('founds no family, neither now nor after leaving the one that knows it', async () => {
    const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
    await can.user.patch('/me', { displayName: 'Can' });
    const found = () => can.user.post('/families', { id: randomUUID(), name: 'Bizimkiler' });
    expect((await found().fails('forbidden')).message).toContain('18 yaşını doldurmuş biri kurabilir');
    await can.post('/leave');
    await found().fails('forbidden');
    expect(await kit.ctx.access.memberships(can.userId)).toEqual([]);
    // Another family says that Can has grown up.
    await kit.family({
      members: { ayse: { role: 'owner', user: ayse.user }, can: { role: 'adult', user: can.user } },
    });
    expect((await found()).members).toMatchObject([{ role: 'owner', userId: can.userId }]);
  });

  test('is only who has said so: an invitation as a child keeps no adult from it', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const deniz = await kit.user('Deniz');
    await deniz.patch('/me', { displayName: 'Deniz' });
    const invited = { id: randomUUID(), role: 'child', guardian: true, email: deniz.email };
    await ayse.post('/invites', invited);
    await deniz.post('/families', { name: 'Demir' });
  });
});

describe('who may do what', () => {
  /** What only an admin may do, with somebody else and with a place that is kept. Nothing is sent before `await`. */
  const forAdmins = (who: Client, other: { id: string }, place: { id: string; memberId: string }): Call[] => [
    who.patch('/', { name: 'Kaya' }),
    who.get('/invites'),
    who.post('/invites', { role: 'adult' }),
    who.post('/invites', { memberId: place.memberId }),
    who.delete(`/invites/${place.id}`),
    ...[other.id, place.memberId].flatMap((id) => [
      who.patch(`/members/${id}`, { displayName: 'Biri' }),
      who.patch(`/members/${id}`, { relation: 'Biri' }),
      who.patch(`/members/${id}`, { colorIndex: 7 }),
      who.patch(`/members/${id}`, { phone: '+905550000099' }),
      who.patch(`/members/${id}`, { simpleMode: true }),
      who.patch(`/members/${id}`, { role: 'caregiver' }),
      who.patch(`/members/${id}`, {}),
      who.put(`/members/${id}/close-contacts`, { memberIds: [] }),
      who.delete(`/members/${id}`),
    ]),
  ];
  const forTheOwner = (who: Client, heir: { id: string }): Call[] => [
    who.delete('/'),
    who.post('/owner', { memberId: heir.id }),
  ];

  test('nobody but an admin manages the family, nobody but the owner deletes it or gives it away', async () => {
    const { ayse, mehmet, ...others } = await everyRole();
    const place = await mehmet.post('/invites', { role: 'adult', name: 'Dede' });
    const before = await ayse.get('/');
    for (const who of Object.values(others)) {
      const other = who.id === others.can.id ? others.nermin : others.can;
      for (const call of [...forAdmins(who, other, place), ...forTheOwner(who, who)]) {
        await call.fails('forbidden');
      }
    }
    for (const call of forTheOwner(mehmet, mehmet)) await call.fails('forbidden');
    expect(await ayse.get('/')).toEqual(before);
  });

  test('for somebody from another family neither this one nor anybody in it exists', async () => {
    const { ayse, can } = await everyRole();
    const { selin } = await kit.family({ name: 'Kaya', members: { selin: 'owner' } });
    const place = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    const at = (path: string) => `/families/${ayse.familyId}${path === '/' ? '' : path}`;
    const outside: Client = {
      get: (path) => selin.user.get(at(path)),
      post: (path, body) => selin.user.post(at(path), body),
      put: (path, body) => selin.user.put(at(path), body),
      patch: (path, body) => selin.user.patch(at(path), body),
      delete: (path) => selin.user.delete(at(path)),
    };
    const contacts = `/members/${can.id}/emergency-contacts`;
    const calls = [
      ...forAdmins(outside, can, place),
      ...forTheOwner(outside, can),
      outside.get('/'),
      outside.post('/leave'),
      outside.get(contacts),
      outside.put(contacts, { items: [] }),
      // The same people looked for in one's own family.
      selin.patch(`/members/${can.id}`, { role: 'adult' }),
      selin.delete(`/members/${can.id}`),
      selin.post('/owner', { memberId: can.id }),
      selin.put(`/members/${selin.id}/close-contacts`, { memberIds: [can.id] }),
      selin.get(contacts),
      selin.put(contacts, { items: [] }),
      selin.delete(`/invites/${place.id}`),
      selin.post('/invites', { memberId: place.memberId }),
    ];
    for (const call of calls) await call.fails('not_found');
    const { statusCode } = await kit.app.inject({ url: `/v1/families/${ayse.familyId}` });
    expect(statusCode).toBe(401);
  });

  test('a new name of the family is on every screen and phone at once', async () => {
    const { mehmet, can } = await everyRole();
    expect((await mehmet.patch('/', { name: ' Yılmaz Kaya ' })).family.name).toBe('Yılmaz Kaya');
    expect(kit.events(can, 'family.changed')).toHaveLength(1);
    expect(isRefreshed(can)).toBe(true);
    expect((await can.get('/')).family.name).toBe('Yılmaz Kaya');
    await mehmet.patch('/', { name: ' ' }).fails('invalid_request');
  });
});

describe('roles', () => {
  const ROLES: Role[] = ['owner', 'admin', 'adult', 'elder', 'child', 'caregiver'];

  /** From every role into every other one: by the role somebody has the answers for each of `ROLES`. */
  async function tryAll(whoAsks: 'an admin' | 'the person') {
    const { ayse, mehmet, elif } = await everyRole();
    const answers: Partial<Record<Role, number[]>> = {};
    for (const role of ROLES) {
      const person = role === 'owner' ? ayse : elif;
      const asks = whoAsks === 'an admin' ? mehmet : person;
      const row: number[] = [];
      for (const wanted of ROLES) {
        await ctx.db.update(members).set({ role }).where(eq(members.id, person.id));
        row.push(await statusOf(asks.patch(`/members/${person.id}`, { role: wanted })));
      }
      answers[role] = row;
    }
    return answers;
  }

  test('are given by an admin, but nobody is put into the care of others by somebody else', async () => {
    // prettier-ignore
    expect(await tryAll('an admin')).toEqual({
      //          owner admin adult elder child caregiver
      owner:     [200,  409,  409,  409,  409,  409],
      admin:     [409,  200,  200,  409,  409,  200],
      adult:     [409,  200,  200,  409,  409,  200],
      elder:     [409,  200,  200,  200,  409,  200],
      child:     [409,  200,  200,  409,  200,  200],
      caregiver: [409,  200,  200,  409,  409,  200],
    });
  });

  test('of care are chosen by an adult for themselves, and an elder can take it back alone', async () => {
    // prettier-ignore
    expect(await tryAll('the person')).toEqual({
      //          owner admin adult elder child caregiver
      owner:     [200,  409,  409,  409,  409,  409],
      admin:     [409,  200,  200,  409,  409,  200],
      adult:     [403,  403,  200,  200,  200,  403],
      elder:     [403,  403,  200,  200,  409,  403],
      child:     [403,  403,  403,  409,  200,  403],
      caregiver: [403,  403,  403,  409,  409,  200],
    });
  });

  test('come with a reason when it is not possible', async () => {
    const { ayse, mehmet, elif } = await everyRole();
    const place = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    const says = async (who: string, role: Role) =>
      (await mehmet.patch(`/members/${who}`, { role }).fails('conflict')).message;
    expect(await says(elif.id, 'child')).toContain('yalnızca kişinin kendisi');
    expect(await says(elif.id, 'owner')).toContain('ancak aileyi devrederek');
    expect(await says(place.memberId, 'caregiver')).toContain('rolü davetinde yazıyor');
  });

  test('are said to the person with what they mean, and stand in Akış for everybody', async () => {
    const { mehmet, elif, can } = await everyRole();
    await mehmet.patch(`/members/${can.id}`, { role: 'adult' });
    // The answer was lost.
    await mehmet.patch(`/members/${can.id}`, { role: 'adult' });

    expect(messages(can)).toEqual([
      'Mehmet sana yeni bir rol verdi: Artık yetişkinsin: güvenlik ayarlarını, yakınlarını ve numaranı yalnızca sen değiştirebilirsin.',
    ]);
    expect(messages(elif)).toEqual([]);
    expect(await newsOf(elif)).toMatchObject([
      { type: 'member.role', actorId: mehmet.id, subjectId: can.id, data: { role: 'adult' } },
    ]);
    expect(kit.events(elif, 'member.changed')).toMatchObject([{ data: { memberId: can.id } }]);
    // What an admin could do for him a moment ago is his own now.
    await mehmet.put(`/members/${can.id}/close-contacts`, { memberIds: [mehmet.id] }).fails('forbidden');
  });
});

describe('handing the family over', () => {
  test('makes somebody else the owner, and the old one can leave', async () => {
    const { ayse, elif, can } = await everyRole();
    const { message } = await ayse.post('/leave').fails('conflict');
    expect(message).toBe('Ana yönetici sensin. Ayrılmak için önce aileyi devret ya da sil.');
    const state = await ayse.post('/owner', { memberId: elif.id });
    // The answer was lost.
    expect(await ayse.post('/owner', { memberId: elif.id })).toEqual(state);

    const roles = state.members.map((one: Json) => [one.displayName, one.role]);
    expect(Object.fromEntries(roles)).toMatchObject({ Ayşe: 'admin', Elif: 'owner', Mehmet: 'admin' });
    expect(messages(elif)).toEqual([
      'Ayşe aileyi sana devretti: Artık ana yönetici sensin. Aileyi yalnızca sen devredebilir ya da silebilirsin.',
    ]);
    expect(await newsOf(can)).toMatchObject([
      { type: 'member.role', actorId: ayse.id, subjectId: elif.id, data: { role: 'owner' } },
    ]);
    await ayse.post('/leave');
    await elif.post('/leave').fails('conflict');
  });

  test('needs somebody who can carry it: an admin, an adult or an elder', async () => {
    const { ayse, mehmet, nermin, can, kemal } = await everyRole();
    const place = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    for (const memberId of [can.id, kemal.id, place.memberId]) {
      await ayse.post('/owner', { memberId }).fails('conflict');
    }
    await ayse.post('/owner', { memberId: nermin.id });
    await nermin.post('/owner', { memberId: mehmet.id });
    expect(await ownersOf(ayse)).toMatchObject([{ id: mehmet.id }]);
  });

  test('never leaves two owners or none, whatever happens at the same moment', async () => {
    const { ayse, mehmet, elif } = await everyRole();
    const [first, second] = await together(
      ayse.post('/owner', { memberId: mehmet.id }),
      ayse.post('/owner', { memberId: elif.id }),
    );
    expect([
      [200, 403],
      [403, 200],
    ]).toContainEqual([first, second]);
    const [owner, heir] = first === 200 ? [mehmet, elif] : [elif, mehmet];
    expect(await ownersOf(ayse)).toMatchObject([{ id: owner.id }]);

    const [given, left] = await together(owner.post('/owner', { memberId: heir.id }), heir.post('/leave'));
    expect([
      [200, 409],
      [404, 204],
    ]).toContainEqual([given, left]);
    expect(await ownersOf(ayse)).toMatchObject([{ id: given === 200 ? heir.id : owner.id }]);
  });
});

describe('leaving', () => {
  test('is said to those who stay, and for whoever has gone the family does not exist any more', async () => {
    const { elif, can } = await everyRole();
    await elif.post('/leave');

    expect(messages(can)).toEqual(['Elif aileden ayrıldı: Artık birbirinizin konumunu görmüyorsunuz.']);
    expect(kit.pushes(can)).toMatchObject([{ type: 'member.left', notify: { link: '/home' } }]);
    expect(await newsOf(can)).toMatchObject([
      { type: 'member.left', actorId: elif.id, subjectId: elif.id, data: { name: 'Elif', role: 'adult' } },
    ]);
    expect(await seenBy(can, elif)).toBeUndefined();
    expect(messages(elif)).toEqual([]);
    expect((await elif.user.get('/me')).memberships).toEqual([]);
    await elif.get('/').fails('not_found');
    await elif.post('/leave').fails('not_found');
    expect(messages(can)).toHaveLength(1);
  });

  test('is said to whoever had chosen them to hear first in any case, with who it is now', async () => {
    const { ayse, mehmet, elif, nermin, can, kemal } = await everyRole();
    await nermin.put(`/members/${nermin.id}/close-contacts`, { memberIds: [elif.id, mehmet.id] });
    await can.put(`/members/${can.id}/close-contacts`, { memberIds: [elif.id] });
    for (const { id } of [nermin, kemal]) {
      await ctx.db.insert(notificationPrefs).values({ memberId: id, family: false });
    }
    kit.clear();
    await elif.post('/leave');

    const first = (name: string) =>
      `Elif aileden ayrıldı: Yakınların arasındaydı. Bir şey olursa artık önce ${name} haber alır.`;
    expect(messages(nermin)).toEqual([first('Mehmet')]);
    expect(messages(can)).toEqual([first('Ayşe')]);
    expect(kit.pushes(can)).toMatchObject([{ notify: { link: `/family/person/${can.id}` } }]);
    expect(messages(kemal)).toEqual([]);
    expect((await seenBy(ayse, nermin)).closeContactIds).toEqual([mehmet.id]);
  });

  test('can leave somebody behind for whom nobody is there any more', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await ayse.put(`/members/${ayse.id}/close-contacts`, { memberIds: [mehmet.id] });
    kit.clear();
    await mehmet.post('/leave');
    expect(messages(ayse)).toEqual([
      'Mehmet aileden ayrıldı: Yakınların arasındaydı. Bir şey olursa artık haber verilecek kimse yok.',
    ]);
  });

  test('looks the same when somebody deletes their account', async () => {
    const { elif, can } = await everyRole();
    await can.put(`/members/${can.id}/close-contacts`, { memberIds: [elif.id] });
    kit.clear();
    await ctx.accounts.delete(elif.userId);
    await kit.settle();
    expect(messages(can)).toEqual([
      'Elif aileden ayrıldı: Yakınların arasındaydı. Bir şey olursa artık önce Ayşe haber alır.',
    ]);
    expect(await newsOf(can)).toMatchObject([{ type: 'member.left', data: { name: 'Elif' } }]);
  });
});

describe('removing somebody', () => {
  test('is said to everybody with who did it, and to the person that no SOS arrives there any more', async () => {
    const { ayse, mehmet, can } = await everyRole();
    await mehmet.delete(`/members/${can.id}`);
    expect(messages(ayse)).toEqual(['Can artık Fambrella ailende değil: Aileden çıkaran: Mehmet.']);
    expect(messages(mehmet)).toEqual([]);
    expect(messages(can)).toEqual([
      'Yılmaz ailesinden çıkarıldın: SOS artık kimseye ulaşmıyor. Yeniden korunmak için bir aileye katıl ya da kendi aileni kur.',
    ]);
    expect(await newsOf(ayse)).toMatchObject([
      { type: 'member.left', actorId: mehmet.id, subjectId: can.id, data: { name: 'Can' } },
    ]);
    await can.get('/').fails('not_found');
    // The admin pressed twice.
    await mehmet.delete(`/members/${can.id}`).fails('not_found');
    expect(messages(ayse)).toHaveLength(1);
  });

  test('is not possible with the owner', async () => {
    const { ayse, mehmet } = await everyRole();
    for (const who of [mehmet, ayse]) await who.delete(`/members/${ayse.id}`).fails('conflict');
  });

  test('of two admins who do it to each other at the same moment one stays', async () => {
    const { ayse, mehmet, elif } = await everyRole();
    await ayse.patch(`/members/${elif.id}`, { role: 'admin' });
    const [first, second] = await together(
      mehmet.delete(`/members/${elif.id}`),
      elif.delete(`/members/${mehmet.id}`),
    );
    expect([
      [204, 404],
      [404, 204],
    ]).toContainEqual([first, second]);
    expect(await ctx.access.family(ayse.familyId)).toHaveLength(5);
  });

  test('who has not joined yet takes back the place and the invitation, without a word to anybody', async () => {
    const { ayse, elif } = await everyRole();
    const { code, memberId } = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    kit.clear();
    await ayse.delete(`/members/${memberId}`);
    expect(await seenBy(ayse, { id: memberId })).toBeUndefined();
    expect((await ayse.get('/invites')).items).toEqual([]);
    expect(await elif.user.get(`/invites/${code}`)).toEqual({ valid: false });
    expect(messages(elif)).toEqual([]);
    expect(await newsOf(elif)).toEqual([]);
  });
});

test('a family that its owner deletes is gone for everybody, and each of them hears it once', async () => {
  const { ayse, ...others } = await everyRole();
  await ayse.delete('/');
  await ayse.delete('/').fails('not_found');
  for (const who of [ayse, ...Object.values(others)]) {
    expect(kit.pushes(who).map((push) => push.title)).toEqual(['Yılmaz ailesi silindi']);
    expect((await who.user.get('/me')).memberships).toEqual([]);
    await who.get('/').fails('not_found');
  }
});

describe('what an admin changes for somebody', () => {
  test('is said to that person, with the name of the admin and what is true now', async () => {
    const { mehmet, nermin, elif } = await everyRole();
    const edit = (change: Json) => mehmet.patch(`/members/${nermin.id}`, change);
    const view = await edit({ displayName: 'Nermin Anne', relation: 'Anneanne', colorIndex: 7 });
    expect(view).toMatchObject({ displayName: 'Nermin Anne', relation: 'Anneanne', colorIndex: 7 });
    await edit({ simpleMode: false });
    await edit({ simpleMode: true });
    await edit({ phone: '+90 (555) 000 00 77' });
    await edit({ phone: null });
    // All of it once more, because the answers were lost.
    await edit({
      displayName: 'Nermin Anne',
      relation: 'Anneanne',
      colorIndex: 7,
      phone: null,
      simpleMode: true,
    });

    expect(messages(nermin)).toEqual([
      'Mehmet ailedeki bilgilerini düzenledi: Ailede artık böyle görünüyorsun: Nermin Anne, Anneanne',
      'Mehmet sende büyük butonlu modu kapattı: Uygulama yeniden bütün sayfalarıyla açılıyor. Ayarlardan geri alabilirsin.',
      'Mehmet sende büyük butonlu modu açtı: Uygulama artık büyük butonlarla açılıyor. Ayarlardan geri alabilirsin.',
      'Mehmet telefon numaranı değiştirdi: Ailede artık bu numaran görünüyor: +905550000077',
      'Mehmet telefon numaranı değiştirdi: Ailede artık telefon numaran yok. İnternet yokken bir SOS sana SMS ile ulaşamaz.',
    ]);
    const [push] = kit.pushes(nermin);
    expect(push).toMatchObject({ type: 'member.changed', notify: { link: `/family/person/${nermin.id}` } });
    expect(messages(elif)).toEqual([]);
    expect(kit.events(elif, 'member.changed')).toHaveLength(5);
  });

  test('needs no words when it is one’s own or of somebody who has not joined yet', async () => {
    const { ayse, elif, can } = await everyRole();
    await can.patch(`/members/${can.id}`, { displayName: 'Can Kaptan', simpleMode: true });
    const { memberId } = await ayse.post('/invites', { role: 'elder', name: 'Dede' });
    const change = { displayName: 'Kemal Dede', relation: 'Babam', phone: '+905550000077' };
    expect(await ayse.patch(`/members/${memberId}`, change)).toMatchObject(change);
    for (const who of [ayse, elif, can]) expect(messages(who)).toEqual([]);
    expect(await seenBy(elif, can)).toMatchObject({ displayName: 'Can Kaptan', simpleMode: true });
  });

  test('is said as always while the admin is in danger and nobody may notice', async () => {
    const { ayse, mehmet, elif, can } = await everyRole();
    await silentSos(kit, mehmet, [elif]);
    kit.clear();
    await mehmet.patch(`/members/${can.id}`, { relation: 'Yeğenim' });
    expect(messages(can)).toHaveLength(1);
    await mehmet.post('/leave');
    for (const who of [ayse, elif]) {
      expect(messages(who)).toContain('Mehmet aileden ayrıldı: Artık birbirinizin konumunu görmüyorsunuz.');
    }
    expect((await newsOf(ayse)).map((entry) => entry.type)).toContain('member.left');
  });
});

describe('a phone number', () => {
  const [SEVEN, EIGHT, NINE] = ['+905550000007', '+905550000008', '+905550000009'];

  test('is the same in every family until one of them gets another', async () => {
    const elif = await kit.user('Elif');
    await elif.patch('/me', { displayName: 'Elif', phone: SEVEN });
    const seat = { role: 'adult', user: elif, phone: null } as const;
    const { elif: here } = await kit.family({ members: { ayse: 'owner', elif: seat } });
    const { elif: there } = await kit.family({ name: 'Kaya', members: { kemal: 'owner', elif: seat } });
    const numbers = async () => [
      (await elif.get('/me')).user.phone,
      ...(await Promise.all([here, there].map(async (who) => (await seenBy(who, who)).phone))),
    ];
    const say = (phone: string | null) => here.patch(`/members/${here.id}`, { phone });
    expect(await numbers()).toEqual([SEVEN, SEVEN, SEVEN]);
    await say(EIGHT);
    expect(await numbers()).toEqual([SEVEN, EIGHT, SEVEN]);
    // Nothing of its own here any more.
    await say(null);
    expect(await numbers()).toEqual([SEVEN, SEVEN, SEVEN]);
    await say(EIGHT);
    await say(SEVEN);
    await elif.patch('/me', { phone: NINE });
    expect(await numbers()).toEqual([NINE, NINE, NINE]);
    await say(EIGHT);
    // The newest word of the person counts everywhere.
    await elif.patch('/me', { phone: SEVEN });
    expect(await numbers()).toEqual([SEVEN, SEVEN, SEVEN]);
  });

  test('is changed by an admin only for a child, an elder or somebody without an account', async () => {
    const { ayse, mehmet, elif, nermin, can, kemal } = await everyRole();
    const { memberId } = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    const change = (who: { id: string }) => mehmet.patch(`/members/${who.id}`, { phone: NINE });
    for (const who of [nermin, can, { id: memberId }])
      expect(await change(who)).toMatchObject({ phone: NINE });
    for (const who of [ayse, elif, kemal]) await change(who).fails('forbidden');
    expect(isRefreshed(elif)).toBe(true);
    // Everybody may do it for themselves.
    for (const who of [mehmet, can, kemal]) await who.patch(`/members/${who.id}`, { phone: EIGHT });
  });

  test('needs its country, and can be typed with spaces and other digits', async () => {
    const { can } = await everyRole();
    const say = (phone: string) => can.patch(`/members/${can.id}`, { phone });
    for (const phone of ['0555 000 00 07', '+90', 'abc', '+90 555 000 00 07 12345678']) {
      await say(phone).fails('invalid_request');
    }
    expect(await say('+٩٠ ٥٥٥ ٠٠٠ ٠٠ ٠٧')).toMatchObject({ phone: SEVEN });
  });
});

describe('close contacts', () => {
  const choose = (by: TestMember, person: TestMember, chosen: { id: string }[]) =>
    by.put(`/members/${person.id}/close-contacts`, { memberIds: chosen.map((one) => one.id) });

  test('are chosen by the person, and the order counts', async () => {
    const { ayse, mehmet, elif, can } = await everyRole();
    const view = await choose(can, can, [elif, mehmet, elif]);
    expect(view.closeContactIds).toEqual([elif.id, mehmet.id]);
    const close = await ctx.access.closeContacts(await can.me());
    expect(close.map((one) => one.displayName)).toEqual(['Elif', 'Mehmet']);
    expect(messages(can)).toEqual([]);
    expect(kit.events(ayse, 'member.changed')).toMatchObject([{ data: { memberId: can.id } }]);
    expect(isRefreshed(can)).toBe(true);
    // With nobody chosen it is the owner, and for the owner the first adult.
    expect((await choose(can, can, [])).closeContactIds).toEqual([ayse.id]);
    expect((await seenBy(can, ayse)).closeContactIds).toEqual([mehmet.id]);
  });

  test('of a child or an elder can be set by an admin, who is named', async () => {
    const { ayse, mehmet, elif, nermin, can, kemal } = await everyRole();
    for (const person of [nermin, can]) {
      await choose(mehmet, person, [elif, kemal]);
      await choose(mehmet, person, [elif, kemal]);
      expect(messages(person)).toEqual([
        'Mehmet yakınlarını değiştirdi: Bir şey olursa artık önce Elif, Kemal haber alır.',
      ]);
    }
    await choose(mehmet, can, []);
    expect(messages(can).at(-1)).toContain('artık önce Ayşe haber alır');
    for (const person of [ayse, elif, kemal]) await choose(mehmet, person, [mehmet]).fails('forbidden');
  });

  test('are people of this family, and never the person', async () => {
    const { ayse, can } = await everyRole();
    const other = await everyRole();
    const place = await ayse.post('/invites', { role: 'adult', name: 'Dede' });
    await choose(can, can, [can]).fails('invalid_request');
    for (const id of [other.ayse.id, place.memberId, randomUUID()]) {
      await choose(can, can, [{ id }]).fails('not_found');
    }
  });
});

describe('emergency contacts', () => {
  const selin = { id: randomUUID(), name: 'Selin', phone: '+905550000088', relation: 'Komşu' };
  const deniz = { id: randomUUID(), name: 'Deniz', phone: '+905550000099', relation: null };
  const path = (person: TestMember) => `/members/${person.id}/emergency-contacts`;

  test('are seen and changed by the person, and for a child or an elder by admins and caregivers', async () => {
    const people = await everyRole();
    const mayFor = async (person: TestMember) => {
      const names: string[] = [];
      for (const who of Object.values(people)) {
        const answers = [
          await statusOf(who.get(path(person))),
          await statusOf(who.put(path(person), { items: [] })),
        ];
        expect([
          [200, 200],
          [403, 403],
        ]).toContainEqual(answers);
        if (answers[0] === 200) names.push(who.name);
      }
      return names;
    };
    expect(await mayFor(people.can)).toEqual(['Ayşe', 'Mehmet', 'Can', 'Kemal']);
    expect(await mayFor(people.nermin)).toEqual(['Ayşe', 'Mehmet', 'Nermin', 'Kemal']);
    for (const person of [people.ayse, people.elif, people.kemal]) {
      expect(await mayFor(person)).toEqual([person.name]);
    }
  });

  test('are on the phone for the SMS of an SOS, in their order', async () => {
    const { elif, can, kemal, nermin } = await everyRole();
    const items = [selin, { ...deniz, phone: '+90 555 000 00 99' }];
    expect(await kemal.put(path(can), { items })).toEqual({ items: [selin, deniz] });
    await kemal.put(path(can), { items });

    expect(messages(can)).toEqual([
      'Kemal acil durum kişilerini değiştirdi: Acil durum kişilerin artık: Selin, Deniz',
    ]);
    const { sos } = await can.phone.get('/config');
    expect(sos.smsRecipients.slice(-2)).toMatchObject([
      { name: 'Selin', phone: selin.phone },
      { name: 'Deniz', phone: deniz.phone },
    ]);
    expect(isRefreshed(can)).toBe(true);
    // Whoever may not see them does not even learn that they have changed.
    expect(kit.events(kemal, 'member.changed')).toHaveLength(1);
    for (const who of [elif, nermin]) expect(kit.events(who, 'member.changed')).toEqual([]);

    await kemal.put(path(can), { items: [] });
    expect(messages(can).at(-1)).toContain('Artık acil durum kişin yok.');
    await can.put(path(can), { items: [deniz] });
    expect(messages(can)).toHaveLength(2);
  });

  test('have a name, a number and an id of their own', async () => {
    const { elif, can } = await everyRole();
    const one = { ...selin, id: randomUUID() };
    const wrong = [
      [one, one],
      [{ ...one, phone: '112' }],
      [{ ...one, name: ' ' }],
      Array.from({ length: 11 }, () => ({ ...one, id: randomUUID() })),
    ];
    for (const items of wrong) await elif.put(path(elif), { items }).fails('invalid_request');
    await elif.put(path(elif), { items: [one] });
    await can.put(path(can), { items: [one] }).fails('conflict');
    expect(await can.get(path(can))).toEqual({ items: [] });
    expect(await elif.get(path(elif))).toEqual({ items: [one] });
  });
});
