import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diary } from '../accept/diary.mjs';

/** Somebody with one phone, to which notifications can be handed. */
function person(name) {
  const envelopes = [];
  const alarms = [];
  const phone = { envelopes: { all: () => envelopes }, alarms: { all: () => alarms }, rang: { all: () => [] } };
  return {
    name,
    handsets: [{ phone }],
    gets(type, title, { loud = false } = {}) {
      const envelope = { type, ...(title && { notify: { title } }) };
      envelopes.push(envelope);
      if (loud) alarms.push(envelope);
    },
  };
}

function story() {
  const people = { ayse: person('Ayşe'), can: person('Can') };
  const run = { world: { now: () => Date.parse('2027-03-01T15:00:00Z'), zone: 'Europe/Istanbul' } };
  const now = diary(run, people);
  return { ...people, run, now: (expected) => now('A step', expected, { within: '0.1 s', quiet: '0.01 s' }) };
}

test('what is expected passes, whatever its letters look like, and is told', async () => {
  const { ayse, now, run } = story();
  ayse.gets('dose.missed', 'İlaç alınmadı');
  await now({ ayse: ['dose.missed: ilaç'] });
  assert.match(run.told.join('\n'), /18:00 {2}A step\n +Ayşe +dose\.missed: İlaç alınmadı\n +Can +-/);
});

test('every step begins with nothing', async () => {
  const { ayse, now } = story();
  ayse.gets('sos.end', 'Can güvende');
  await now({ ayse: ['sos.end'] });
  await now({});
});

test('a frame without words is no news', async () => {
  const { ayse, now } = story();
  ayse.gets('config.changed');
  await now({});
});

for (const [what, gets, expected, error] of [
  ['something that nobody expected', ['sos.end', 'Can güvende'], {}, /Ayşe did not expect "sos\.end: Can güvende"/],
  ['the same thing twice', ['sos.end', 'Can güvende', 2], { ayse: ['sos.end'] }, /Ayşe did not expect/],
  ['nothing where something was expected', null, { can: ['sos.end: güvende'] }, /Can misses "sos\.end: güvende"/],
  ['another word', ['sos.end', 'Can güvende'], { ayse: ['sos.end: Nermin'] }, /misses .*\n.*did not expect/],
  ['a word that must not be there', ['sos.start', 'Konumu bilinmiyor'], { ayse: ['sos.start: Konumu + not bilinmiyor'] }, /misses/],
  ['a quiet one that should be loud', ['sos.start', 'Can'], { ayse: ['! sos.start: Can'] }, /misses/],
]) {
  test(`${what} is an error`, async () => {
    const { ayse, now } = story();
    for (let i = 0; gets && i < (gets[2] ?? 1); i++) ayse.gets(gets[0], gets[1]);
    await assert.rejects(now(expected), error);
  });
}

test('a loud one that should be quiet is an error', async () => {
  const { ayse, now } = story();
  ayse.gets('checkin.unanswered', 'Nermin', { loud: true });
  await assert.rejects(now({ ayse: ['checkin.unanswered: Nermin'] }), /did not expect "! checkin/);
});

test('what may be there need not', async () => {
  const { ayse, now } = story();
  await now({ ayse: ['? sos.end'] });
  ayse.gets('sos.end', 'Can güvende');
  await now({ ayse: ['? sos.end'] });
});

test('nobody is asked about who is not in the story', async () => {
  const { now } = story();
  await assert.rejects(now({ kemal: [] }), /Nobody is called kemal/);
});
