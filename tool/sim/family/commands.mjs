// What can be typed while the family lives: one line, one thing.

import { NoAnswer } from '../lib/net.mjs';
import { addDays, dayOf, momentOf, ms, sleep, timeOf } from '../lib/time.mjs';
import { CLOSE, nameOf } from './content.mjs';
import { NAMES, ZONE } from './days.mjs';
import { within } from './life.mjs';
import { fold, PLACE_WORDS, spotOf, whoIs } from './words.mjs';

const clock = (at) => timeOf(at, ZONE);
const quoted = (text) => (text ? `: ${text}` : '');

/** `2 h`, `90min`, `1.5 saat`, `1 gün` in milliseconds. */
function duration(text) {
  const [, count, unit = ''] = /^(\d+(?:[.,]\d+)?)\s*([a-z]*)$/.exec(fold(text)) ?? [];
  const name = { h: 'h', hour: 'h', hours: 'h', sa: 'h', saat: 'h', d: 'd', day: 'd', days: 'd', gun: 'd' }[unit]
    ?? (/^(m|min|mins|minutes?|dk|dakika)$/.test(unit) ? 'min' : undefined);
  return count && name ? ms(`${count.replace(',', '.')} ${name}`) : undefined;
}

const whole = (text, least, most) => {
  const number = Number(text?.replace('%', ''));
  return Number.isInteger(number) && number >= least && number <= most ? number : undefined;
};

const MODES = {
  off: ['off', 'kapali', 'kapat'],
  precise: ['precise', 'exact', 'kesin', 'tam'],
  approximate: ['approximate', 'approx', 'yaklasik'],
};

const LICENCES = { active: ['active', 'etkin'], trial: ['trial', 'deneme'], ended: ['ended', 'bitti'] };
const oneOf = (words, meant) => Object.keys(meant).find((one) => meant[one].includes(fold(words[0] ?? '')));

/** What a word of a line may be: how to read it from the words that are left, and what to say when it is not there. */
const PARTS = {
  actor: { read: (words) => whoIs(words.shift() ?? ''), ask: `Who? One of ${NAMES.join(', ')}.` },
  member: { read: (words) => whoIs(words[0] ?? '') ?? (words[0] && fold(words[0])), one: true, ask: 'Who?' },
  place: {
    read: (words, { actor }) => spotOf(words.shift() ?? '', actor),
    ask: `Where to? One of ${PLACE_WORDS.join(', ')}.`,
  },
  percent: { read: (words) => whole(words.shift(), 0, 100), ask: 'How much? A number from 0 to 100.' },
  level: { read: (words) => whole(words.shift(), 1, 5), ask: 'How? A number from 1 (very bad) to 5 (very good).' },
  minutes: { read: (words) => whole(words.shift(), 1, 1440), ask: 'How many minutes?' },
  mode: { read: (words) => oneOf(words, MODES), one: true, ask: 'How? off, precise or approximate.' },
  licence: { read: (words) => oneOf(words, LICENCES), one: true, ask: 'Which? active, trial or ended.' },
  whose: {
    read: (words) => (words[0]?.includes('@') ? words[0] : whoIs(words[0] ?? '')),
    one: true, ask: `Whose? One of ${NAMES.join(', ')}, or an address.`,
  },
  time: {
    read(words) {
      const text = words.splice(0).join(' ');
      return /^([01]?\d|2[0-3])[:.][0-5]\d$/.test(text) ? text.replace('.', ':').padStart(5, '0') : duration(text);
    },
    ask: 'How long? For example 2 h, 30 min or 14:30.',
  },
  text: { read: (words) => words.splice(0).join(' ') || undefined, ask: 'What? The words are missing.' },
};

/**
 * What a line means: `{ command, by, args }`, or `{ problem }` as a sentence for whoever typed it. In front may stand who
 * does it: `mehmet: ask can`.
 */
export function understand(line) {
  const words = line.trim().split(/\s+/);
  const colon = words[0].endsWith(':');
  const by = colon || COMMANDS[fold(words[1] ?? '')] ? whoIs(words[0].replace(/:$/, '')) : undefined;
  if (colon && !by) return { problem: PARTS.actor.ask };
  if (by) words.shift();
  const command = fold(words.shift() ?? '');
  if (!Object.hasOwn(COMMANDS, command)) return { problem: `I do not know "${command}". help shows what there is.` };
  if (command === 'help' && !words.length) return { command: 'manual', by, args: {} };
  const args = {};
  for (const part of COMMANDS[command].takes?.split(' ') ?? []) {
    const [name, optional] = part.split('?');
    if (!words.length && optional !== undefined) break;
    const value = PARTS[name].read(words, args);
    if (value === undefined) return { problem: PARTS[name].ask };
    if (PARTS[name].one) words.shift();
    args[name] = value;
  }
  if (!words.length) return { command, by, args };
  return { problem: `I do not understand "${words.join(' ')}" there. Like this: ${COMMANDS[command].like}` };
}

