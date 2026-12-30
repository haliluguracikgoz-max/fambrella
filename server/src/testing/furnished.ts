import { randomUUID } from 'node:crypto';
import { openWith } from '../modules/chat/testing.ts';
import type { Json } from './client.ts';
import type { Kit, TestMember } from './kit.ts';

/**
 * A family with one of everything, most of it about Zeynep. Every text in it holds a word of its own, so that a test can
 * look for it in whatever somebody else gets to see: `bizim-trip` is the destination of her trip. Kemal does not see where
 * she is, and Can only roughly.
 */
export const PEOPLE = ['ayse', 'zeynep', 'mehmet', 'kemal', 'nermin', 'can', 'selin'] as const;
export type Person = (typeof PEOPLE)[number];
export type People = Record<Person, TestMember>;

/** What there is one of. In `Things` stands its id. */
export const KINDS = [
  'family',
  'person',
  'friend',
  'place',
  'trip',
  'timer',
  'question',
  'siren',
  'sos',
  'med',
  'dose',
  'contact',
  'event',
  'list',
  'item',
  'talk',
  'message',
  'recording',
  'upload',
  'invite',
  'code',
  'device',
  'envelope',
  'button',
  'report',
  'ok',
  'restock',
] as const;
export type Things = Record<(typeof KINDS)[number], string>;

export interface Furnished {
  people: People;
  things: Things;
  /** The word that stands in everything of this kind, and in nothing else. */
  word: (kind: string) => string;
}

export const ZEYNEP = { lat: 40.98765, lng: 29.12345 };
export const SCHOOL = { lat: 40.9789, lng: 29.035 };
const LIBRARY = { lat: 41.01234, lng: 29.05678 };

/** What a phone sends as a file. */
export function fileOf(type: string, bytes: Buffer): { headers: Record<string, string>; payload: Buffer } {
  const edge = 'edge-of-the-parts';
  const head = `--${edge}\r\ncontent-disposition: form-data; name="file"; filename="a"\r\ncontent-type: ${type}\r\n\r\n`;
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${edge}` },
    payload: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${edge}--\r\n`)]),
  };
}

