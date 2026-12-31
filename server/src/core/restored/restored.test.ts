import { randomUUID } from 'node:crypto';
import { eq, isNull, sql } from 'drizzle-orm';
import { describe, expect, test, vi } from 'vitest';
import {
  alarms,
  emergencies,
  envelopes,
  grants,
  jobs,
  members,
  notifications,
  users,
} from '../../db/schema/index.ts';
import { createPhones } from '../../modules/auth/testing.ts';
import { join } from '../../modules/families/membership.ts';
import { picture, sendPhoto } from '../../modules/me/testing.ts';
import { decide } from '../../modules/reports/desk.ts';
import { HOME, north, stories } from '../../modules/sos/testing.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember, type TestUser } from '../../testing/kit.ts';
import { localFiles, type FileStore } from '../media/files.ts';
import { plus } from '../time.ts';
import { createAge } from './age.ts';
import { readMarkers } from './markers.ts';
import { bringBack, findGap } from './restore.ts';

/** The database is lost, and yesterday's backup is put back. */
/** Everybody signs in here again and again, more often than we may send mails in a day. */
const kit = await createKit({ env: { MAIL_DAILY_LIMIT: 1000 } });
const { clock, files } = kit;
const { newPhone, screens, online } = createPhones(kit);
const { help } = stories(kit);

/** Each story makes a database and fills it again. */
const SLOW = { timeout: 120_000 };

/** What `scripts/restored.ts --yes` does. */
async function runScript() {
  const gap = await findGap({ age: kit.server.age, files });
  if (!gap) throw new Error('This database is no old one');
  await bringBack(kit.server, files, gap);
  await kit.server.age.check();
  await kit.settle();
}

/** The backup is made, then the day goes on, then the database is lost. Afterwards the script has run. */
async function loseTheDay(day: () => PromiseLike<unknown>): Promise<void> {
  await kit.server.age.check();
  const backup = await kit.backup();
  await clock.advance('10m');
  await day();
  await kit.settle();
  await kit.server.age.check();
  await kit.putBack(backup);
  await runScript();
}

/** The same person signs in again on the phone they have. */
async function comeBack(who: TestUser) {
  const session = await newPhone().signIn(who.email);
  const phone = await online(session);
  const app = screens(session);
  return { app, phone, in: (familyId: string, path = '') => app.get(`/families/${familyId}${path}`) };
}
/** Somebody comes into the family, as after an invitation. */
async function enter({ id: userId, name }: TestUser, familyId: string): Promise<string> {
  const joining = { familyId, userId, displayName: name, role: 'adult', mode: 'precise' } as const;
  return (await join(kit.ctx, joining)).id;
}
const namesIn = async (familyId: string) =>
  (await kit.ctx.access.family(familyId)).map(({ displayName }) => displayName).toSorted();
const roleOf = async ({ id }: TestMember) => {
  const [row] = await kit.ctx.db.select({ role: members.role }).from(members).where(eq(members.id, id));
  return row?.role;
};
const sharesOf = async (who: TestMember) =>
  Object.fromEntries(
    [...(await kit.ctx.shares.settings(await who.me()))].map(([id, { mine }]) => [id, mine.mode]),
  );