/** Why somebody cannot do this now, or undefined. */
function obstacle(actor, needs) {
  const { name, key, phone, person } = actor;
  if (!needs) return undefined;
  if (!person) return `A real phone plays ${name}. "back ${key}" takes over again.`;
  if (needs === 'virtual') return undefined;
  if (phone.signedOut) return `${name} was signed out from elsewhere. "on ${key}" signs in again.`;
  if (needs === 'phone') return undefined;
  if (needs !== 'network' && actor.quietSince !== null) return `${name} keeps quiet. "on ${key}" ends that.`;
  if (needs === 'awake') return undefined;
  if (!phone.on) return `${name}'s phone is switched off. "on ${key}" switches it on.`;
  if (needs !== 'hands' && !person.network.online) return `${name} has no network. "on ${key}" brings it back.`;
  return undefined;
}

/** Does what a line says and answers in a sentence. */
export async function obey(context, line) {
  const { command, by, args, problem: unclear } = understand(line);
  if (unclear) return unclear;
  const { needs, run, from } = COMMANDS[command] ?? { run: manual };
  const { life } = context;
  const { people } = life.family;
  try {
    const wanted = { ...args };
    if (args.actor) wanted.actor = people[args.actor];
    if (args.member) {
      wanted.member = await memberOf(context, args.member);
      if (!wanted.member) return `Nobody here is called ${args.member}.`;
    }
    if (from) {
      const to = wanted.member ?? wanted.actor;
      wanted.by = by ? people[by] : NAMES.map((key) => people[key]).find((one) => one.able && one.id !== to.id);
      if (!wanted.by) return 'Nobody is left who could do that.';
    }
    const problem = [wanted.actor && obstacle(wanted.actor, needs), wanted.by && obstacle(wanted.by, 'all')].find(Boolean);
    if (problem) return problem;
    const said = run(context, wanted);
    if (command === 'skip') return await said;
    return await within('20 s', said, 'The server has not answered yet. The phone goes on trying.');
  } catch (error) {
    if (error instanceof NoAnswer) return 'The server does not answer.';
    return `That did not work: ${error.message.replace(/\/families\/[\w-]+/, '')}`;
  }
}

/** Somebody by name, also a real person: `{ id, name }`. Everybody has no id. */
async function memberOf({ life }, word) {
  if (word === 'all' || word === 'herkes') return { id: null, name: 'everybody' };
  const actor = life.family.people[word];
  if (actor) return actor;
  const members = await life.family.members();
  const found = members.find(({ displayName }) => [fold(displayName), fold(displayName).split(' ')[0]].includes(word));
  return found && { id: found.id, name: found.displayName };
}

/** The ids of all members but this one, also of real people. */
const others = async ({ life }, { id }) => (await life.family.members())
  .filter((one) => one.id !== id && one.status === 'active').map((one) => one.id);

const idsOf = (context, member, by) => (member.id ? [member.id] : others(context, by));

const NOT_RUNG = { not_allowed: 'does not allow that', limited: 'was rung too often', unreachable: 'cannot be reached' };

/**
 * `takes` are the words after the name, `?` for those that may be missing. `needs` is what the first of them must have:
 * a `virtual` phone, one that is signed in (`phone`), somebody who is not quiet (`awake`) and whose phone is on
 * (`hands`), a phone with a `network` whether quiet or not, or `all` of it. `from` is for what somebody does to others.
 */
