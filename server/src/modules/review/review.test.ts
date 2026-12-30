import { and, eq, inArray, isNull } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { issueAccessToken } from '../../core/identity.ts';
import { addDays, localDay, plus } from '../../core/time.ts';
import * as tables from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { BEHIND_PROXY, createPhones } from '../auth/testing.ts';
import { SPOTS } from './way.ts';
import { wordIn } from './word.ts';

const PLAY = { email: 'play@review.fambrella.online', code: '482913', ended: false };
/** Their time is over: they are to see the page that sells. */
const BUY = { email: 'play-buy@review.fambrella.online', code: '570246', ended: true };
const US = 'us@example.com';
const env = { ...BEHIND_PROXY, MAIL_REPLY_TO: US, REVIEW_ACCOUNTS: [PLAY, BUY] };
const kit = await createKit({ env });
const { clock } = kit;
const { newPhone, screens, online } = createPhones(kit);

/** Somebody of Google: signs in, opens the app and looks into the family. */
async function tester(account = PLAY) {
  const phone = newPhone({ lang: 'en', timezone: 'Europe/Dublin' });
  const result = await phone.enter(account.email, account.code);
  const app = screens(result);
  const { memberships } = await app.get('/me');
  const fid = memberships[0].family.id;
  const state = await app.get(`/families/${fid}`);
  const [kate, tom] = ['Kate', 'Tom'].map((name) =>
    state.members.find((member: { displayName: string }) => member.displayName === name),
  );
  const get = (path: string) => app.get(`/families/${fid}${path}`);
  const talk = `/families/${fid}/conversations/${fid}`;
  return {
    account: result,
    app,
    fid,
    state,
    kate,
    tom,
    get,
    phone: await online(result),
    write: (body: string) => app.post(`${talk}/messages`, { id: crypto.randomUUID(), kind: 'text', body }),
    said: async (): Promise<string[]> =>
      (await app.get(`${talk}/messages`)).items.map((one: { body: string }) => one.body),
    tomIs: async () =>
      (await get('/locations')).items.find((one: { memberId: string }) => one.memberId === tom.id),
  };
}

/** What waits to be done for any tester. */
const planned = async () =>
  (await kit.ctx.db.select({ key: tables.jobs.key }).from(tables.jobs))
    .map(({ key }) => key)
    .filter((key) => key.startsWith('review:'));

beforeEach(async () => {
  // The testers of the test before have gone home.
  await clock.advance('1d');
});

test('the words, however somebody writes them', () => {
  for (const text of ['SIREN', 'Siren!', ' siren ', 'SİREN', 'sıren']) expect(wordIn(text)).toBe('siren');
  expect(['Sor', 'ask?', 'GİT', 'go.', 'S.O.S.'].map(wordIn)).toEqual(['ask', 'ask', 'go', 'go', 'sos']);
  expect(['hello', '', 'constructor', 'go home', null].map(wordIn)).toEqual([null, null, null, null, null]);
});

test('whoever signs in finds a family that has been living there for days', async () => {
  await clock.advance('3h'); // it is noon in Dublin
  const today = localDay(clock.now(), 'Europe/Dublin');
  const { state, get, app, fid, tom, kate, said, tomIs, phone } = await tester();
  expect(state.family).toMatchObject({ name: 'Our family' });
  expect(state.members).toHaveLength(2);
  expect(state.me).toBe(kate.id);
  expect([kate.role, tom.role, kate.phone, tom.phone]).toEqual(['owner', 'adult', null, null]);
  expect((await get('/places')).items.map((place: { name: string }) => place.name).toSorted()).toEqual([
    'Home',
    'Library',
  ]);
  expect((await tomIs()).point).toMatchObject(SPOTS.library);
  const { user } = await app.get('/me');
  expect(user.displayName).toBe('Kate');

  const dayOf = (day: string) => get(`/members/${tom.id}/history?day=${day}`);
  const [now, before] = [await dayOf(today), await dayOf(addDays(today, -1))];
  const placesOf = ({ stays }: { stays: { place: { name: string } | null }[] }) =>
    stays.map(({ place }) => place?.name);
  expect(placesOf(now)).toEqual(['Home', 'Library']);
  expect(now.moves).toMatchObject([{ motion: 'walking' }]);
  expect(placesOf(before)).toEqual(['Home', 'Library', 'Home']);
  expect(await said()).toHaveLength(5);
  const { items: conversations } = await get('/conversations');
  expect(conversations[0]).toMatchObject({ id: fid, unread: 1 });
  expect((await get(`/events?from=${today}&to=${addDays(today, 2)}`)).items).toHaveLength(1);
  const lists = (await get('/lists')).items;
  const items = lists.flatMap((list: { items: { text: string }[] }) => list.items);
  expect(items.map((item: { text: string }) => item.text)).toEqual(['Milk', 'Bread', 'Tomatoes']);
  // Nothing of all this rings or stands in the bell when somebody comes for the first time.
  expect((await app.get('/notifications')).items).toEqual([]);
  expect(phone.received.filter(({ notify }) => notify !== null)).toEqual([]);
});

