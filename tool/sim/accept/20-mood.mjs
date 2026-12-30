import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { addDays, timeOf } from '../lib/time.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' }; // Ayşe is Zeynep's close contact

async function withConsent({ household }) {
  const people = await household(FAMILY);
  await people.zeynep.app.consent('health');
  return people;
}

export default feature(20, 'Mood', ({ proves }) => {
  proves('One of five faces a day with an optional note, visible to the family.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep } = await withConsent(stage);
    const day = world.today();
    await mehmet.screen.open();
    await zeynep.put('/mood', { day, level: 4, note: 'Sınav iyi geçti' });
    await mehmet.screen.events.next('mood.changed');
    await zeynep.put('/mood', { day, level: 5, note: 'Çok iyi geçti' });
    const moods = (await mehmet.list(`/moods?from=${day}&to=${day}`)).filter(({ memberId }) => memberId === zeynep.id);
    assert.deepEqual(moods.map(({ level, note }) => [level, note]), [[5, 'Çok iyi geçti']]);
    for (const level of [0, 6]) assert.equal(await zeynep.tries('PUT', '/mood', { day, level, note: null }), 400);
  });

  proves('A weekly strip per person.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep } = await withConsent(stage);
    const today = world.today();
    for (let ago = 6; ago >= 0; ago--) await zeynep.put('/mood', { day: addDays(today, -ago), level: 3 + (ago % 3), note: null });
    const strip = (await mehmet.list(`/moods?from=${addDays(today, -6)}&to=${today}`)).filter(({ memberId }) => memberId === zeynep.id);
    assert.equal(strip.length, 1, 'only today: the days before she joined belong to nobody else');
    await world.until('12:00', { step: '6 h' });
    await zeynep.put('/mood', { day: world.today(), level: 4, note: null });
    const next = (await mehmet.list(`/moods?from=${today}&to=${world.today()}`)).filter(({ memberId }) => memberId === zeynep.id);
    assert.deepEqual(next.map(({ day }) => day).sort(), [today, world.today()]);
  });

  proves('A low mood (1 or 2) is mentioned to the close contacts.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep } = await withConsent(stage);
    const says = (level) => zeynep.put('/mood', { day: world.today(), level, note: null });
    await says(3);
    await world.pass('2.1 min');
    await ayse.hearsNothing('mood');
    await says(1);
    await world.pass('1 min');
    await says(4); // a slip of the finger
    await world.pass('2.1 min');
    await ayse.hearsNothing('mood');
    await says(2);
    await world.pass('2.1 min');
    await ayse.hears('mood', 'Zeynep');
    await mehmet.hearsNothing('mood');
  });

  proves('An optional daily question at a chosen time.', async (stage) => {
    const { world } = stage;
    const { zeynep } = await withConsent(stage);
    assert.equal((await zeynep.get('/mood-reminder')).enabled, false);
    await world.until('12:00');
    await zeynep.put('/mood-reminder', { enabled: true, at: '19:30' });
    await zeynep.phone.configured(({ reminders }) => reminders.some(({ kind }) => kind === 'mood'), { what: 'the daily question' });
    zeynep.network.lose();
    await world.until('19:29');
    await zeynep.phone.rang.none('mood', { during: 0 });
    await world.pass('1.1 min');
    await zeynep.phone.rang.next('mood');
    assert.equal(timeOf(world.now(), world.zone).slice(0, 4), '19:3');
  });
});