const COMMANDS = {
  who: { like: 'who', does: 'where everybody is, what they are doing, their battery and what the others see', run: who },

  go: {
    like: 'go can okul', takes: 'actor place', needs: 'awake',
    does: 'sets out for a place, stays up to two hours and finds back into the day',
    run({ life }, { actor, place }) {
      const now = life.now();
      const arrives = actor.go(place, now);
      if (!arrives) return `No way leads ${actor.name} there.`;
      return `${actor.name} ${arrives > now ? `is at ${nameOf(place)} at ${clock(arrives)}` : 'is there and stays'}.`;
    },
  },

  trip: {
    like: 'trip ayse ev', takes: 'actor place', needs: 'all', does: 'the same, and the others can follow the way',
    async run(context, { actor, place }) {
      const now = context.life.now();
      if (actor.piece(now).place === place) return `${actor.name} is there already.`;
      const arrives = actor.go(place, now);
      if (!arrives) return `No way leads ${actor.name} there.`;
      await actor.trip(place, await others(context, actor));
      return `${actor.name} shares the way and is at ${nameOf(place)} at ${clock(arrives)}.`;
    },
  },

  ask: {
    like: 'ask zeynep', takes: 'member', from: true, does: '"Nasılsın?"',
    async run(context, { by, member }) {
      await by.ask(await idsOf(context, member, by));
      return `${by.name} asks ${member.name}.`;
    },
  },

  ok: {
    like: 'ok nermin', takes: 'actor', needs: 'network', does: 'presses "İyiyim", also on a safety timer that has run out',
    async run(_, { actor }) {
      const { question } = actor;
      if (question) actor.phone.shown.delete(question.notify?.tag ?? question.id);
      actor.timer = null;
      await (actor.phone.paused ? actor.greet() : actor.phone.ok());
      return `${actor.name} is well.`;
    },
  },

  help: {
    like: 'help nermin', takes: 'actor', needs: 'network', from: true,
    does: 'presses "Yardım lazım" on a question; if there is none, somebody asks first',
    async run(_, { actor, by }) {
      if (!actor.question) await by.ask([actor.id]);
      for (let tries = 0; !actor.question && tries < 30; tries++) await sleep('100 ms');
      const { question } = actor;
      if (!question) return `The question did not reach ${actor.name}.`;
      actor.phone.shown.delete(question.notify?.tag ?? question.id);
      await actor.phone.press(question, 'Yardım lazım');
      return `${actor.name} needs help.`;
    },
  },

  quiet: {
    like: 'quiet kemal', takes: 'actor', needs: 'awake',
    does: 'neither moves nor reacts, for inactivity and unanswered questions',
    run({ life }, { actor }) {
      actor.quietSince = life.now();
      return `${actor.name} neither moves nor reacts from now on. "on ${actor.key}" ends that.`;
    },
  },

  silence: {
    like: 'silence kemal', takes: 'actor', needs: 'phone', does: 'the phone vanishes from the network without a word',
    run(_, { actor }) {
      actor.person.network.lose();
      return `${actor.name}'s phone is gone. "on ${actor.key}" brings it back.`;
    },
  },

  off: {
    like: 'off mehmet', takes: 'actor', needs: 'phone', does: 'switches the phone off',
    async run(_, { actor }) {
      const { phone, person } = actor;
      if (phone.on) await phone.switchOff({ lastWords: person.network.online && !phone.paused });
      return `${actor.name}'s phone is off.`;
    },
  },

  on: {
    like: 'on mehmet', takes: 'actor', needs: 'virtual', does: 'ends off, silence and quiet',
    async run({ life, guests }, { actor }) {
      if (actor.phone.signedOut) {
        actor.dispose();
        await guests.back(actor);
      }
      actor.comeBack(life.now());
      if (!actor.person.network.online) actor.person.network.back();
      if (!actor.phone.on) actor.phone.switchOn();
      return `${actor.name} is back.`;
    },
  },

  battery: {
    like: 'battery can 9', takes: 'actor percent', needs: 'hands', does: 'shows this much and drains on from there',
    async run({ life }, { actor, percent }) {
      await actor.batteryAt(percent, life.now());
      return `${actor.name}'s phone is at ${percent} %.`;
    },
  },

  sos: {
    like: 'sos nermin', takes: 'actor text?', needs: 'hands', does: 'holds the red button, if you like with a note',
    run: (_, { actor, text }) => alarm(actor, 'sos', text),
  },
  silent: {
    like: 'silent zeynep', takes: 'actor text?', needs: 'hands', does: 'a silent SOS',
    run: (_, { actor, text }) => alarm(actor, 'silent', text),
  },
  crash: {
    like: 'crash mehmet', takes: 'actor', needs: 'hands', does: 'a crash, and nobody stops the countdown',
    run: (_, { actor }) => alarm(actor, 'crash'),
  },

  safe: {
    like: 'safe nermin', takes: 'actor text?', needs: 'network', does: 'ends the SOS; safe nermin mistake says it was none',
    async run(_, { actor, text = '' }) {
      if (!actor.phone.emergency) return `No SOS of ${actor.name} is running.`;
      await actor.phone.safe(/^(mis|yan)/.test(fold(text)) ? 'mistake' : 'safe');
      return `${actor.name} is safe.`;
    },
  },

  siren: {
    like: 'siren can Yemek hazır', takes: 'member text?', from: true, does: 'rings through silent mode',
    async run(context, { by, member, text = 'Beni ara' }) {
      const { targets } = await by.siren(await idsOf(context, member, by), text);
      const fails = member.id && NOT_RUNG[targets[0].state];
      return fails ? `${member.name} ${fails}.` : `${by.name} rings ${member.name}: ${text}`;
    },
  },

  say: {
    like: 'say mehmet Birazdan çıkıyorum', takes: 'actor text', needs: 'all',
    does: 'writes in the family chat, and the others answer',
    async run({ life }, { actor, text }) {
      life.spoken.add((await actor.say(text)).id);
      return `${actor.name}: ${text}`;
    },
  },

  mood: {
    like: 'mood can 2', takes: 'actor level text?', needs: 'all',
    does: 'how the day was, from 1 to 5, if you like with a note',
    async run({ life }, { actor, level, text }) {
      await actor.feel(dayOf(life.now(), ZONE), level, text);
      return `${actor.name} feels ${level} of 5${quoted(text)}.`;
    },
  },

  timer: {
    like: 'timer zeynep 15', takes: 'actor minutes text?', needs: 'all',
    does: 'a safety timer in minutes, if you like with a note',
    async run({ life }, { actor, minutes, text = 'Eve yürüyorum' }) {
      await actor.startTimer(minutes, text, CLOSE[actor.key].map((one) => life.family.people[one].id));
      const back = clock(life.now() + ms(`${minutes} min`));
      return `${actor.name} wants to be back by ${back}: ${text}. "quiet ${actor.key}" lets it run out.`;
    },
  },

  dose: {
    like: 'dose nermin', takes: 'actor', needs: 'all', does: 'takes the next medicine, at most 3 hours early',
    async run({ life }, { actor }) {
      const next = actor.phone.config.summary?.nextDose;
      if (!next) return `${actor.name} has no medicine to take.`;
      const due = Date.parse(next.at);
      if (due - life.now() > ms('3 h')) return `${actor.name}'s next medicine is due at ${clock(due)}. That is too early.`;
      await actor.dose(next.doseId, 'taken', life.now());
      return `${actor.name} has taken ${next.title}, due at ${clock(due)}.`;
    },
  },

  share: {
    like: 'share zeynep ayse off 1 h', takes: 'actor member mode time?', needs: 'all',
    does: 'off, precise or approximate, for good or for a while',
    async run({ life }, { actor, member, mode, time }) {
      const until = time === undefined ? null : moment(life, time);
      await actor.share(member.id, mode, until);
      return `${actor.name} shares with ${member.name}: ${mode}${until ? ` until ${clock(until)}` : ''}.`;
    },
  },

  pause: {
    like: 'pause can', takes: 'actor', needs: 'network', does: 'stops the protection',
    async run(_, { actor }) {
      if (actor.phone.paused) return `${actor.name} has stopped it already.`;
      await actor.phone.pause();
      return `${actor.name} has stopped the protection. "resume ${actor.key}" starts it again.`;
    },
  },
  resume: {
    like: 'resume can', takes: 'actor', needs: 'network', does: 'starts the protection again',
    async run(_, { actor }) {
      if (!actor.phone.paused) return `${actor.name} is protected.`;
      await actor.phone.resume();
      return `${actor.name} is protected again.`;
    },
  },

  licence: {
    like: 'licence mehmet ended', takes: 'whose licence time?',
    does: 'active, trial or ended, if you like only for a while; also for any address, and also when a real phone plays this one',
    async run({ life, guests }, { whose, licence, time }) {
      const until = time === undefined ? undefined : moment(life, time);
      await guests.licence(whose, licence, until);
      const name = life.family.people[whose]?.name ?? whose;
      if (licence !== 'ended') return `The licence of ${name} is ${licence}.`;
      return `Fambrella is off for ${name}. "licence ${whose} active" switches it on again.`;
    },
  },

  skip: {
    like: 'skip 2 h', takes: 'time', does: 'the clock of the server runs ahead, also to a time: skip 14:30',
    async run({ life, own, progress }, { time }) {
      if (!own) return 'Only on a server of its own. This one belongs to somebody else, and so does its clock.';
      const until = moment(life, time);
      await life.pass(until, progress);
      return `It is ${clock(life.now())}.`;
    },
  },

  invite: {
    like: 'invite', does: 'an invitation for one more adult',
    async run({ life }) {
      if (!life.family.host) return 'Ayşe and Mehmet are both played by real phones. They can invite in the app.';
      const { code, url } = await life.family.invite();
      return `The invitation is ${code}. ${url}`;
    },
  },

  play: {
    like: 'play ayse', takes: 'actor', needs: 'network', does: 'a real phone plays this person from now on',
    async run({ guests }, { actor }) {
      const address = await guests.play(actor);
      return `Sign in on the phone with ${address}. The code will appear here. "back ${actor.key}" takes over again.`;
    },
  },
  back: {
    like: 'back ayse', takes: 'actor', does: 'the simulator plays this person again',
    async run({ guests }, { actor }) {
      if (actor.person) return `${actor.name} is played by the simulator already.`;
      await guests.back(actor);
      return `${actor.name} is back. The real phone stays signed in as a second one until you sign out there.`;
    },
  },

  code: {
    like: 'code guest@example.com', takes: 'text', does: 'the newest sign-in code for any other address',
    async run({ guests }, { text }) {
      const code = await guests.code(text);
      return code ? `The code for ${text} is ${code}.` : `No code was sent to ${text}.`;
    },
  },

  quit: { like: 'quit', does: 'ends everything, as does Ctrl+C' }, // done by whoever has started it all
};

