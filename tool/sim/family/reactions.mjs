// What people do when their phone rings. They take as long as people take: an alarm is heard at once, a message when there
// is a hand free, and at night only what rings through everything.

import { dayOf, iso, ms, timeOf } from '../lib/time.mjs';
import { BUSY, habit, MEDICINES, reply, WORRY } from './content.mjs';
import { chance, ZONE } from './days.mjs';
import { spokenTo } from './words.mjs';

/** Seconds until somebody reacts, at least and at most. */
const WAITS = {
  alarm: { free: [6, 25], busy: [10, 40], asleep: [30, 80] },
  question: { free: [15, 75], busy: [60, 240] },
  message: { free: [8, 60], busy: [60, 420] },
};
const NO_HAND_FREE = [
  'class', 'work', 'cooking', 'volleyball', 'basketball', 'match', 'doctor', 'dentist', 'blood test', 'party',
];
const PARENTS = ['ayse', 'mehmet'];

const any = () => true;
const asleep = ({ doing }) => doing === 'sleep';

/** How long this one needs, or null for somebody who sleeps through it. */
function wait(life, actor, kind, seed) {
  const { doing } = actor.piece(life.now());
  const range = WAITS[kind][doing === 'sleep' ? 'asleep' : NO_HAND_FREE.includes(doing) ? 'busy' : 'free'];
  return range ? Math.round((range[0] + (range[1] - range[0]) * chance(seed, actor.key)) * 1000) : null;
}

/** Everything that has reached somebody's phone since the last time. */
export function hear(life, actor) {
  if (!actor.person) return;
  for (let envelope; (envelope = actor.phone.envelopes.take(any));) react(life, actor, envelope);
  for (let ring; (ring = actor.phone.rang.take(any));) if (ring.type === 'dose') remembers(life, actor, ring);
}

export function react(life, actor, envelope) {
  const { type, notify, priority } = envelope;
  if (notify?.channel === 'family') life.news = true;
  const conversation = notify?.channel === 'chat' && /\/chat\/([\w-]+)$/.exec(notify.link)?.[1];
  if (conversation) reads(life, actor, conversation);
  else if (REACTIONS[type]) REACTIONS[type](life, actor, envelope);
  else if (priority === 'critical') worries(life, actor, envelope);
}

const REACTIONS = {
  /** Usually "İyiyim" by one press, now and then with a word about what one is doing. */
  'checkin.ask'(life, actor, question) {
    const { checkinId, level } = question.data;
    const script = actor.script?.id === checkinId ? actor.script : null;
    if (script && level > 1) return; // the answer is on its way
    const time = script ? ms(`${script.after} min`) : wait(life, actor, level > 1 ? 'alarm' : 'question', question.id);
    if (time === null) return; //       it will ring louder
    life.soon(time, async () => {
      if (script) actor.script = null;
      const open = actor.question;
      if (!actor.able || open?.data.checkinId !== checkinId) return;
      const note = script ? script.note : chance(checkinId) < 0.4 ? BUSY[actor.piece(life.now()).doing] ?? null : null;
      await onTime(actor.fine(open, note));
      life.tell(`${actor.name}: İyiyim${note ? `. ${note}` : ''}`);
    });
  },

  'siren.start'(life, actor, siren) {
    life.soon(wait(life, actor, 'alarm', siren.id), async () => {
      if (!actor.able || actor.phone.siren !== siren) return;
      await onTime(actor.phone.answerSiren());
      life.tell(`${actor.name}: Buradayım`);
    });
  },

  'sos.start'(life, actor, sos) {
    const answer = PARENTS.includes(actor.key) ? 'Geliyorum' : 'Gördüm';
    life.soon(wait(life, actor, 'alarm', sos.id), async () => {
      if (!actor.able || !actor.phone.buttons(sos).some(({ label }) => label === answer)) return;
      await onTime(actor.phone.press(sos, answer));
      life.tell(`${actor.name}: ${answer}`);
    });
  },

  /** The own safety timer has run out. */
  'timer.due'(life, actor, timer) {
    life.soon(wait(life, actor, 'alarm', timer.id), async () => {
      if (!actor.able || !actor.timer) return;
      actor.timer = null;
      await onTime(actor.phone.press(timer, 'İyiyim'));
      life.tell(`${actor.name}: İyiyim`);
    });
  },

  'timer.alert': worries,
};

/** Something is wrong with somebody. Parents call, and since nobody can take a call here, they write as well. */
function worries(life, actor, { id, memberId, data }) {
  const whom = data.memberId ?? memberId;
  if (!PARENTS.includes(actor.key) || !whom || whom === actor.id) return;
  life.soon(wait(life, actor, 'alarm', id), async () => {
    if (!actor.able) return;
    await actor.say(WORRY[actor.key], { to: whom });
    life.tell(`${actor.name} writes: ${WORRY[actor.key]}`);
  });
}

