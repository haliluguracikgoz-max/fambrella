// Time goes by for the family. The diary moves them, the agenda lets them write, ask and answer, and what arrives on their
// phones makes them react. The week before, a skipped hour and real time all go through the same step.

import { NoAnswer } from '../lib/net.mjs';
import { addDays, dayOf, momentOf, ms, sleep } from '../lib/time.mjs';
import { happenings, mistake, nameOf } from './content.mjs';
import { chance, ZONE } from './days.mjs';
import { idOf } from './home.mjs';
import { hear, react } from './reactions.mjs';

const PAUSE = ms('12 min'); //   after which a conversation is a new one, and too late to join in
const PATIENCE = '60 s'; //     for a phone that has to try again and again, before the others go on without it

export class Life {
  over = false;
  aloud = false; //          whether what happens is told, which nobody wants for a whole week
  news = false; //           somebody may have joined the family
  troubles = []; //          what the server did not accept
  spoken = new Set(); //     messages somebody typed for one of them; they are answered like those of real people
  began;
  #tell;
  #agenda = [];
  #turn = Promise.resolve();
  #where = new Map();
  #inHand = new Map();
  #broken = 0; //            until then nobody says what only makes sense after something that was not said
  #heard = true; //          whether the server answers

  constructor({ run, family, tell = () => {} }) {
    Object.assign(this, { run, family, began: run.world.now() });
    this.#tell = tell;
  }

  now() {
    return this.run.world.now();
  }

  tell(text) {
    if (this.aloud) this.#tell(text);
  }

  // ------------------------------------------------------------------------------------------------ the agenda

  /** To be done at a moment, or at once when it has passed. */
  later(at, what) {
    const next = this.#agenda.findIndex((one) => one.at > at);
    this.#agenda.splice(next < 0 ? this.#agenda.length : next, 0, { at, what });
  }

  soon(wait, what) {
    this.later(this.now() + ms(wait), what);
  }

  /** What a day will bring, from now on, and in the night the same for the day after it. */
  plan(day) {
    for (const [index, { time, what, ...more }] of happenings(day).entries()) {
      const at = momentOf(day, time, ZONE);
      const id = idOf(this.family.id, day, index);
      if (at > this.now()) this.later(at, () => this.#happens(what, { ...more, at, day, id }));
    }
    const tomorrow = addDays(day, 1);
    this.later(momentOf(day, '18:30', ZONE), () => this.family.restock());
    this.later(momentOf(tomorrow, '00:00', ZONE), async () => {
      this.plan(tomorrow);
      await this.family.lookAhead(tomorrow);
    });
  }

  async #happens(what, { from, to, at, ...more }) {
    const { people } = this.family;
    const [actor, other] = [people[from], people[to]];
    if (what !== 'mood' && this.now() - at > PAUSE) return; // this PC was asleep
    if (what === 'say' && !this.#fits(actor)) return;
    if (actor.able) await HAPPENS[what](this, actor, { ...more, other });
  }

  /** Half a conversation is worse than none, so when somebody is missing the others stop talking too. */
  #fits(actor) {
    const fits = actor.able && actor.piece(this.now()).doing !== 'sleep' && this.now() > this.#broken;
    if (!fits) this.#broken = this.now() + PAUSE;
    return fits;
  }

