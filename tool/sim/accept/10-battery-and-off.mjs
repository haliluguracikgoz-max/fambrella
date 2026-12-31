import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, PLACES, soon, wordsOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' }; // Ayşe is Zeynep's close contact

const stateOf = async (viewer, person) => (await viewer.sees(person)).presence.state;

export default feature(10, 'Low battery and phone off', ({ proves }) => {
  proves('At **15 %** while not charging the close contacts are told, once per discharge.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await zeynep.phone.batteryAt(16);
    await zeynep.phone.batteryAt(15, { charging: true });
    await ayse.hearsNothing();
    await zeynep.phone.batteryAt(15);
    await ayse.hears(null, 'Zeynep', '15');
    assert.equal(await stateOf(mehmet, zeynep), 'low_battery');
    await zeynep.phone.batteryAt(12);
    await zeynep.phone.batteryAt(9);
    for (const person of [ayse, mehmet]) await person.hearsNothing();

    await zeynep.phone.batteryAt(80, { charging: true });
    assert.equal(await stateOf(mehmet, zeynep), 'ok');
    await zeynep.phone.batteryAt(14);
    await ayse.hears(null, 'Zeynep', '14');
  });

  proves('When the phone is switched off they are told with the last battery level and, if they may see it, the place.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    await ayse.make('/places', PLACES.school);
    await zeynep.put(`/members/${zeynep.id}/close-contacts`, { memberIds: [ayse.id, mehmet.id] });
    await zeynep.share(mehmet, 'approximate');
    await zeynep.phone.goTo(AT.school);
    await zeynep.phone.batteryAt(41);
    await world.pass('3 min');
    await zeynep.phone.switchOff();
    await ayse.hearsNothing(null, 'Zeynep'); // it may be a restart
    await world.pass('5.5 min');
    await ayse.hears(null, 'Zeynep', '41', 'Okul');
    const told = wordsOf(await mehmet.hears(null, 'Zeynep', '41'));
    assert.doesNotMatch(told, /okul/i);
    assert.equal(await stateOf(ayse, zeynep), 'off');
    zeynep.phone.switchOn();
    await soon(async () => assert.equal(await stateOf(ayse, zeynep), 'ok'));
  });

  proves('When nothing has been heard for **45 min** the person shows as unreachable; the close contacts are told if that is switched on for this person (**off**).', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY);
    const { unreachable } = await zeynep.get(`/members/${zeynep.id}/safety`);
    assert.equal(unreachable.tellClose, false);
    zeynep.network.lose();
    await world.pass('44 min', { step: '11 min' });
    assert.equal(await stateOf(ayse, zeynep), 'ok');
    await world.pass('2 min');
    assert.equal(await stateOf(ayse, zeynep), 'unreachable');
    await ayse.hearsNothing();
    zeynep.network.back();
    await soon(async () => assert.equal(await stateOf(ayse, zeynep), 'ok'), { within: '10 s' });

    await zeynep.setSafety(zeynep, { unreachable: { tellClose: true } });
    zeynep.network.lose();
    await world.pass('46 min', { step: '11.5 min' });
    await ayse.hears(null, 'Zeynep');
    await mehmet.hearsNothing();
  });

  proves('While inactivity (6) is on for the person they are always told, during its hours: a phone that says nothing cannot notice a fall either.', async ({ household, world }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await world.until('14:00');
    await zeynep.setSafety(zeynep, { inactivity: { enabled: true } });
    await zeynep.phone.use();
    zeynep.network.lose();
    await world.until('14:40');
    await ayse.hearsNothing();
    await world.until('14:46');
    assert.match(wordsOf(await ayse.hears(null, 'Zeynep')), /ulaşılam/);
    zeynep.network.back();
    await zeynep.phone.link.diary.next('welcome', { within: '10 s' });

    for (const time of ['17:00', '20:00', '23:00']) {
      await world.until(time);
      await zeynep.phone.use();
    }
    ayse.phone.envelopes.clear();
    zeynep.network.lose();
    await world.until('08:59', { step: '30 min' });
    await ayse.hearsNothing(null, 'Zeynep'); // nobody is woken because a phone sleeps
    await world.until('09:46');
    await ayse.hears(null, 'Zeynep');
  }, { within: '3 min' });

  proves('When a phone is off or cannot be reached and none of the close contacts is *reached* with this within **20 s**, the admins and caregivers are told; if there is none of these, or none of them is reached within **5 min**, the whole family. All of it is as quiet as for the close contacts: nobody is woken for an empty battery.', async ({ household, world }) => {
    const { ayse, mehmet, elif, kemal, zeynep, nermin } = await household({ ayse: 'owner', mehmet: 'admin', elif: 'caregiver', kemal: 'adult', zeynep: 'child', nermin: 'elder' });
    const all = [ayse, mehmet, elif, kemal, zeynep];
    const wasOff = async () => {
      nermin.phone.switchOn();
      await nermin.phone.link.diary.next('welcome', { within: '10 s' });
      for (const { phone } of all) phone.envelopes.clear();
    };
    ayse.network.lose();
    await nermin.phone.switchOff();
    await world.pass('5.5 min');
    await world.pass('21 s');
    for (const person of [mehmet, elif]) await person.hears(null, 'Nermin');
    await world.pass('6 min');
    for (const person of [kemal, zeynep]) await person.hearsNothing(null, 'Nermin');
    await wasOff();

    // the admin and the caregiver are away too, and the phone says nothing any more
    await nermin.setSafety(nermin, { unreachable: { tellClose: true } });
    for (const { network } of [mehmet, elif]) network.lose();
    nermin.network.lose();
    await world.pass('46 min', { step: '11.5 min' });
    await world.pass('21 s');
    await world.pass('5.5 min', { step: '1 min' });
    for (const person of [kemal, zeynep]) {
      await person.hears(null, 'Nermin');
      await person.phone.alarms.none();
    }
  }, { within: '3 min' });

  proves('Somebody whose last device was signed out is unreachable from that moment.', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    await zeynep.app.signOut();
    await soon(async () => assert.equal(await stateOf(ayse, zeynep), 'unreachable'));
  });
});
