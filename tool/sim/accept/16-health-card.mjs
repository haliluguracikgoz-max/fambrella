import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { feature } from '../lib/accept.mjs';
import { prescribe } from './stage.mjs';

const CARD = {
  bloodType: 'A+', allergies: ['Penisilin'], conditions: ['Astım'], notes: 'İnhaler çantanın ön cebinde', birthDate: '2010-01-17',
  includeMeds: true, showOnLockScreen: true,
};
const SELIN = { id: randomUUID(), name: 'Selin', phone: '+905550000008', relation: 'Teyze' };

/** Zeynep has filled in her card and shows it on the locked phone. */
async function withCard({ household }) {
  const people = await household({ ayse: 'owner', zeynep: 'child' });
  const { zeynep } = people;
  await zeynep.app.consent('health');
  await prescribe(zeynep, zeynep, { name: 'Ventolin', dose: '1 puf' });
  await zeynep.put(`/members/${zeynep.id}/emergency-contacts`, { items: [SELIN] });
  await zeynep.put(`/members/${zeynep.id}/health-card`, CARD);
  return people;
}

export default feature(16, 'Health card on the lock screen', ({ proves, onPhone }) => {
  proves('Blood type, allergies, conditions, medicines (from 2, if allowed), notes and emergency contacts with a call button.', async (stage) => {
    const { zeynep } = await withCard(stage);
    const { healthCard } = await zeynep.phone.configured(
      (config) => config.healthCard?.contacts.length === 1 && config.healthCard.medicines.length === 1, { what: 'the card' },
    );
    assert.deepEqual(healthCard, {
      name: 'Zeynep', birthDate: CARD.birthDate, bloodType: 'A+', allergies: ['Penisilin'], conditions: ['Astım'], notes: CARD.notes,
      medicines: [{ name: 'Ventolin', dose: '1 puf' }], contacts: [{ name: 'Selin', phone: SELIN.phone, relation: 'Teyze' }],
    });
  });

  onPhone('Readable without unlocking, from an entry on the lock screen.', 'the lock screen');

  proves('The person chooses whether it is shown there and what is on it.', async (stage) => {
    const { ayse, zeynep } = await withCard(stage);
    const path = `/members/${zeynep.id}/health-card`;
    await zeynep.put(path, { ...CARD, includeMeds: false });
    await zeynep.phone.configured(({ healthCard }) => healthCard?.medicines.length === 0, { what: 'the card without medicines' });
    await ayse.put(path, { ...CARD, notes: 'Annesi yazdı' }); // an admin may write on it, but not decide what the locked phone shows
    const card = await zeynep.phone.configured(({ healthCard }) => healthCard?.notes === 'Annesi yazdı', { what: 'the note of the admin' });
    assert.deepEqual(card.healthCard.medicines, []);
    await zeynep.put(path, { ...CARD, showOnLockScreen: false });
    await zeynep.phone.configured(({ healthCard }) => healthCard === null, { what: 'no card on the lock screen' });
    await ayse.put(path, CARD);
    assert.equal((await zeynep.get(path)).showOnLockScreen, false);
  });

  onPhone('Works offline.', 'the card lies on the phone as a part of its configuration');
});