test('SIREN, SOS, ASK and GO do what the instructions say, 15 seconds later', async () => {
  const { write, phone, tomIs, said, get, tom } = await tester();
  const arrived = (type: string) => phone.received.filter((push) => push.type === type);

  await write('Siren!');
  await clock.advance('14s');
  expect(arrived('siren.start')).toEqual([]);
  await clock.advance('2s');
  expect(arrived('siren.start')).toMatchObject([{ priority: 'critical', body: 'Test' }]);

  await write('ask');
  await clock.advance('16s');
  expect(arrived('checkin.ask')).toHaveLength(1);

  await write('SOS');
  await clock.advance('16s');
  expect(arrived('sos.start')).toMatchObject([{ priority: 'critical', data: { phone: null, quiet: false } }]);
  expect(arrived('sos.end')).toEqual([]);
  await clock.advance('2m');
  expect(arrived('sos.end')).toHaveLength(1);

  await write('go');
  await clock.advance('3m');
  const under = (await tomIs()).point;
  expect(under.motion).toBe('walking');
  await clock.advance('6m');
  expect((await tomIs()).point).toMatchObject(SPOTS.home);
  const events = (await get(`/place-events?memberId=${tom.id}`)).items;
  expect(events.slice(0, 2).map(({ kind }: { kind: string }) => kind)).toEqual(['enter', 'exit']);
  expect(arrived('place.event').map(({ data }) => data.kind)).toEqual(['leave', 'arrive']);
  expect(await said()).toHaveLength(9);
});

test('asked to go again before he is ready, he sets out as soon as he has arrived', async () => {
  const { write, phone } = await tester();
  const ways = () => phone.received.filter(({ type }) => type === 'place.event').map(({ data }) => data.kind);
  await write('go');
  await clock.advance('7m');
  await write('go');
  await write('go');
  await clock.advance('9m');
  expect(ways()).toEqual(['leave', 'arrive', 'leave']);
  await clock.advance('20m');
  expect(ways()).toEqual(['leave', 'arrive', 'leave', 'arrive']);
});

test('anything else is answered with the four words, in the language of the app', async () => {
  const { write, said, app } = await tester();
  await write('Is anybody there?');
  await clock.advance('16s');
  expect((await said())[0]).toMatch(/SIREN.*SOS.*ASK.*GO/s);
  await app.patch('/me', { lang: 'tr' });
  await write('Kimse var mı?');
  await clock.advance('16s');
  expect((await said())[0]).toMatch(/SIREN.*SOS.*SOR.*GIT/s);
});

test('a siren too many is explained in the chat', async () => {
  const { write, said, phone } = await tester();
  for (let i = 0; i < 6; i += 1) {
    await write('siren');
    await clock.advance('20s');
  }
  expect(phone.received.filter((push) => push.type === 'siren.start')).toHaveLength(5);
  expect((await said())[0]).toContain('5 times an hour');
});

test('Tom answers what a tester sends him', async () => {
  const { app, fid, tom, get } = await tester();
  const sos = {
    id: crypto.randomUUID(),
    kind: 'sos',
    at: clock.now(),
    point: null,
    note: null,
    smsSentTo: [],
  };
  const base = `/families/${fid}`;
  await app.post(`${base}/checkins`, { memberIds: [tom.id] });
  await app.post(`${base}/sirens`, { id: crypto.randomUUID(), memberIds: [tom.id] });
  await clock.advance('11s');
  expect((await get('/checkins?state=recent')).items[0]).toMatchObject({ state: 'ok' });
  expect((await get('/sirens')).items[0].targets).toMatchObject([{ memberId: tom.id, state: 'answered' }]);
  const { phone } = await tester(BUY);
  await phone.post('/sos', sos);
  await clock.advance('11s');
  expect(phone.received.findLast((push) => push.type === 'sos.reach')?.data.coming).toHaveLength(1);
});

