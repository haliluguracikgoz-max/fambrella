// Two families live through the same, and one person in each looks around. What do they see differently?
//
// Ids, addresses and tokens differ of course, so they become names in the order in which they turn up. Times may be apart as
// far as the two families were in this test, because one acts after the other.

import { talkOf } from './stage.mjs';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;

/** Not for eyes: numbers of the machinery that count what happened, not what is shown. */
const MACHINERY = /^(version|configVersion|serverTime|expiresAt|token|\w+Token|cursor|nextCursor|url|photoUrl|priority|source)$/;

/** What the machinery sends without showing it. */
const UNSEEN = ['config.changed', 'live.start', 'live.end', 'ready', 'closed'];

/** The same spot told once more is nothing new, and a phone may do that once or twice. */
const isRepeated = ({ type, data }, i, all) => {
  const { data: before } = all[i - 1] ?? {};
  return type === 'location.updated' && before?.point && data.memberId === before.memberId
    && data.point?.lat === before.point.lat && data.point.lng === before.point.lng;
};

/** "Delivered" and "read" a moment later are one step or two, but the marks stand the same afterwards. */
const isPassed = ({ type, at, data }, i, all) => type === 'chat.status' && all.slice(i + 1).some((next) => next.type === type
  && next.data.conversationId === data.conversationId && next.data.memberId === data.memberId && Date.parse(next.at) - Date.parse(at) < 5000);

/**
 * What comes in the same second comes now in this order and now in that. So each kind of message is compared by itself, and
 * about each person and in each talk by itself. `nameOf` knows the people and the talks.
 */
const inOrder = (messages, nameOf) => {
  const place = ({ type, data }) => [type, nameOf(data?.conversationId), nameOf(data?.memberId)].join(' ');
  return messages.filter((message, i, all) => !UNSEEN.includes(message.type) && !isPassed(message, i, all))
    .toSorted((a, b) => place(a).localeCompare(place(b))).filter((message, i, all) => !isRepeated(message, i, all));
};

/**
 * The widget holds what was true when the phone last fetched it. Whether the word of somebody else came just before
 * that or just after is chance, and says nothing about the person this is about.
 */
const offAnother = ({ lastSeenAt, ...member }, mid) => (member.memberId === mid ? { ...member, lastSeenAt } : member);

/** Everything `viewer` can find out about `other`, each time it is called. */
export function eyesOf(viewer, other) {
  const names = new Map([[viewer.fid, 'family'], [talkOf(viewer, other), 'their talk']]);
  const known = (id) => names.get(id) ?? names.set(id, `#${names.size}`).get(id);
  const { run, app, phone, screen } = viewer;
  const began = { mail: null, envelopes: phone.envelopes.all().length, events: screen.events.all().length };
  const tidy = (key, value) => {
    if (MACHINERY.test(key)) return undefined;
    // Everybody of one round is told at the same moment, and then they stand in the order of their ids, which is chance.
    if (key === 'told') return value.toSorted((a, b) => known(a.memberId).localeCompare(known(b.memberId)));
    return typeof value === 'string' ? value.replace(UUID, known).replace(/[\w.]+@example\.com/g, 'address') : value;
  };

  return async () => {
    const mid = other.id;
    const day = run.world.today();
    const pages = [
      '', '/locations', '/shares', `/members/${mid}/history?day=${day}`, `/members/${mid}/protection`, `/members/${mid}/safety`,
      `/members/${mid}/emergency-contacts`, `/members/${mid}/health-card`, '/places', '/places/alerts', `/place-events?memberId=${mid}`,
      '/trips?status=active', '/trips?status=recent', '/checkins?state=open', '/checkins?state=recent', '/timers?status=active',
      '/sirens', `/meds?memberId=${mid}`, `/doses?memberId=${mid}&from=${day}&to=${day}`,
      '/conversations', `/conversations/${viewer.fid}/messages`, `/conversations/${talkOf(viewer, other)}/messages`,
      `/events?from=${day}&to=${day}`, '/lists', `/moods?from=${day}&to=${day}`, '/today', '/feed',
    ];
    const seen = {};
    for (const page of pages) {
      const { status, body } = await app.ask('GET', `/families/${viewer.fid}${page}`);
      seen[page.replace(UUID, known) || '/'] = { status, body };
    }
    seen.emergencies = (await app.get('/me/sos')).items;
    seen.notifications = await app.get('/notifications');
    seen.widget = phone.config.summary && { ...phone.config.summary, members: phone.config.summary.members.map((member) => offAnother(member, mid)) };
    seen.reminders = phone.config.reminders;
    seen.sos = phone.config.sos;
    seen.geofences = phone.config.geofences;
    for (const { id } of seen['/'].body.members ?? []) known(id);
    const nameOf = (id) => names.get(id) ?? '';
    seen.received = inOrder(phone.envelopes.all().slice(began.envelopes), nameOf);
    seen.live = inOrder(screen.events.all().slice(began.events), nameOf);
    seen.mail = (await run.dev.mail(viewer.email)).filter(({ kind }) => kind !== 'otp').map(({ kind, subject, text }) => ({ kind, subject, text }));
    return JSON.parse(JSON.stringify(seen, tidy));
  };
}