describe('a server on an old database', SLOW, () => {
  test('lets nobody in until the script has run, and says so to nobody but us', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    const { ayse: other } = await kit.family({ members: { ayse: 'owner' } });
    await kit.server.age.check();
    const backup = await kit.backup();
    await clock.advance('2m');
    await kit.server.age.check();
    await kit.putBack(backup);
    await kit.server.age.check();
    expect(kit.errors().map(({ message }) => message)).toEqual([
      'an old database was put back: nobody is let in until scripts/restored.ts has run',
    ]);

    const authorization = `Device ${ayse.user.tokens.deviceToken}`;
    const id = randomUUID();
    const calls = [
      { method: 'POST', url: '/v1/device/sos', headers: { authorization }, payload: { id } },
      { method: 'POST', url: '/v1/auth/otp', payload: { email: ayse.email, lang: 'tr' } },
      { method: 'GET', url: '/v1/me', headers: await other.user.bearer() },
      { method: 'GET', url: '/v1/nothing' },
    ] as const;
    for (const call of calls) {
      const answer = await kit.app.inject(call);
      expect(answer.statusCode).toBe(503);
      expect(answer.json().error.code).toBe('internal');
      expect(answer.headers['retry-after']).toBe('60');
    }
    // Railway must not take the container away in which the script has to run.
    expect((await kit.app.inject('/health')).statusCode).toBe(200);
    expect(await kit.ctx.db.select().from(emergencies)).toEqual([]);

    await runScript();
    expect((await kit.app.inject({ ...calls[0] })).statusCode).toBe(401);
    expect((await kit.app.inject({ ...calls[1] })).statusCode).toBe(200);
  });

  test('is none when it is new, and the script never touches one that is in use', async () => {
    await kit.server.age.check();
    expect(await findGap({ age: kit.server.age, files })).toBeNull();
    // As after `db:reset`: the files are older than the database.
    await kit.ctx.db.execute(sql`delete from database_age`);
    await kit.server.age.check();
    expect(kit.server.age.isOld()).toBe(false);
    expect(await findGap({ age: kit.server.age, files })).toBeNull();
  });

  test('begins when the files cannot be reached, and finds out as soon as they can', async () => {
    let isAway = false;
    const read: FileStore['read'] = async (name) => {
      if (isAway) throw new Error('The bucket answered 500 to GET');
      return files.read(name);
    };
    const { db, log } = kit.ctx;
    const age = createAge({ db, clock, log, files: { ...files, read } });
    await age.check();
    const before = await kit.backup();
    await age.check();
    await kit.putBack(before);
    const later = createAge({ db: kit.ctx.db, clock, log, files: { ...files, read } });
    isAway = true;
    await later.check();
    expect(later.isOld()).toBe(false);
    isAway = false;
    await later.check();
    expect(later.isOld()).toBe(true);
    kit.errors();
    // The script does not guess either.
    isAway = true;
    await expect(findGap({ age: later, files: { ...files, read } })).rejects.toThrow('500');
    await runScript();
  });

  test('stops when another database has taken over', async () => {
    // With a restore to a moment Railway leaves the old service running, and our server perhaps still uses it.
    const folder = `${process.env.TEMP ?? '/tmp'}/fb-test-media/${randomUUID()}`;
    const shared = localFiles(folder);
    const { db, log } = kit.ctx;
    await db.execute(sql`delete from database_age`);
    const old = createAge({ db, clock, log, files: shared });
    await old.check();
    const backup = await kit.backup();
    await old.check();
    const { age: stillUsed } = kit.server;
    expect(stillUsed.isOld()).toBe(false);

    await kit.putBack(backup);
    const next = createAge({ db: kit.ctx.db, clock, log, files: shared });
    await next.check();
    expect(next.isOld()).toBe(true);
    await next.lead();
    await next.check();
    expect(next.isOld()).toBe(false);
    await old.check();
    expect(old.isOld()).toBe(true);
    await next.check();
    expect(next.isOld()).toBe(false);
    kit.errors();
    await kit.ctx.db.execute(sql`delete from database_age`);
  });
});