test('nobody else is ever touched, and nothing is planned while nobody is there', async () => {
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'child' } });
  await clock.advance('1h');
  await kit.settle();
  expect(await planned()).toEqual([]);

  const before = await ayse.get('');
  await ayse.post(`/conversations/${ayse.familyId}/messages`, {
    id: crypto.randomUUID(),
    kind: 'text',
    body: 'siren',
  });
  await clock.advance('20s');
  expect(can.phone.received.filter((push) => push.type === 'siren.start')).toEqual([]);
  expect(await planned()).toEqual([]);

  const one = await tester();
  await one.write('go');
  await clock.advance('20s');
  expect(await planned()).not.toEqual([]);
  expect((await ayse.get('')).members).toEqual(before.members);
  // An hour later nobody is there any more, and after the night nothing is left to do.
  await clock.advance('1d');
  expect(await planned()).toEqual([]);
  expect(one.phone.received.filter(({ type }) => type.startsWith('safety.'))).toEqual([]);
});

test('whatever a tester did, the next one finds the family as it was', async () => {
  const first = await tester();
  const base = `/families/${first.fid}`;
  await first.app.delete(`${base}/members/${first.tom.id}`);
  await first.app.patch(base, { name: 'Something rude' });
  await first.write('Something rude');
  await clock.advance('10m');
  const second = await tester();
  expect(second.fid).toBe(first.fid);
  expect(second.state).toMatchObject({
    family: { name: 'Our family' },
    members: [{ id: first.kate.id }, { id: first.tom.id }],
  });
  expect(await second.said()).not.toContain('Something rude');

  await second.app.delete(base);
  await second.app.delete('/me', { confirm: true });
  const third = await tester();
  expect(third.fid).toBe(first.fid);
  expect(third.state.members).toHaveLength(2);
  expect(third.account.user.id).not.toBe(first.account.user.id);
});

test('whoever is to buy finds the same family behind the page that sells', async () => {
  const { app, fid, tom, get, write, said, phone } = await tester(BUY);
  expect((await app.get('/me')).licence).toMatchObject({ state: 'ended', alarms: true });
  await app.get(`/families/${fid}/locations`).fails('licence_required');
  await app.post(`/families/${fid}/sirens`, { memberIds: [tom.id] }).fails('licence_required');

  await kit.ctx.licence.set(BUY.email, { paidUntil: plus(clock.now(), '365d'), givesAccess: true });
  await kit.settle();
  expect((await get('/locations')).items[0]).toMatchObject({ memberId: tom.id });
  await write('siren');
  await clock.advance('16s');
  expect(phone.received.some(({ type }) => type === 'siren.start')).toBe(true);
  expect(await said()).toContain('siren');

  // Tom has not to pay, or there would be nobody to see.
  const his = await kit.ctx.licence.of(tom.userId);
  expect(his).toMatchObject({ state: 'active', until: null });
});

test('two testers at once do not disturb each other', async () => {
  const first = await tester();
  await first.write('Hello');
  const second = await tester();
  expect(await second.said()).toContain('Hello');
  await second.write('siren');
  await clock.advance('16s');
  for (const { phone } of [first, second]) {
    expect(phone.received.filter((push) => push.type === 'siren.start')).toHaveLength(1);
  }
});

test('the server goes on after a restart', async () => {
  const { write, phone } = await tester();
  await write('sos');
  await kit.restart();
  await phone.online();
  await clock.advance('3m');
  expect(phone.received.map((push) => push.type)).toEqual(expect.arrayContaining(['sos.start', 'sos.end']));
});