/**
 * Seconds. The phone of somebody who is told answers at once, but the clock of these tests jumps by minutes, so that
 * the answer comes before one jump or after it.
 */
const ANSWER = 300;

/** `apart`: how many seconds the two may be apart. Before `start` they may be apart as much as they like. */
export function differences(one, two, { apart = 90, start = 0 } = {}, path = '') {
  if (path.endsWith('reachedAt')) apart = Math.max(apart, ANSWER);
  if (typeof one === 'string' && typeof two === 'string') return sameText(one, two, apart, start) ? [] : [`${path}: ${show(one)} ≠ ${show(two)}`];
  if (typeof one === 'number' && typeof two === 'number') return Math.abs(one - two) <= tolerance(path, one, apart) ? [] : [`${path}: ${one} ≠ ${two}`];
  if (!one || !two || typeof one !== 'object' || typeof two !== 'object') return one === two ? [] : [`${path}: ${show(one)} ≠ ${show(two)}`];
  if (Array.isArray(one) && one.length !== two.length) return [`${path}: ${list(one)} ≠ ${list(two)}`];
  return [...new Set([...Object.keys(one), ...Object.keys(two)])].flatMap((key) => differences(one[key], two[key], { apart, start }, path ? `${path} › ${key}` : key));
}

/** A track and a history count in seconds since 1970, everything else with a unit in seconds or minutes is short. */
function tolerance(path, value, apart) {
  if (value > 1e12) return apart * 1000;
  if (value > 1e9) return apart;
  if (/Sec$/.test(path)) return apart;
  return /Min$/.test(path) ? Math.ceil(apart / 60) : 0;
}

/** Two texts are the same when they differ only in a time of day or a number of minutes, and only a little. */
function sameText(one, two, apart, start) {
  if (one === two) return true;
  if (TIME.test(one) && TIME.test(two)) {
    const times = [one, two].map((text) => Date.parse(text));
    return Math.max(...times) < start || Math.abs(times[0] - times[1]) <= apart * 1000;
  }
  const minutes = Math.ceil(apart / 60);
  const parts = (text) => text.split(/(\d{1,2}[:.]\d\d|\d+(?= ?(?:dk|dakika|min)))/);
  const [these, those] = [parts(one), parts(two)];
  return these.length === those.length && these.every((part, i) => part === those[i] || (i % 2 === 1 && Math.abs(count(part) - count(those[i])) <= minutes));
}

/** `09:05` and `65` are the same number of minutes. */
const count = (part) => part.split(/[:.]/).reduce((sum, number) => sum * 60 + Number(number), 0);

const show = (value) => (JSON.stringify(value) ?? 'nothing').slice(0, 160);
const list = (items) => `[${items.map((item) => item?.type ?? item?.kind ?? show(item).slice(0, 40)).join(', ')}]`;
