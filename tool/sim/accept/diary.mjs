// What everybody in a story reads and hears, step by step, and nothing else. A single test looks for what it expects; a
// diary also finds what nobody has thought of: a word too many, somebody who is left out, an alarm in the night.
//
//   const now = diary(run, { ayse, mehmet });
//   await now('18:00  Nobody answers', {
//     ayse: ['! checkin.silent: Nermin'],            an alarm (sound and full screen) of this type with this word
//     mehmet: ['sos.start: Nermin + not bilinmiyor'] both, and the second word must not be there
//   });
//
//   ayse: ['? checkin.unanswered: Nermin'],        this may be there and need not
//
// Whoever is not mentioned gets nothing. `node tool/sim/accept.mjs 30 --tell` prints the diary with the real sentences.

import assert from 'node:assert/strict';
import { ms, sleep, timeOf } from '../lib/time.mjs';

const small = (text) => text.toLocaleLowerCase('tr');

/** Everything somebody can notice, on every phone they hold: notifications, alarms and the reminders of the phone itself. */
const noticed = ({ handsets }) => handsets.flatMap(({ phone }) => (phone ? [
  ...phone.envelopes.all().filter(({ type, notify }) => notify || type === 'siren.start' || type === 'sos.start')
    .map((envelope) => ({ of: envelope, type: envelope.type, loud: phone.alarms.all().includes(envelope), text: textOf(envelope.notify) })),
  ...phone.rang.all().map((ring) => ({ of: ring, type: ring.type, loud: false, text: textOf(ring.reminder) })),
] : []));

const textOf = (notify) => (notify ? [notify.title, notify.body].filter(Boolean).join(' · ') : '');
const shown = ({ type, loud, text }) => `${loud ? '! ' : ''}${type}: ${text}`;

function read(line) {
  const [, loud, type, words = ''] = /^(! )?([\w.]+)(?:: (.*))?$/.exec(line) ?? assert.fail(`"${line}" is no line of a diary`);
  const parts = words.split(' + ').filter(Boolean).map(small);
  const fits = (text) => (part) => (part.startsWith('not ') ? !text.includes(part.slice(4)) : text.includes(part));
  return (one) => one.type === type && one.loud === Boolean(loud) && parts.every(fits(small(one.text)));
}

export function diary(run, people) {
  const known = new Set(Object.values(people).flatMap(noticed).map(({ of }) => of));
  run.told = [];

  return async function now(what, expected = {}, { within = '8 s', quiet = '1.5 s' } = {}) {
    for (const key of Object.keys(expected)) assert.ok(people[key], `Nobody is called ${key}`);
    const fresh = (person) => noticed(person).filter(({ of }) => !known.has(of));
    const compare = (key) => {
      const left = fresh(people[key]);
      const missing = (expected[key] ?? []).filter((line) => {
        const mayBe = line.startsWith('? ');
        const at = left.findIndex(read(mayBe ? line.slice(2) : line));
        if (at >= 0) left.splice(at, 1);
        return at < 0 && !mayBe;
      });
      return { missing, left };
    };
    const end = Date.now() + ms(within);
    while (Date.now() < end && Object.keys(people).some((key) => compare(key).missing.length)) await sleep(100);
    await sleep(quiet);

    const wrong = [];
    run.told.push('', `${timeOf(run.world.now(), run.world.zone)}  ${what}`);
    for (const [key, person] of Object.entries(people)) {
      const { missing, left } = compare(key);
      wrong.push(...missing.map((line) => `${person.name} misses "${line}"`), ...left.map((one) => `${person.name} did not expect "${shown(one)}"`));
      const all = fresh(person);
      run.told.push(...(all.length ? all.map((one) => `       ${person.name.padEnd(8)}${shown(one)}`) : [`       ${person.name.padEnd(8)}-`]));
      for (const { of } of all) known.add(of);
    }
    // While a story is being written it is good to see it to the end.
    if (wrong.length && process.env.DIARY === 'go on') run.told.push(...wrong.map((line) => `   ✗   ${line}`));
    else assert.equal(wrong.length, 0, `${what}\n${wrong.join('\n')}`);
  };
}