/** The moment after a duration, or the next one at which the clocks show a time. */
function moment(life, time) {
  const now = life.now();
  if (typeof time === 'number') return now + time;
  const today = dayOf(now, ZONE);
  const at = momentOf(today, time, ZONE);
  return at > now ? at : momentOf(addDays(today, 1), time, ZONE);
}

async function alarm({ name, phone }, kind, note) {
  if (phone.emergency && !(phone.silent && kind === 'sos')) return `An SOS of ${name} is running already.`;
  const before = phone.sms.length;
  if (phone.silent) await phone.makeLoud();
  else await phone.sos({ kind, note });
  const sent = phone.sms.length - before;
  const what = { sos: 'an SOS', silent: 'a silent SOS', crash: 'an SOS after a crash' }[kind];
  return `${name} has started ${what}${quoted(note)}.${sent ? ` The phone sent ${sent} SMS.` : ''}`;
}

/** One line for everybody: place or way, what for, battery, and what the server says. */
async function who({ life }) {
  const now = life.now();
  const members = await life.family.members();
  const rows = members.filter(({ status }) => status === 'active').map(({ id, displayName, presence }) => {
    const { state = '', battery, place } = presence ?? {};
    const actor = life.family.actors.find((one) => one.id === id && one.person);
    const power = battery ? `${battery.pct} %${battery.charging ? ', charging' : ''}` : '';
    if (!actor) return [displayName, place?.name ?? '', 'a real phone', power, state];
    const here = actor.whereabouts(now);
    const { pct, charging } = actor.battery(now);
    const { phone, person, quietSince, timer } = actor;
    const notes = [
      state, quietSince !== null && 'quiet', !phone.on && 'switched off', !person.network.online && 'no network',
      phone.emergency && 'SOS', timer && 'timer',
    ];
    return [
      displayName, here.goal ? `→ ${nameOf(here.goal)}` : nameOf(here.place),
      { walk: 'on foot', bus: 'by bus', car: 'by car', ferry: 'by ferry' }[here.by] ?? here.doing,
      `${pct} %${charging ? ', charging' : ''}`, notes.filter(Boolean).join(', '),
    ];
  });
  const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  const lines = rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column] + 2)).join('').trimEnd());
  return [`It is ${clock(now)}.`, ...lines.map((text) => `  ${text}`)].join('\n');
}

function manual() {
  const width = Math.max(...Object.values(COMMANDS).map(({ like }) => like.length));
  return [
    ...Object.values(COMMANDS).map(({ like, does }) => `  ${like.padEnd(width + 2)}${does}`),
    '',
    'ask, siren and help come from Ayşe. Somebody else does it with the name in front: mehmet: ask can',
    'Instead of a name, ask, siren and share take all.',
    `Places: ${PLACE_WORDS.join(', ')}`,
  ].join('\n');
}