/** A recording with these words in it. */
export const recordingOf = (words: string) =>
  fileOf('audio/mp4', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftypM4A \0\0\0\0${words}`)]));

export async function furnish(kit: Kit, mark: string): Promise<Furnished> {
  const word = (kind: string) => `${mark}-${kind}`;
  const people = await kit.family({
    name: word('family'),
    members: {
      ayse: 'owner',
      zeynep: 'adult',
      mehmet: 'adult',
      kemal: 'adult',
      nermin: 'elder',
      can: 'child',
      selin: 'caregiver',
    },
  });
  const { ayse, zeynep, mehmet, kemal, nermin, can } = people;
  const later = (minutes: number) => new Date(kit.clock.now().getTime() + minutes * 60_000).toISOString();
  const today = kit.clock.now().toISOString().slice(0, 10);
  const add = async (who: TestMember, path: string, body: Json): Promise<string> =>
    (await who.post(path, { id: randomUUID(), ...body })).id;

  for (const one of Object.values(people)) await one.user.patch('/me', { displayName: one.name });
  for (const one of [zeynep, nermin]) {
    await one.user.put('/me/consents/health', { version: '1', given: true });
  }
  await zeynep.put(`/members/${zeynep.id}/close-contacts`, { memberIds: [mehmet.id] });
  await zeynep.put(`/shares/${kemal.id}`, { mode: 'off' });
  await zeynep.put(`/shares/${can.id}`, { mode: 'approximate' });
  await zeynep.phone.at(ZEYNEP);

  const place = await add(ayse, '/places', { name: word('place'), kind: 'school', ...SCHOOL });
  const contact = randomUUID();
  await zeynep.put(`/members/${zeynep.id}/emergency-contacts`, {
    items: [{ id: contact, name: word('contact'), phone: '+905550000088', relation: null }],
  });
  const med = await add(zeynep, '/meds', {
    memberId: zeynep.id,
    name: word('med'),
    dose: '1',
    times: ['13:00'],
    days: { kind: 'daily' },
    stock: { left: 20, perDose: 1 },
  });
  const { items: doses } = await zeynep.get('/doses', { from: today, to: today });
  await zeynep.put(`/members/${zeynep.id}/health-card`, {
    bloodType: 'A+',
    allergies: [word('card')],
    conditions: [],
    notes: word('card'),
    birthDate: null,
    includeMeds: false,
    showOnLockScreen: false,
  });

  const trip = await add(zeynep, '/trips', {
    dest: { name: word('trip'), ...LIBRARY },
    followerIds: [mehmet.id],
  });
  const timer = await add(zeynep, '/timers', { minutes: 120, note: word('timer'), alertIds: [mehmet.id] });
  const { items: questions } = await ayse.post('/checkins', {
    id: randomUUID(),
    memberIds: [zeynep.id],
    note: word('question'),
  });
  const siren = await add(ayse, '/sirens', { memberIds: [zeynep.id], message: word('siren') });

  const talk = await openWith(ayse, zeynep);
  const record = async (words: string): Promise<string> => {
    const { headers, payload } = recordingOf(words);
    const { bearer } = zeynep.user;
    const url = `/v1/families/${zeynep.familyId}/media`;
    const answer = await kit.app.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...headers, ...(await bearer()) },
    });
    return answer.json<{ mediaId: string }>().mediaId;
  };
  const recording = await record(word('recording'));
  const upload = await record(word('upload'));
  await add(zeynep, `/conversations/${talk}/messages`, {
    kind: 'voice',
    voice: { mediaId: recording, ms: 1000, wave: [1, 2] },
  });
  const message = await add(zeynep, `/conversations/${talk}/messages`, { kind: 'text', body: word('talk') });
  await add(zeynep, `/conversations/${zeynep.familyId}/messages`, { kind: 'text', body: word('chat') });

  const tomorrow = later(24 * 60);
  const event = await add(zeynep, '/events', {
    title: word('event'),
    startsAt: tomorrow,
    memberIds: [zeynep.id],
  });
  const list = await add(zeynep, '/lists', { kind: 'tasks', title: word('list') });
  const item = await add(zeynep, `/lists/${list}/items`, { text: word('item') });
  await zeynep.put('/mood', { day: today, level: 4, note: word('mood') });
  const [ok, restock] = [randomUUID(), randomUUID()];
  await zeynep.post(`/meds/${med}/restock`, { id: restock, add: 5 });
  await zeynep.put('/quick-replies', { items: [word('quick')] });
  const report = randomUUID();
  await zeynep.post('/reports', {
    id: report,
    kind: 'member',
    targetId: can.id,
    reason: 'other',
    note: word('report'),
  });
  const invite = await ayse.post('/invites', { role: 'adult', name: word('invite') });

  const [envelope] = kit.pushes(zeynep, 'checkin.ask');
  const button = envelope?.notify?.actions.find((action) => action.kind === 'server');
  if (!envelope || button?.kind !== 'server') throw new Error('No question arrived');

  // Nermin is in danger, and only Ayşe is meant to know. Zeynep is not, so that she stays as she is for everybody.
  await nermin.put(`/members/${nermin.id}/silent-sos`, { to: [ayse.id], contacts: 'all' });
  const sos = randomUUID();
  const help = { id: sos, kind: 'silent', at: later(0), point: null, note: word('sos'), smsSentTo: [] };
  await nermin.phone.post('/sos', help);

  return {
    people,
    word,
    things: {
      family: zeynep.familyId,
      person: zeynep.id,
      friend: mehmet.id,
      place,
      trip,
      timer,
      question: questions[0].id,
      siren,
      sos,
      med,
      dose: doses[0].id,
      contact,
      event,
      list,
      item,
      talk,
      message,
      recording,
      upload,
      invite: invite.id,
      code: invite.code,
      device: zeynep.phone.deviceId,
      envelope: envelope.id,
      button: button.token,
      report,
      ok,
      restock,
    },
  };
}
