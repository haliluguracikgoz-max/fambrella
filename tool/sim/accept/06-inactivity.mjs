import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, ids, wordsOf, write } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', nermin: 'elder' };

/** Ayşe is Nermin's close contact, Mehmet is not. Nobody has touched Nermin's phone since ten to nine. */
async function quietMorning({ household, world }, family = FAMILY) {
  const people = await household(family);
  const { nermin } = people;
  await world.until('08:50');
  await nermin.setSafety(nermin, { inactivity: { enabled: true } });
  await nermin.phone.configured(({ inactivity }) => inactivity.enabled, { what: 'the watch over inactivity' });
  await nermin.phone.use();
  return people;
}

const isAsked = ({ phone }, level) => phone.envelopes.next(({ type, data }) => type === 'checkin.ask' && data.level === level, { what: `question of level ${level}` });

export default feature(6, 'Inactivity', ({ proves, onPhone, explains }) => {
  proves('Off until switched on for a member.', async ({ household, world }) => {
    const { ayse, nermin } = await household(FAMILY);
    const { inactivity } = await nermin.get(`/members/${nermin.id}/safety`);
    assert.deepEqual(inactivity, { enabled: false, hours: 4, from: '09:00', to: '22:00', pausedUntil: null });
    assert.equal(nermin.phone.config.inactivity.enabled, false);
    await world.until('08:50');
    await nermin.phone.use();
    await world.until('13:30');
    await nermin.phone.envelopes.none('checkin.ask');
    await ayse.hearsNothing('checkin');
  });

  proves('No sign of activity (unlocking, walking with the phone, a touch in the app) for **4 h** between **09:00 and 22:00** starts an escalation. Only the time between these hours counts, so the first question comes at 13:00 at the earliest:', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await quietMorning(stage);
    await world.until('12:59');
    await nermin.phone.envelopes.none('checkin.ask');
    await world.pass('1.5 min');
    assert.notEqual((await isAsked(nermin, 1)).priority, 'critical');
    await nermin.phone.use('motion');

    for (const time of ['16:30', '20:00']) {
      await world.until(time);
      await nermin.phone.use('app');
    }
    // Until ten it is quiet for two hours. The morning starts anew: nobody is asked right after getting up.
    await world.until('12:59', { step: '30 min' });
    await nermin.phone.envelopes.none('checkin.ask');
    await world.pass('7 min'); // right after a sign of life the server waits a few minutes for what the phone may still have to say
    await isAsked(nermin, 1);
    await ayse.hearsNothing('checkin', 'Nermin');
  }, { within: '3 min' });

  proves('the person is asked "İyi misin?", again after 5 min with a louder sound;', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await quietMorning(stage);
    await world.until('13:01');
    const question = await isAsked(nermin, 1);
    assert.match(wordsOf(question), /İyi misin/);
    await world.pass('3 min');
    await nermin.phone.envelopes.none('checkin.ask');
    await world.pass('2 min');
    assert.equal((await isAsked(nermin, 2)).priority, 'critical');
    await nermin.phone.alarms.next('checkin.ask');
    await ayse.hearsNothing('checkin');
  });

  proves('**10 min** after the first question without an answer: the close contacts;', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await quietMorning(stage);
    await world.until('13:01');
    await isAsked(nermin, 1);
    await world.pass('8 min');
    await ayse.hearsNothing('checkin');
    await world.pass('2 min');
    const told = await ayse.hears('checkin', 'Nermin');
    assert.equal(told.priority, 'high');
    assert.doesNotMatch(wordsOf(told), /ulaşılam/);
    await mehmet.hearsNothing('checkin');
  });

  const isQuestion = ({ notify }) => notify?.channel === 'checkin';
  const isWoken = ({ phone, name }) => phone.alarms.next(isQuestion, { what: `the loud question about Nermin for ${name}` });

  proves('If none of them is *reached* within **20 s**, it is critical for the admins and caregivers;', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = await quietMorning(stage, { ayse: 'owner', mehmet: 'admin', elif: 'caregiver', kemal: 'adult', zeynep: 'child', nermin: 'elder' });
    await world.until('13:11');
    await ayse.hears('checkin', 'Nermin');
    ayse.phone.ringer = 'total_silence'; // from now on it has every alarm and can play none
    await world.pass('10 min');
    for (const person of [mehmet, elif, kemal, zeynep]) await person.hears('checkin', 'Nermin');
    await world.pass('21 s');
    for (const person of [mehmet, elif]) await isWoken(person);
    await world.pass('6 min');
    for (const person of [kemal, zeynep]) await person.phone.alarms.none(isQuestion);
    await nermin.phone.ok();
    for (const person of [mehmet, kemal]) await person.hears('checkin', 'Nermin', 'iyi');
  }, { within: '3 min' });

  proves('if there is none of these,', async (stage) => {
    const { world } = stage;
    const { ayse, kemal, zeynep } = await quietMorning(stage, { ayse: 'owner', kemal: 'adult', zeynep: 'child', nermin: 'elder' });
    ayse.network.lose();
    await world.until('13:21');
    await world.pass('21 s');
    for (const person of [kemal, zeynep]) await isWoken(person);
  }, { within: '3 min' });

  proves('or none of them is reached within **5 min**, for the whole family, and only then for a *child*.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, kemal, zeynep } = await quietMorning(stage, { ayse: 'owner', mehmet: 'admin', kemal: 'adult', zeynep: 'child', nermin: 'elder' });
    for (const { network } of [ayse, mehmet]) network.lose();
    await world.until('13:21');
    await world.pass('21 s');
    await world.pass('3 min', { step: '1 min' }); // the admin was told at 13:20:20, so the others are due at 13:25:20
    for (const person of [kemal, zeynep]) await person.phone.alarms.none(isQuestion);
    await world.pass('1.5 min', { step: '30 s' });
    for (const person of [kemal, zeynep]) await isWoken(person);
  }, { within: '3 min' });

  proves('**20 min** after it: the whole family, and the close contacts once more, now critically.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet } = await quietMorning(stage);
    await world.until('13:11');
    await ayse.hears('checkin', 'Nermin');
    await world.pass('8 min');
    await mehmet.hearsNothing('checkin');
    await world.pass('2 min');
    assert.equal((await mehmet.hears('checkin', 'Nermin')).priority, 'high');
    assert.equal((await ayse.hears('checkin', 'Nermin')).priority, 'critical');
    await ayse.phone.alarms.next(({ notify }) => notify?.channel === 'checkin');
  });

  proves('Only what a person does counts, never what appears on the screen by itself (`NATIVE.md`, "What counts as \'used the phone\'").', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await quietMorning(stage);
    // All that a phone tells or shows without anybody: it is charged, is driven through the town, gets words and a siren.
    await nermin.phone.goTo(AT.kuzguncuk);
    for (const [time, happens] of [
      ['09:30', () => nermin.phone.batteryAt(60, { charging: true })],
      ['10:00', () => nermin.phone.goTo(AT.uskudar, { motion: 'vehicle', speed: 9 })],
      ['10:30', () => write(ayse, 'Günaydın', { to: nermin })],
      ['11:00', () => mehmet.make('/sirens', { memberIds: ids(nermin), message: 'Neredesin?' })],
      ['11:30', () => nermin.phone.goTo(AT.kuzguncuk, { motion: 'vehicle', speed: 9 })],
      ['12:00', () => nermin.phone.batteryAt(90)],
      ['12:30', () => nermin.phone.fetchConfig()],
    ]) {
      await world.until(time);
      await happens();
    }
    await world.until('12:59');
    await nermin.phone.envelopes.none('checkin.ask');
    await world.pass('1.5 min');
    await isAsked(nermin, 1);
  }, { within: '2 min' });
  onPhone('Only what a person does counts, never what appears on the screen by itself', 'what the phone takes for the act of a person: a walk, a lock that opens, a touch');
  explains('Nobody can tell **who** does it: a phone that somebody else takes along or uses looks used');
  onPhone(', and the page where it is switched on says so.', 'the page');

  proves('Any activity or answer ends it and tells whoever was already alerted.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await quietMorning(stage);
    await world.until('13:11');
    await ayse.hears('checkin', 'Nermin');
    await nermin.phone.use('motion');
    await ayse.hears('checkin', 'Nermin');
    await world.pass('15 min');
    await mehmet.hearsNothing('checkin');

    await nermin.phone.use('app');
    nermin.phone.envelopes.clear();
    await world.pass('247 min');
    const question = await isAsked(nermin, 1);
    await nermin.phone.press(question, 'İyiyim');
    await world.pass('30 min');
    for (const person of [ayse, mehmet]) await person.hearsNothing('checkin');
  });

  proves('`pausedUntil` is the day on which it starts again by itself, for a stay in hospital; until then nobody is asked and nobody told', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await quietMorning(stage);
    await nermin.setSafety(nermin, { inactivity: { pausedUntil: world.today(2) } });
    for (const days of [1, 1]) {
      await world.pass(`${days} d`, { step: '30 min' });
      await nermin.phone.envelopes.none('checkin.ask', { during: 0 });
    }
    await ayse.hearsNothing('checkin');
    await world.until('13:01', { step: '30 min' });
    await isAsked(nermin, 1);
  }, { within: '4 min' });

  proves('A phone without connection is reported as "telefonuna ulaşılamıyor", never as "hareketsiz": while it cannot be reached no question starts (10 applies)', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, nermin } = await quietMorning(stage);
    await world.until('12:00');
    nermin.network.lose();
    await world.until('13:30');
    assert.match(wordsOf(await ayse.hears(null, 'Nermin')), /ulaşılam/);
    await ayse.hearsNothing(null, 'Nermin');
    await mehmet.hearsNothing();
  });

  proves('and when it is lost during a question the others are told exactly that.', async (stage) => {
    const { world } = stage;
    const { ayse, nermin } = await quietMorning(stage);
    await world.until('13:01');
    await isAsked(nermin, 1);
    nermin.network.lose();
    await world.pass('5 min'); // the louder question finds nobody any more
    await sleep('11 s'); // the server waits so long for a receipt before it gives the connection up
    await world.pass('5.5 min');
    assert.match(wordsOf(await ayse.hears('checkin', 'Nermin')), /ulaşılam/);
  });
});