test('no phone number can be saved, except on the phone it was typed on, for an hour', async () => {
  const [mine, other] = [await tester(), await tester()];
  const phone = '+905550000001';
  const base = `/families/${mine.fid}/members/${mine.kate.id}`;
  await mine.app.patch('/me', { phone }).fails('conflict');
  await mine.app.patch(base, { phone }).fails('conflict');

  const items = [{ id: crypto.randomUUID(), name: 'My second phone', phone, relation: null }];
  const put = await mine.app.put(`${base}/emergency-contacts`, { items });
  expect(put).toEqual({ items });
  expect(await mine.app.get(`${base}/emergency-contacts`)).toEqual({ items });
  expect(await other.app.get(`${base}/emergency-contacts`)).toEqual({ items: [] });

  const numbers = async ({ phone: device }: typeof mine) => (await device.get('/config')).sos;
  const sms = [{ name: 'My second phone', phone }];
  expect(await numbers(mine)).toMatchObject({ smsRecipients: sms, silentSmsRecipients: sms });
  expect(await numbers(other)).toMatchObject({ smsRecipients: [], silentSmsRecipients: [] });

  // It is used after 50 minutes, so the hour begins anew. Whom the phone has written to is not kept.
  await clock.advance('50m');
  const id = crypto.randomUUID();
  const about = { kind: 'sos', at: clock.now(), point: null, note: null };
  await mine.phone.post('/sos', { id, ...about, smsSentTo: [phone] });
  const [stored] = await kit.ctx.db.select().from(tables.sosAlerts).where(eq(tables.sosAlerts.id, id));
  expect(stored?.smsSentTo).toEqual([]);
  await mine.phone.post(`/sos/${id}/end`, { reason: 'safe' });
  await clock.advance('50m');
  expect((await numbers(mine)).smsRecipients).toEqual(sms);
  await clock.advance('11m');
  expect((await numbers(mine)).smsRecipients).toEqual([]);
  expect(await kit.ctx.db.select().from(tables.reviewContacts)).toEqual([]);

  // And when the family is made anew they are gone too.
  await (await tester()).app.put(`${base}/emergency-contacts`, { items });
  expect(await kit.ctx.db.select().from(tables.reviewContacts)).toHaveLength(1);
  await clock.advance('10m');
  await tester();
  expect(await kit.ctx.db.select().from(tables.reviewContacts)).toEqual([]);
});

test('a report of a tester says that it is one, and that of a family does not', async () => {
  const { app, fid, tom } = await tester();
  const { ayse, can } = await kit.family({ members: { ayse: 'owner', can: 'adult' } });
  const about = (targetId: string) => ({
    id: crypto.randomUUID(),
    kind: 'member',
    targetId,
    reason: 'danger',
  });
  await app.post(`/families/${fid}/reports`, about(tom.id));
  await ayse.post('/reports', about(can.id));
  await clock.advance('1m');
  expect(kit.mails(US).map(({ subject }) => subject)).toEqual([
    'Test for a shop, nothing to do: DANGER: a person was reported',
    'DANGER: a person was reported',
  ]);
});

test('Tom belongs to nobody but this family, and his tokens open nothing else', async () => {
  const [one, two] = [await tester(PLAY), await tester(BUY)];
  expect(one.fid).not.toBe(two.fid);
  const people = await kit.ctx.db
    .select({ email: tables.users.email, review: tables.users.review })
    .from(tables.users)
    .where(inArray(tables.users.email, [`tom.${PLAY.email}`, `tom.${BUY.email}`]));
  expect(people.map(({ review }) => review)).toEqual([true, true]);
  // Nobody can sign in as him: there is no mail, and the code of the testers is not his.
  const address = `tom.${PLAY.email}`;
  const stranger = newPhone();
  await stranger.app.post('/auth/otp', { email: address, lang: 'en' });
  expect(kit.mails(address)).toEqual([]);
  expect((await stranger.enter(address, PLAY.code).raw()).statusCode).toBe(422);

  // His session is one like any other: for a family he is not in there is nothing.
  const { ayse } = await kit.family({ members: { ayse: 'owner', can: 'adult' } });
  const [session] = await kit.ctx.db
    .select({ id: tables.sessions.id, userId: tables.sessions.userId })
    .from(tables.sessions)
    .innerJoin(tables.users, eq(tables.users.id, tables.sessions.userId))
    .where(and(eq(tables.users.email, address), isNull(tables.sessions.revokedAt)));
  if (!session) throw new Error('Tom is not signed in');
  const his = screens(await issueAccessToken(kit.ctx, session));
  expect((await his.get(`/families/${one.fid}`)).me).toBe(one.tom.id);
  for (const fid of [ayse.familyId, two.fid]) await his.get(`/families/${fid}`).fails('not_found');

  // And whatever id he is given to answer in, he writes nowhere else.
  const messageId = crypto.randomUUID();
  await kit.ctx.jobs.schedule({
    key: 'a job with the wrong conversation',
    kind: 'review.word',
    runAt: clock.now(),
    payload: { address: PLAY.email, conversationId: ayse.familyId, messageId, text: 'hello' },
  });
  await kit.ctx.jobs.schedule({
    key: 'a job for somebody who is no tester',
    kind: 'review.word',
    runAt: clock.now(),
    payload: { address: ayse.email, conversationId: ayse.familyId, messageId, text: 'siren' },
  });
  await clock.advance('1m');
  expect((await ayse.get(`/conversations/${ayse.familyId}/messages`)).items).toEqual([]);
  expect(ayse.phone.received.filter(({ type }) => type === 'siren.start')).toEqual([]);
});