/** Too late is not a mistake: somebody else was quicker, or it was over. */
async function onTime(answer) {
  await answer.catch((error) => {
    if (error.code !== 'gone') throw error;
  });
}

// ------------------------------------------------------------------------------------------------ medicines

/** A dose is due, and this one does as always. */
function remembers(life, actor, ring) {
  const { reminder } = ring;
  if (actor.reminded.has(reminder.id)) return;
  actor.reminded.add(reminder.id);
  const due = Date.parse(reminder.at);
  const [day, time] = [dayOf(due, ZONE), timeOf(due, ZONE)];
  const text = `${reminder.title} ${reminder.body}`;
  const { name } = MEDICINES.find((one) => one.of === actor.key && text.includes(one.name)) ?? {};
  const wont = habit(actor.key, name, day, time);
  if (!wont) return;
  life.later(due + ms(`${wont.after} min`), async () => {
    if (!actor.able) return;
    const taken = actor.phone.buttons(ring).find(({ kind, label }) => kind === 'server' && label === 'Aldım');
    if (taken && wont.state === 'taken' && !actor.phone.paused) {
      await onTime(actor.phone.press(ring, taken.label));
    } else {
      const doses = await actor.doses(day, day);
      const dose = doses.find(({ dueAt, state }) => Date.parse(dueAt) === due && ['due', 'missed'].includes(state));
      if (dose) await actor.dose(dose.id, wont.state, life.now());
    }
    life.tell(`${actor.name} has ${wont.state} ${name ?? 'a medicine'}`);
  });
}

// ------------------------------------------------------------------------------------------------ messages

/** Looks into a conversation when there is time, all new messages at once. */
function reads(life, actor, conversation) {
  if (actor.reading.has(conversation)) return;
  actor.reading.add(conversation);
  const now = life.now();
  const seed = `${conversation} ${now}`;
  const wakes = actor.next(now, (piece) => !asleep(piece)) ?? now;
  const time = wait(life, actor, 'message', seed) ?? wakes - now + chance(seed, actor.key) * ms('20 min');
  life.soon(time, async () => {
    actor.reading.delete(conversation);
    if (!actor.able) return;
    const messages = await actor.person.list(`/conversations/${conversation}/messages`);
    messages.sort((a, b) => a.at.localeCompare(b.at));
    const news = messages.filter(({ at }) => at > (actor.read.get(conversation) ?? iso(life.began)));
    if (!messages.length) return;
    actor.read.set(conversation, messages.at(-1).at);
    await actor.person.post(`/conversations/${conversation}/read`, { messageId: messages.at(-1).id });
    const said = news.findLast((message) => message.body && fromReal(life, actor, message));
    if (said) await answers(life, actor, conversation, said);
  });
}

/** Only real people and typed messages get an answer. Otherwise the family would chat with itself for ever. */
const fromReal = ({ family, spoken }, actor, { id, fromId }) => (
  fromId !== actor.id && (spoken.has(id) || !family.actors.some((one) => one.id === fromId && one.person))
);

async function answers(life, actor, conversation, message) {
  const together = conversation === await actor.talk();
  if (together && !feelsMeant(life, actor, message)) return;
  const now = life.now();
  const home = actor.homeAt(now);
  const words = reply(message.body, {
    ...actor.whereabouts(now), who: actor.key, homeAt: home && timeOf(home, ZONE), seed: `${message.id} ${actor.key}`,
  });
  if (!words) return;
  const typing = 1500 + words.length * 120;
  if (life.aloud) showsTyping(actor, conversation, typing);
  life.soon(typing, async () => {
    if (!actor.able) return;
    await actor.say(words, { to: together ? null : message.fromId });
    life.tell(`${actor.name}: ${words}`);
  });
}

/** In front of everybody answers whoever is named, otherwise the first who has time, to a question sometimes a second. */
function feelsMeant({ family }, actor, { id, body, fromId }) {
  const named = spokenTo(body);
  if (named.length) return named.includes(actor.key);
  const [first, second] = family.actors.filter((one) => one.able && one.id !== fromId)
    .sort((a, b) => chance(id, a.key) - chance(id, b.key));
  return actor === first || (actor === second && body.includes('?') && chance(id) < 0.4);
}

/** "Yazıyor …" for the others. It is only seen, so it may fail. */
async function showsTyping(actor, conversation, time) {
  const { screen } = actor.person;
  try {
    if (!screen.isOpen) await screen.open();
    screen.typing(conversation);
    setTimeout(() => screen.close(), time);
  } catch {
    screen.close();
  }
}