describe('after yesterday’s backup was put back', SLOW, () => {
  test('whoever has left, was removed or has deleted the account is gone again', async () => {
    const { ayse, mehmet, zeynep, can, selin } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', can: 'child', selin: 'adult' },
    });
    const { deniz } = await kit.family({ name: 'Deniz’in evi', members: { deniz: 'owner' } });
    const { elif, kemal } = await kit.family({
      name: 'Kaya',
      members: { elif: 'owner', kemal: 'adult' },
    });
    await loseTheDay(async () => {
      await zeynep.post('/leave');
      await ayse.delete(`/members/${mehmet.id}`);
      await selin.user.delete('/me', { confirm: true });
      await deniz.user.delete('/me', { confirm: true });
      await elif.delete('/');
    });

    expect(await namesIn(ayse.familyId)).toEqual(['Ayşe', 'Can']);
    const left = await kit.ctx.db.select({ id: users.id, email: users.email }).from(users);
    const isThere = ({ userId }: TestMember) => left.some(({ id }) => id === userId);
    expect([ayse, mehmet, zeynep, can, selin, deniz, elif, kemal].filter(isThere)).toEqual([
      ayse,
      mehmet,
      zeynep,
      can,
      elif,
      kemal,
    ]);
    // Neither the one who was shut out nor the one who has gone gets back in.
    for (const who of [mehmet, zeynep]) {
      const { app } = await comeBack(who.user);
      await app.get(`/families/${ayse.familyId}`).fails('not_found');
      expect((await app.get('/me')).memberships).toEqual([]);
    }
    const { app } = await comeBack(kemal.user);
    await app.get(`/families/${elif.familyId}`).fails('not_found');
  });

  test('nor does it bring back whoever left while the files were away for half a day', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult', can: 'child' } });
    await loseTheDay(async () => {
      const write = vi.spyOn(files, 'write').mockRejectedValue(new Error('The bucket answered 503 to PUT'));
      await mehmet.post('/leave');
      await clock.advance('12h');
      write.mockRestore();
      await clock.advance('15m');
    });
    expect(kit.errors().filter(({ givenUp }) => givenUp)).toEqual([]);
    expect(await namesIn(ayse.familyId)).toEqual(['Ayşe', 'Can']);
  });

  test('nobody sees anybody until both have said so again, and nobody comes in with an old invitation', async () => {
    const { ayse, mehmet, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', can: 'child' },
    });
    await ayse.phone.at(HOME);
    await ayse.put('/shares', { mode: 'precise' });
    const { code } = await ayse.post('/invites', { role: 'adult', name: 'Zeynep' });
    const trip = { id: randomUUID(), dest: { name: 'okul', ...north(3000) }, followerIds: [ayse.id] };
    await can.post('/trips', trip);
    // What the backup still says: everybody sees everybody. Since then she has switched it off.
    await loseTheDay(() => ayse.share([mehmet, can], { mode: 'off' }));

    expect(await sharesOf(ayse)).toEqual({ [mehmet.id]: 'off', [can.id]: 'off' });
    expect(await sharesOf(can)).toEqual({ [ayse.id]: 'off', [mehmet.id]: 'off' });
    expect(await kit.ctx.db.select().from(grants)).toEqual([]);
    const his = await comeBack(mehmet.user);
    const seen = async () =>
      (await his.in(ayse.familyId, '/locations')).items.map(({ memberId }: Json) => memberId);
    expect(await seen()).toEqual([]);
    const { items } = await his.in(ayse.familyId, '/shares');
    // The app asks who has not chosen yet.
    expect(items.map(({ mine }: Json) => mine)).toEqual([
      { mode: 'off', chosen: false, temp: null },
      { mode: 'off', chosen: false, temp: null },
    ]);
    const stranger = await newPhone().signIn('zeynep.new@example.com');
    const accept = { displayName: 'Zeynep', mode: 'precise' };
    await screens(stranger).post(`/invites/${code}/accept`, accept).fails('invite_invalid');

    await his.app.put(`/families/${ayse.familyId}/shares/${ayse.id}`, { mode: 'precise' });
    expect(await seen()).toEqual([]);
    const hers = await comeBack(ayse.user);
    await hers.app.put(`/families/${ayse.familyId}/shares/${mehmet.id}`, { mode: 'precise' });
    await hers.phone.at(HOME);
    expect(await seen()).toEqual([ayse.id]);
  });

  test('everybody signs in again and reads once why they are asked', async () => {
    const { ayse, mehmet } = await kit.family({
      members: { ayse: 'owner', mehmet: { role: 'adult', lang: 'en' } },
    });
    await loseTheDay(async () => {});
    for (const { user } of [ayse, mehmet]) {
      const headers = await user.bearer();
      expect((await kit.app.inject({ url: '/v1/me', headers })).statusCode).toBe(401);
      const native = { authorization: `Device ${user.tokens.deviceToken}` };
      const config = await kit.app.inject({ url: '/v1/device/config', headers: native });
      expect(config.statusCode).toBe(401);
    }

    const { phone } = await comeBack(ayse.user);
    const told = (from: { received: Json[] }) =>
      from.received.filter(({ type }) => type === 'account.restored');
    expect(told(phone)).toMatchObject([
      {
        title: 'Seni kimin göreceğini yeniden seç',
        body:
          'Bir arıza yüzünden eski bir yedeğe döndük. Sen seçene kadar kimse nerede olduğunu görmez. ' +
          'SOS’un kime gideceğine, yakınlarına ve engellediklerine de bak.',
        notify: { link: '/sharing', actions: [{ label: 'Aile', kind: 'link', link: '/family' }] },
      },
    ]);
    // Not again on the next device, and not for somebody who is new.
    await clock.advance('2m');
    expect(told((await comeBack(ayse.user)).phone)).toEqual([]);
    const english = newPhone({ lang: 'en' });
    const his = await online(await english.signIn(mehmet.email));
    expect(told(his)).toMatchObject([{ title: 'Choose again who sees where you are' }]);
    expect(told(await online(await newPhone().signIn('someone.new@example.com')))).toEqual([]);
  });

  test('a silent SOS never reaches whom somebody has left out since then', async () => {
    const { ayse, mehmet, zeynep, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', can: 'adult' },
    });
    const contact = (name: string, phone: string) => ({ id: randomUUID(), name, phone, relation: null });
    const contacts = [contact('Komşu', '+905550000091'), contact('Kayınvalide', '+905550000092')];
    await ayse.put(`/members/${ayse.id}/emergency-contacts`, { items: contacts });
    await zeynep.put(`/members/${zeynep.id}/emergency-contacts`, {
      items: contacts.map((one) => ({ ...one, id: randomUUID() })),
    });
    const kemal = await kit.user('Kemal');
    await loseTheDay(async () => {
      const chosen = { to: [zeynep.id, can.id], contacts: [contacts[0]?.id] };
      await ayse.put(`/members/${ayse.id}/silent-sos`, chosen);
      // Can leaves out somebody who has created an account after the backup, so this database does not know him.
      await enter(await kit.user('Deniz'), ayse.familyId);
      const others = [ayse, mehmet, zeynep].map((one) => one.id);
      await can.put(`/members/${can.id}/silent-sos`, { to: others, contacts: 'all' });
    });

    const phonesOf = async (who: TestMember) =>
      (await kit.ctx.emergencies.smsRecipients(who.userId, { evenLeft: true })).silent
        .map(({ name }) => name)
        .toSorted();
    expect(await phonesOf(ayse)).toEqual(['Can', 'Komşu', 'Zeynep']);
    // She has left nobody out, so nothing changes for her.
    expect(await phonesOf(zeynep)).toEqual(['Ayşe', 'Can', 'Kayınvalide', 'Komşu', 'Mehmet']);

    // Whoever comes now could be that person, so nobody new gets Can’s silent SOS by himself.
    await kit.ctx.db.update(users).set({ phone: '+905550000093' }).where(eq(users.id, kemal.id));
    await enter(kemal, ayse.familyId);
    expect(await phonesOf(can)).toEqual(['Ayşe', 'Mehmet', 'Zeynep']);
    expect(await phonesOf(zeynep)).toContain('Kemal');

    const her = await comeBack(ayse.user);
    const his = await comeBack(mehmet.user);
    const zeynepBack = await comeBack(zeynep.user);
    await help(her, { kind: 'silent', point: null });
    expect(zeynepBack.phone.received.filter(({ type }) => type === 'sos.start')).toHaveLength(1);
    expect(his.phone.received.filter(({ type }) => type.startsWith('sos.'))).toEqual([]);
  });

  test('health data somebody has taken back stays away, and nobody else is asked anew', async () => {
    const { nermin, kemal } = await kit.family({ members: { nermin: 'owner', kemal: 'admin' } });
    const card = {
      bloodType: '0+',
      allergies: [],
      conditions: ['Astım'],
      notes: null,
      birthDate: null,
      includeMeds: true,
      showOnLockScreen: true,
    };
    const agree = (given: boolean) => ({ version: '1', given });
    for (const who of [nermin, kemal]) {
      await who.user.put('/me/consents/health', agree(true));
      await who.put(`/members/${who.id}/health-card`, card);
    }
    await loseTheDay(() => nermin.user.put('/me/consents/health', agree(false)));
    const his = await comeBack(kemal.user);
    const cardOf = ({ id }: TestMember) => his.in(nermin.familyId, `/members/${id}/health-card`);
    expect(await cardOf(nermin)).toMatchObject({ bloodType: null, conditions: [] });
    expect(await cardOf(kemal)).toMatchObject({ bloodType: '0+', conditions: ['Astım'] });
    expect((await his.app.get('/me')).user.consents.health).toMatchObject({ version: '1' });
  });

  test('roles are as they were last, and a family always has one owner', async () => {
    const { ayse, mehmet, zeynep } = await kit.family({
      members: { ayse: 'owner', mehmet: 'admin', zeynep: 'adult' },
    });
    const { elif, can, selin } = await kit.family({
      name: 'Kaya',
      members: { elif: 'owner', can: 'adult', selin: 'admin' },
    });
    await loseTheDay(async () => {
      await ayse.patch(`/members/${mehmet.id}`, { role: 'adult' });
      await ayse.post('/owner', { memberId: zeynep.id });
      // The new owner came after the backup.
      const memberId = await enter(await kit.user('Deniz'), elif.familyId);
      await elif.post('/owner', { memberId });
      await elif.user.delete('/me', { confirm: true });
    });
    expect([await roleOf(ayse), await roleOf(mehmet), await roleOf(zeynep)]).toEqual([
      'admin',
      'adult',
      'owner',
    ]);
    expect([await roleOf(can), await roleOf(selin)]).toEqual(['adult', 'owner']);
  });

  test('what ran at that time is over without a word, but a timer whose time is not up goes on', async () => {
    const { ayse, mehmet, zeynep, can } = await kit.family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', can: 'adult' },
    });
    const everybody = [ayse, mehmet, zeynep, can];
    await ayse.put(`/members/${ayse.id}/close-contacts`, { memberIds: [mehmet.id] });
    await help(can, { point: null });
    await help(zeynep, { kind: 'silent' });
    await mehmet.post('/checkins', { id: randomUUID(), memberIds: [ayse.id] });
    await mehmet.post('/sirens', { id: randomUUID(), memberIds: [ayse.id] });
    const trip = { id: randomUUID(), dest: { name: 'iş', ...north(3000) }, followerIds: [ayse.id] };
    await mehmet.post('/trips', trip);
    const timer = (minutes: number) => ({ id: randomUUID(), minutes, alertIds: [mehmet.id] });
    const short = await ayse.post('/timers', timer(5));
    const long = await mehmet.post('/timers', { ...timer(240), alertIds: [ayse.id] });
    await clock.advance('1m');
    const said = () =>
      kit.ctx.db.select({ id: notifications.id, title: notifications.title }).from(notifications);
    const before = await said();
    await loseTheDay(() => clock.advance('30m'));

    const { db } = kit.ctx;
    expect(await said()).toEqual(before);
    expect(await db.select().from(emergencies).where(isNull(emergencies.endedAt))).toEqual([]);
    expect(await db.select().from(envelopes)).toEqual([]);
    expect(await db.select().from(alarms)).toEqual([]);
    const waiting = (await db.select({ kind: jobs.kind }).from(jobs)).map(({ kind }) => kind);
    for (const what of ['sos', 'trip', 'siren', 'checkin', 'alarm', 'device'])
      expect(waiting.filter((kind) => kind.startsWith(`${what}.`))).toEqual([]);

    const back: Awaited<ReturnType<typeof comeBack>>[] = [];
    for (const { user } of everybody) back.push(await comeBack(user));
    const [her, his] = back;
    if (!her || !his) throw new Error('Nobody came back');
    expect((await her.in(ayse.familyId, `/timers/${short.id}`)).status).not.toBe('running');
    expect((await his.in(ayse.familyId, `/timers/${long.id}`)).status).toBe('running');

    await clock.advance('3h');
    const heard = ({ phone }: { phone: { received: Json[] } }) =>
      phone.received.map(({ type }) => type).filter((type) => type !== 'config.changed');
    // The phone of whoever has the timer reports often, as with every timer.
    expect(heard(his)).toEqual(['live.start', 'account.restored']);
    for (const other of back) if (other !== his) expect(heard(other)).toEqual(['account.restored']);
    // And when its time is up, the phone asks as always.
    await clock.advance('1h');
    expect(heard(his)).toContain('timer.due');
  });

  test('photos that came later are removed, and the marks as well when no backup is older', async () => {
    const { ayse } = await kit.family({ members: { ayse: 'owner' } });
    await sendPhoto(kit, ayse.user, picture());
    await files.write('note.txt', Buffer.from('from us'), 'text/plain');
    const before = await files.list();
    await loseTheDay(async () => {
      await sendPhoto(kit, ayse.user, picture());
      await ayse.user.put('/me/consents/health', { version: '1', given: true });
      await ayse.user.put('/me/consents/health', { version: '1', given: false });
    });
    expect((await files.list()).length).toBeGreaterThanOrEqual(before.length);
    expect((await readMarkers(files, new Date(0))).map(({ kind }) => kind)).toContain('noHealth');
    await kit.ctx.cleanup.start();
    await kit.settle();
    const { rows } = await kit.ctx.db.execute<{ id: string }>(sql`select id from media`);
    expect((await files.list()).toSorted()).toEqual([...rows.map(({ id }) => id), 'note.txt'].toSorted());
    await files.remove('note.txt');

    await clock.jump('34d');
    expect(await readMarkers(files, new Date(0))).not.toEqual([]);
    await clock.jump('2d');
    expect(await readMarkers(files, plus(clock.now(), '-90d'))).toEqual([]);
  });

  test('whom we have suspended does not write again, and whom we have forgiven does', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await kit.ctx.accounts.suspend(mehmet.userId);
    await clock.advance('1m');
    await loseTheDay(async () => {
      await kit.ctx.accounts.suspend(ayse.userId);
      await clock.advance('1m');
      await kit.ctx.accounts.restore(mehmet.userId);
    });
    const [hers, his] = [await ayse.me(), await mehmet.me()];
    expect([hers.suspended, his.suspended]).toEqual([true, false]);
  });

  test('what we have taken away after a report does not come back with it', async () => {
    const { ayse, kemal } = await kit.family({ members: { ayse: 'owner', kemal: 'adult' } });
    await sendPhoto(kit, kemal.user, picture(1));
    const path = `/conversations/${ayse.familyId}/messages`;
    const send = (body: string) => kemal.post(path, { id: randomUUID(), kind: 'text', body });
    const [bad, good] = [await send('Kötü söz'), await send('İyi söz')];
    await loseTheDay(async () => {
      for (const [kind, targetId] of [
        ['message', bad.id],
        ['photo', kemal.id],
      ]) {
        const id = randomUUID();
        await ayse.post('/reports', { id, kind, targetId, reason: 'child' });
        await decide(kit.ctx, id, 'remove');
        await kit.settle();
      }
    });
    const again = await comeBack(ayse.user);
    const { items } = await again.in(ayse.familyId, path);
    expect(items).toMatchObject([
      { id: good.id, body: 'İyi söz', removed: false },
      { id: bad.id, body: null, removed: true },
    ]);
    const { members: people } = await again.in(ayse.familyId);
    expect(people.find(({ id }: Json) => id === kemal.id).avatar.photoUrl).toBeNull();
  });

  test('when the script is cut off in the middle nobody gets in, and it can run again', async () => {
    const { ayse, mehmet } = await kit.family({ members: { ayse: 'owner', mehmet: 'adult' } });
    await kit.server.age.check();
    const backup = await kit.backup();
    await clock.advance('10m');
    await ayse.delete(`/members/${mehmet.id}`);
    await kit.putBack(backup);
    const gap = await findGap({ age: kit.server.age, files });
    if (!gap) throw new Error('This database is no old one');
    const list = async () => Promise.reject(new Error('The bucket answered 500 to GET'));
    await expect(bringBack(kit.server, { ...files, list }, gap)).rejects.toThrow('500');
    await kit.server.age.check();
    expect(kit.server.age.isOld()).toBe(true);
    kit.errors();

    await runScript();
    expect(kit.server.age.isOld()).toBe(false);
    expect(await namesIn(ayse.familyId)).toEqual(['Ayşe']);
  });

  test('the shop is asked again what everybody has bought', async () => {
    const ayse = await kit.user('Ayşe', { licence: 'trial' });
    const bought = plus(clock.now(), '300d');
    await loseTheDay(async () => {});
    const word = { givesAccess: true, renews: true, store: 'play' as const, years: [] };
    const [row] = await kit.ctx.db.select().from(users).where(eq(users.id, ayse.id));
    kit.ctx.licence.askWith(async (id) =>
      id === row?.licenceId
        ? { ...word, paidUntil: bought }
        : { ...word, givesAccess: false, paidUntil: null },
    );
    await clock.advance('5m');
    const { app } = await comeBack(ayse);
    expect(await app.get('/me/licence')).toMatchObject({ state: 'active' });
  });
});