  /** On this day Kemal holds the red button, to see what it does. */
  planMistake(day) {
    const { kemal } = this.family.people;
    this.later(momentOf(day, mistake.time, ZONE), async () => {
      await kemal.phone.sos();
      await Promise.all(this.family.actors.filter((one) => one !== kemal).map((one) => this.reaches(one, 'sos.start')));
      this.soon('50 s', () => kemal.phone.safe('mistake'));
      for (const [index, [who, text]] of mistake.chat.entries()) {
        const actor = this.family.people[who];
        const id = idOf(this.family.id, 'mistake', index);
        this.soon(`${3 + 2 * index} min`, () => this.#fits(actor) && actor.say(text, { id }));
      }
    });
  }

  /** Time must not run ahead of what is still on its way to a phone. */
  async reaches(actor, type) {
    if (!actor.able) return;
    const envelope = await actor.phone.envelopes.next(type, { within: '3 s' }).catch(() => null);
    if (envelope) react(this, actor, envelope);
  }

  // ------------------------------------------------------------------------------------------------ steps

  /** Everybody lives up to this moment. */
  async step() {
    const now = this.now();
    await this.#try(() => Promise.all(this.family.actors.map(async (actor) => {
      await actor.carry(now);
      if (this.#picksUp(actor, now)) await actor.phone.use();
    })));
    for (const actor of this.family.actors) {
      this.#watch(actor, now);
      hear(this, actor);
      for (const refusal of actor.phone?.refusals.splice(0) ?? []) this.#notes(refusal);
    }
    while (this.#agenda[0]?.at <= this.now()) await this.#try(this.#agenda.shift().what);
  }

  /** Whoever is awake has the phone in the hand now and then. Otherwise their silence would be a reason to worry. */
  #picksUp(actor, now) {
    if (!actor.able || now < this.#inHand.get(actor) || actor.piece(now).doing === 'sleep') return false;
    this.#inHand.set(actor, now + ms('40 min') + chance(actor.key, now) * ms('45 min'));
    return true;
  }

  #watch(actor, now) {
    const { place, goal } = actor.whereabouts(now);
    const where = goal ? `→ ${goal}` : place;
    const before = this.#where.get(actor);
    this.#where.set(actor, where);
    if (!actor.person || !before || before === where) return;
    this.tell(`${actor.name} ${goal ? 'sets out' : 'arrives'}: ${nameOf(goal ?? place)}`);
  }

  /** What one of them cannot do must not stop the others. */
  async #try(what) {
    try {
      await within(PATIENCE, what());
    } catch (error) {
      if (!this.over && !(error instanceof NoAnswer)) this.#notes(error.message);
    }
  }

  #notes(trouble) {
    if (!this.troubles.includes(trouble)) this.tell(`! ${trouble}`);
    this.troubles.push(trouble);
  }

  /** One after the other: a step, a typed command, a skipped hour. */
  turn(what) {
    const done = this.#turn.then(what);
    this.#turn = done.catch(() => {});
    return done;
  }

  /** The clock of the server runs ahead to a moment and stops wherever something happens. */
  async pass(until, progress = () => {}) {
    while (!this.over && this.now() < until) {
      const seconds = Math.ceil((Math.min(until, this.#nextStop()) - this.now()) / 1000);
      await this.run.world.pass(Math.max(seconds, 1) * 1000, { step: '1 h' });
      await this.#signs();
      await this.step();
      progress(this.now());
    }
  }

  /** Whoever owes a sign of life soon gives it now, so that time does not have to stop for each phone alone. */
  async #signs() {
    const soon = this.now() + ms('8 min');
    await Promise.all(this.family.actors.filter((actor) => actor.nextSign() < soon).map(({ phone }) => phone.heartbeat()));
  }

  #nextStop() {
    const now = this.now();
    const actors = this.family.actors.filter(({ person }) => person);
    const reminders = actors.flatMap(({ phone }) => phone.config.reminders.map(({ at }) => Date.parse(at)));
    return Math.min(
      now + ms('15 min'),
      this.#agenda[0]?.at ?? Infinity,
      ...actors.flatMap((actor) => [actor.nextStop(now), actor.nextSign()]),
      ...reminders.filter((at) => at > now),
    );
  }

  /** In real time until it is over. `always` runs with every step and asks the server something. */
  async live(always) {
    while (!this.over) {
      await this.turn(async () => {
        const late = setTimeout(() => this.#hears(false), ms('10 s')); // the phones go on trying for as long as it takes
        await this.#try(() => Promise.all([...this.run.world.phones].map((phone) => phone.tick())));
        await this.step();
        await this.#try(async () => this.#hears(await isThere(always)));
        clearTimeout(late);
      });
      await sleep('2 s');
    }
  }

  #hears(answer) {
    if (answer === this.#heard) return;
    this.#heard = answer;
    this.tell(answer ? 'The server answers again.' : 'The server does not answer. Everybody waits for it.');
  }
}

/** What a call brings, or `otherwise` when it takes longer. It goes on all the same. */
export async function within(duration, call, otherwise) {
  let timer;
  const late = new Promise((done) => (timer = setTimeout(done, ms(duration), otherwise)));
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the server was there for this. Any other mistake stays one. */
async function isThere(call) {
  try {
    await call();
    return true;
  } catch (error) {
    if (error instanceof NoAnswer || error.message === 'fetch failed') return false;
    throw error;
  }
}

/** The kinds of things on the agenda. */
const HAPPENS = {
  async say(life, actor, { other, text, id }) {
    await actor.say(text, { to: other?.id, id });
    life.tell(`${actor.name}${other ? ` to ${other.name}` : ''}: ${text}`);
  },

  async ask(life, actor, { other, after, note, id }) {
    life.tell(`${actor.name} asks ${other.name}: Nasılsın?`);
    const { items: [question] } = await actor.ask([other.id], { id });
    other.script = { id: question.id, after, note };
    await life.reaches(other, 'checkin.ask');
  },

  async ok(life, actor, { note, id }) {
    await actor.greet(note, { id });
    life.tell(`${actor.name}: İyiyim. ${note}`);
  },

  /** Only for a virtual phone. Nobody wants to be startled by a siren that no one in the room has typed. */
  async siren(life, actor, { other, message, id }) {
    if (!other.able) return;
    life.tell(`${actor.name} rings ${other.name}: ${message}`);
    await actor.siren([other.id], message, { id });
    await life.reaches(other, 'siren.start');
  },

  async trip(life, actor, { dest, followers, id }) {
    await actor.trip(dest, followers.map((one) => life.family.people[one].id), { id });
    life.tell(`${actor.name} shares the way: ${nameOf(dest)}`);
  },

  /** Ends as soon as the person is home. */
  async timer(life, actor, { minutes, note, tell, id }) {
    await actor.startTimer(minutes, note, tell.map((one) => life.family.people[one].id), { id });
    life.tell(`${actor.name} starts a safety timer: ${minutes} min, ${note}`);
    life.later(actor.homeAt(life.now()) ?? life.now(), () => actor.timer && actor.stopTimer());
  },

  /** What somebody has typed or tapped for this day counts more. */
  async mood(life, actor, { day, level, note }) {
    if (await actor.felt(day)) return;
    await actor.feel(day, level, note);
    life.tell(`${actor.name} feels ${level} of 5${note ? `: ${note}` : ''}`);
  },
};
