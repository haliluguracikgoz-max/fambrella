// What the acceptance tests have in common: places in Istanbul and a few words for waiting and comparing.

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PLACES } from '../family/content.mjs';
import { SPOTS } from '../family/tracks.mjs';
import { file } from '../lib/app.mjs';
import { distance } from '../lib/geo.mjs';
import { ms, sleep } from '../lib/time.mjs';

export { PLACES };

/** The smallest picture there is. */
export const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** The first bytes of a recording in the format Android makes, and enough after them to be one. */
export const recording = () => file(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A isomM4A '), Buffer.alloc(4000, 7)]), { filename: 'ses.m4a', type: 'audio/mp4' });

/** Street corners and public places by name: `AT.school`. */
export const AT = Object.fromEntries(Object.entries(SPOTS).map(([name, [lat, lng]]) => [name, { lat, lng }]));

/** Looks again until it is so. For what the server does a moment later. */
export async function soon(look, { within = '5 s' } = {}) {
  const end = Date.now() + ms(within);
  for (;;) {
    try {
      return await look();
    } catch (error) {
      if (Date.now() > end) throw error;
      await sleep(100);
    }
  }
}

export function near(point, spot, metres = 30) {
  assert.ok(point, 'There is no position');
  const away = Math.round(distance(point, spot));
  assert.ok(away <= metres, `The position is ${away} m away from where it should be`);
}

/** None of these positions stands in the answer, not even roughly (100 m). */
export function hides(answer, ...spots) {
  const text = JSON.stringify(answer);
  const numbers = (text.match(/\d+\.\d{2,}/g) ?? []).map(Number);
  const pairs = numbers.slice(1).map((lng, i) => ({ lat: numbers[i], lng }));
  for (const spot of spots) {
    assert.ok(!pairs.some((pair) => distance(pair, spot) < 100), `${spot.lat}, ${spot.lng} stands in ${text.slice(0, 300)}`);
  }
}

/** What a notification says, as one text. */
export const wordsOf = ({ notify }) => `${notify.title}\n${notify.body}`;

/** A time of day as a text may write it: `clock('09:00')` fits "09:00" and "09.00". */
export const clock = (time) => new RegExp(`(?<!\\d)${time.replace(':', '[.:]')}(?!\\d)`);

/** The id of the private conversation of two members, which both can work out (features.md "Chat"). */
export function talkOf(one, other) {
  const space = Buffer.from('5b0f6c0e7d3a4c1e9a52c8f1d6e4b793', 'hex');
  const id = createHash('sha1').update(space).update(ids(one, other).sort().join(':')).digest().subarray(0, 16);
  id[6] = (id[6] & 0x0f) | 0x50; // a UUID of version 5
  id[8] = (id[8] & 0x3f) | 0x80;
  return id.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Writes a message. Without `to` it goes to the family. */
export const write = (person, body, { to, id = randomUUID(), kind = 'text' } = {}) =>
  person.post(`/conversations/${to ? talkOf(person, to) : person.fid}/messages`, { id, kind, body });

/** A medicine of somebody who has agreed that we store such things. */
export const prescribe = (writer, person, more = {}) => writer.make('/meds', {
  memberId: person.id, name: 'Tansiyon ilacı', dose: '1 tablet', times: ['09:00'], days: { kind: 'daily' }, ...more,
});

/** Zeynep's aunt, who has no app. */
export const SELIN = { name: 'Selin', phone: '+905550000008', relation: 'Teyze' };

/** Emergency contacts from outside the family. Every person who has them has an entry of their own. */
export const knows = (person, ...contacts) =>
  person.put(`/members/${person.id}/emergency-contacts`, { items: contacts.map((contact) => ({ id: randomUUID(), ...contact })) });

/** What this person finds under this SOS, also when it is over, or undefined. An SOS belongs to people and not to a family. */
export async function sosOf({ app }, id) {
  const { status, body } = await app.ask('GET', `/me/sos/${id}`);
  assert.ok([200, 404].includes(status), `/me/sos/:id answers ${status}`);
  return status === 200 ? body : undefined;
}
/** Every SOS that is running now and that this person knows of. */
export const running = async ({ app }) => (await app.get('/me/sos')).items;

/** Whatever this person can read about their family, except that somebody has left. */
export async function everythingOf(person, world) {
  const days = `from=${world.today(-30)}&to=${world.today(30)}`;
  const talks = await person.list('/conversations');
  const paths = ['', '/locations', '/places', '/lists', `/events?${days}`, '/today', '/checkins?state=recent', '/sirens', '/trips', '/timers', `/moods?${days}`, ...talks.map(({ id }) => `/conversations/${id}/messages`)];
  const answers = [talks, await person.list('/feed'), (await person.app.get('/notifications')).items].map((entries) => entries.filter(({ type }) => type !== 'member.left'));
  for (const path of paths) answers.push(await person.get(path));
  return [...answers, await person.app.get('/me/sos')];
}

/** Days go by in which nobody uses their phone. Otherwise each of them is heard and lost again every 45 minutes. */
export const rest = (...people) => Promise.all(people.map(({ phone }) => phone.switchOff({ lastWords: false })));

/** Their time is over, and their phone knows it. */
export async function runsOut({ dev }, ...people) {
  for (const { email } of people) await dev.licence(email, 'ended');
  for (const { phone } of people) await phone.configured(({ off }) => off === true, { what: 'that it is off' });
}

export const ids = (...people) => people.map(({ id }) => id);

/** The same things in any order. */
export const same = (actual, expected, message) => assert.deepEqual([...actual].sort(), [...expected].sort(), message);
