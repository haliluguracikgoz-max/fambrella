import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { localDay, plus } from '../../core/time.ts';
import type { Json } from '../../testing/client.ts';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from '../auth/testing.ts';
import { openWith } from '../chat/testing.ts';
import { DEFAULTS } from '../safety/settings.ts';
import { fix, HOME, north, stories } from '../sos/testing.ts';
import { picture, sendPhoto } from './testing.ts';

/**
 * What people may ask for by law: everything we know about them, or none of it left. Mehmet and Zeynep do one of
 * everything with each other, so that every table knows something about her, from her and from others.
 */
const kit = await createKit({ env: BEHIND_PROXY });
const { newPhone } = createPhones(kit);
const { help, end } = stories(kit);
const { ctx, clock } = kit;

/** What somebody has typed. The name in it shows whose words they are, wherever they turn up. */
const words = ({ name }: TestMember, what: string) => `${name}: ${what}`;
/** What is there for the whole family. It stays when one of them goes, and then nobody can tell who wrote it. */
const SHARED = ['Yazlık', 'Veli toplantısı', 'Çaydanlık'];
const PHONES = { Mehmet: '+905550000066', Zeynep: '+905550000077' };
const TOLD_ONCE = 'Komşu Selin';

async function oneOfEverything(who: TestMember, other: TestMember, third: TestMember): Promise<void> {
  const now = () => clock.now();
  const today = localDay(now(), 'Europe/Istanbul');
  const at = (path: string) => `/members/${who.id}${path}`;

  await who.user.patch('/me', { displayName: who.name, phone: PHONES[who.name as keyof typeof PHONES] });
  await sendPhoto(kit, who.user, picture());
  await who.user.put('/me/consents/health', { version: '1', given: true });
  await who.patch(at(''), { relation: words(who, 'teyze') });
  await who.put(at('/close-contacts'), { memberIds: [other.id] });
  await who.put(at('/emergency-contacts'), {
    items: [{ id: randomUUID(), name: words(who, TOLD_ONCE), phone: '+905550000088', relation: null }],
  });
  await who.put(at('/silent-sos'), { to: [other.id], contacts: 'all' });
  await who.put(at('/safety'), { ...DEFAULTS, unreachable: { tellClose: true } });
  await who.put('/notification-prefs', { moods: false });
  await who.put('/quick-replies', { items: [words(who, 'yoldayım')] });
  await who.put(`/shares/${third.id}`, { mode: 'approximate' });
  await who.post('/invites', { role: 'adult', name: words(who, 'davetli'), email: 'selin@example.com' });

  const { id: placeId } = await who.post('/places', {
    name: SHARED[0],
    kind: 'other',
    ...HOME,
    radiusM: 150,
  });
  const wish = { memberId: other.id, onArrive: true, onLeave: true };
  await who.put(`/places/${placeId}/alerts`, { items: [wish] });
  const event = { kind: 'appointment', allDay: false, startsAt: plus(now(), '3h'), endsAt: null };
  await who.post('/events', { id: randomUUID(), title: SHARED[1], ...event, memberIds: [who.id, other.id] });
  await who.post('/events', { id: randomUUID(), title: words(who, 'dişçi'), ...event, memberIds: [who.id] });
  const { items: lists } = await who.get('/lists');
  await who.post(`/lists/${lists[0].id}/items`, { id: randomUUID(), text: SHARED[2] });
  await who.post(`/lists/${lists[1].id}/items`, { id: randomUUID(), text: 'Fatura', assigneeId: other.id });
  await who.post('/lists', { id: randomUUID(), kind: 'tasks', title: 'Tatil' });

  await who.put(at('/health-card'), {
    bloodType: 'A+',
    allergies: [words(who, 'fıstık')],
    conditions: [],
    notes: words(who, 'gözlük'),
    birthDate: '1980-05-05',
    includeMeds: true,
    showOnLockScreen: true,
  });
  const med = { name: words(who, 'Ventolin'), dose: '1 puf', times: ['12:30'], days: { kind: 'daily' } };
  await who.post('/meds', { id: randomUUID(), memberId: who.id, ...med, note: words(who, 'aç karnına') });
  await who.put('/mood', { day: today, level: 1, note: words(who, 'yorgunum') });
  await who.put('/mood-reminder', { enabled: true, at: '20:00' });

  const conversationId = await openWith(who, other);
  const write = (message: Json) => who.post(`/conversations/${conversationId}/messages`, message);
  await write({ id: randomUUID(), kind: 'text', body: words(who, 'kapıdayım') });
  const recording = Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from('ftypM4A \0\0\0\0'),
    Buffer.alloc(99, 7),
  ]);
  const { userId: ownerId, familyId } = who;
  const { id: mediaId } = await ctx.media.store({ kind: 'voice', bytes: recording, ownerId, familyId });
  await write({ id: randomUUID(), kind: 'voice', voice: { mediaId, ms: 4000, wave: [10, 20] } });
  await who.post('/reports', {
    id: randomUUID(),
    kind: 'member',
    targetId: other.id,
    reason: 'other',
    note: words(who, 'şaka'),
  });

  await who.phone.at(HOME);
  await clock.advance('6m');
  await who.phone.at(HOME);
  await who.phone.post('/pause', { at: now(), paused: true });
  await clock.advance('1m');
  await who.phone.post('/pause', { at: now(), paused: false });
  await who.phone.post('/power-off', { at: now(), battery: { pct: 3, charging: false } });
  await clock.advance('1m');
  await who.phone.online();
  await who.phone.beat();

  const [question] = (
    await who.post('/checkins', { id: randomUUID(), memberIds: [other.id], note: words(who, 'nasılsın') })
  ).items;
  await other.post(`/checkins/${question.id}/answer`, { answer: 'help', note: words(other, 'düştüm') });
  await clock.advance('1m');
  await who.post('/checkins', { id: randomUUID(), memberIds: [other.id] });
  const asked = kit.pushes(other, 'checkin.ask').at(-1);
  if (!asked) throw new Error('Nobody was asked');
  await other.phone.press(asked, 'ok');

  const siren = randomUUID();
  await who.post('/sirens', { id: siren, memberIds: [other.id], message: words(who, 'telefonuna bak') });
  await clock.advance('30s');
  await who.post(`/sirens/${siren}/stop`);

  const timer = (note: string) =>
    who.post('/timers', { id: randomUUID(), minutes: 15, note: words(who, note), alertIds: [other.id] });
  const { id: timerId } = await timer('bodrumdayım');
  await clock.advance('20m');
  await who.post(`/timers/${timerId}/done`);
  // These two still run when the account goes.
  await timer('asansördeyim');
  const dest = { name: words(who, 'sinema'), ...north(3000) };
  await who.post('/trips', { id: randomUUID(), dest, followerIds: [other.id] });
  await who.phone.at(north(300));

  const sos = await help(who, {
    point: fix(HOME, { at: now() }),
    note: words(who, 'merdiven'),
    smsSentTo: [other.name],
  });
  await other.post(`/sos/${sos.id}/respond`, { state: 'coming' });
  await clock.advance('2m');
  await end(who, sos.id);
  await clock.advance('2m');
}

/** The last we hear of them: they leave a place, call for help in secret, and the battery is empty. */
async function goSilent(who: TestMember): Promise<void> {
  for (const metres of [600, 900, 1200]) {
    await clock.advance('3m');
    await who.phone.at(north(metres));
  }
  const { id } = await help(who, { kind: 'silent' });
  await end(who, id);
  await who.phone.beat({ battery: { pct: 3, charging: false } });
  await who.phone.post('/power-off', { at: clock.now(), battery: { pct: 1, charging: false } });
  await who.phone.offline();
  await clock.advance('6m');
}

async function fullLives() {
  const people = await kit.family({
    members: { ayse: 'owner', mehmet: 'admin', zeynep: 'admin', nermin: 'elder' },
  });
  const { mehmet, zeynep, nermin } = people;
  const { zeynep: alone } = await kit.family({
    name: 'Zeynep’in evi',
    members: { zeynep: { role: 'owner', user: zeynep.user } },
  });
  await oneOfEverything(mehmet, zeynep, nermin);
  await oneOfEverything(zeynep, mehmet, nermin);
  await zeynep.put(`/members/${nermin.id}/health-card`, {
    bloodType: null,
    allergies: [],
    conditions: [],
    notes: 'Gözlüğü var',
    birthDate: null,
    includeMeds: false,
    showOnLockScreen: false,
  });
  await goSilent(mehmet);
  await goSilent(zeynep);
  return { ...people, alone };
}

const rowsOf = async (query: ReturnType<typeof sql.raw>): Promise<Json[]> =>
  (await ctx.db.execute(query)).rows as Json[];

/** The rows in which one of these texts stands, by table. */
async function traces(texts: string[]): Promise<Record<string, string[]>> {
  const tables = await rowsOf(
    sql.raw(`select tablename as name from pg_tables where schemaname = 'public' order by 1`),
  );
  const found: Record<string, string[]> = {};
  for (const { name } of tables) {
    const rows = await rowsOf(sql.raw(`select t::text as row from "${name}" t`));
    const hits = rows.map(({ row }) => row).filter((row) => texts.some((text) => row.includes(text)));
    if (hits.length > 0) found[name] = hits;
  }
  return found;
}

/** The tables that point at a person, a member or a device, and in which nothing points at this one. */
async function silentTables(who: TestMember): Promise<string[]> {
  const columns = await rowsOf(
    sql.raw(`select c.conrelid::regclass::text as name, a.attname as column, c.confrelid::regclass::text as target
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.confrelid::regclass::text in ('users', 'members', 'devices')`),
  );
  const mine: Record<string, string> = {
    users: `'${who.userId}'`,
    members: `select id from members where user_id = '${who.userId}'`,
    devices: `select id from devices where user_id = '${who.userId}'`,
  };
  const speaks = new Map<string, boolean>();
  for (const { name, column, target } of columns) {
    const [{ count }] = (await rowsOf(
      sql.raw(`select count(*)::int as count from ${name} where ${column} in (${mine[target]})`),
    )) as [Json];
    speaks.set(name, (speaks.get(name) ?? false) || count > 0);
  }
  return [...speaks].filter(([, any]) => !any).map(([name]) => name);
}

describe('somebody who has done one of everything', () => {
  test('goes without leaving a trace of themselves, in the app and on the website', async () => {
    const { mehmet, zeynep } = await fullLives();
    // A new table belongs into this story: let `oneOfEverything` write into it.
    expect(await silentTables(zeynep)).toEqual([]);
    const all = ['Zeynep', zeynep.email, PHONES.Zeynep, zeynep.userId, zeynep.phone.deviceId];

    await zeynep.user.delete('/me', { confirm: true });
    const left = await traces(all);
    expect(Object.keys(left).toSorted((a, b) => a.localeCompare(b))).toEqual([]);

    const computer = newPhone();
    const code = await computer.code(mehmet.email);
    await computer.app.post('/auth/delete', { email: mehmet.email, code });
    const alsoLeft = await traces([
      'Mehmet',
      mehmet.email,
      PHONES.Mehmet,
      mehmet.userId,
      mehmet.phone.deviceId,
    ]);
    expect(Object.keys(alsoLeft)).toEqual([]);
  }, 120_000);
});
