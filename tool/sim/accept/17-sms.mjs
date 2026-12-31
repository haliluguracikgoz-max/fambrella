import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { shift } from '../lib/geo.mjs';
import { sleep } from '../lib/time.mjs';
import { AT, SELIN, ids, knows, same, soon, sosOf } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child' };

/** Zeynep's aunt Selin is her emergency contact from outside the family. */
async function withSelin({ household }) {
  const people = await household(FAMILY);
  const { zeynep } = people;
  await knows(zeynep, SELIN);
  await zeynep.phone.configured(({ sos }) => sos.smsRecipients.some(({ phone }) => phone === SELIN.phone), { what: 'the number of her aunt' });
  await zeynep.phone.goTo(AT.school);
  return people;
}

const numbers = ({ phone }) => phone.sms.map(({ to }) => to);

export default feature(17, 'SOS by SMS', ({ proves, onPhone }) => {
  proves('If the SOS cannot reach the server within **8 s**, the phone sends an SMS with name, time and a map link to the emergency contacts and family phone numbers stored on the phone, then keeps trying the internet too.', async (stage) => {
    const { ayse, mehmet, zeynep } = await withSelin(stage);
    zeynep.network.lose();
    const pressed = zeynep.phone.sos();
    await sleep('7 s');
    assert.deepEqual(numbers(zeynep), []);
    await sleep('1.5 s');
    same(numbers(zeynep), [ayse.number, mehmet.number, SELIN.phone]);
    assert.match(zeynep.phone.sms[0].text, /Zeynep.*maps.*40\.98309,29\.02721/);
    zeynep.network.back();
    await pressed;
    const { data } = await mehmet.phone.alarms.next('sos.start', { within: '15 s' });
    assert.equal(data.name, 'Zeynep');
    await soon(async () => {
      const { responses } = await sosOf(zeynep, data.sosId);
      assert.deepEqual(responses.map(({ sms }) => sms), [true, true]);
    });
  });

  proves('When there is nobody in the family the server could tell, the SMS goes out at once.', async ({ household }) => {
    const { ayse } = await household({ ayse: 'owner' });
    await knows(ayse, SELIN);
    await ayse.phone.configured(({ sos }) => sos.smsRecipients.length === 1, { what: 'the number' });
    const began = Date.now();
    await ayse.phone.sos();
    assert.deepEqual(numbers(ayse), [SELIN.phone]);
    assert.ok(Date.now() - began < 5000);
  });

  onPhone('The person sees which messages were sent.', 'the screen of the SOS');

  proves('The same for a crash.', async (stage) => {
    const { zeynep } = await withSelin(stage);
    zeynep.network.lose();
    await zeynep.phone.sos({ kind: 'crash' });
    assert.equal(numbers(zeynep).length, 3);
  });

  onPhone('Without the permission to send SMS, or in a build without it, the finished message opens and needs one tap, but never during a silent SOS, when nothing may appear on the screen.', 'the messages app');
  onPhone('SMS are sent for nothing else, never to invite, remind or locate.', 'only the phone sends them, the server cannot');

  proves('For a silent SOS the SMS goes only to those who were chosen for it (15), and as long as the server could say who is near, not to them, because an SMS rings and shows the name.', async (stage) => {
    const { world } = stage;
    const { mehmet, zeynep } = await withSelin(stage);
    await zeynep.put(`/members/${zeynep.id}/silent-sos`, { to: ids(mehmet), contacts: 'all' });
    await zeynep.phone.configured(({ sos }) => sos.silentSmsRecipients.length === 2, { what: 'the choice' });
    zeynep.network.lose();
    await zeynep.phone.sos({ kind: 'silent' });
    same(numbers(zeynep), [mehmet.number, SELIN.phone]);
    zeynep.network.back();
    await mehmet.phone.envelopes.next('sos.start', { within: '15 s' });
    await zeynep.phone.safe();
    await mehmet.phone.envelopes.next('sos.end', { within: '15 s' });
    zeynep.phone.sms = [];

    // He has come home, where the danger may be too.
    await mehmet.phone.goTo(shift(AT.school, 100, 60));
    await zeynep.phone.sos({ kind: 'silent' });
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.quiet.includes(mehmet.id), { within: '15 s', what: 'that Mehmet is near' });
    await world.pass('3.5 min', { step: '30 s' });
    assert.deepEqual(numbers(zeynep), [SELIN.phone]);
  });

  proves('It also works the other way round: a family member whose phone does not ring within **20 s** gets the SOS as an SMS from the phone in danger.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep } = await withSelin(stage);
    mehmet.network.lose();
    await zeynep.phone.sos();
    await ayse.phone.alarms.next('sos.start');
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.unreached.some(({ memberId }) => memberId === mehmet.id), { within: '15 s', what: 'that Mehmet cannot be reached' });
    await world.pass('21 s');
    assert.deepEqual(numbers(zeynep), [mehmet.number]);
  });

  proves('If nobody\'s phone rings by then, or nobody has reacted after **3 min**, the emergency contacts get it too.', async (stage) => {
    const { world } = stage;
    const { ayse, mehmet, zeynep } = await withSelin(stage);
    for (const { phone } of [ayse, mehmet]) phone.ringer = 'total_silence';
    await zeynep.phone.sos();
    await zeynep.phone.envelopes.next('sos.reach', { within: '15 s' });
    await world.pass('21 s');
    same(numbers(zeynep), [ayse.number, mehmet.number, SELIN.phone], 'nobody\'s phone rang');
    await zeynep.phone.safe();
    zeynep.phone.sms = [];

    for (const { phone } of [ayse, mehmet]) phone.ringer = 'normal';
    await zeynep.phone.sos();
    for (const { phone } of [ayse, mehmet]) await phone.alarms.next('sos.start');
    await zeynep.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.reached.length === 2, { within: '15 s', what: 'that both phones ring' });
    await world.pass('2.5 min', { step: '30 s' });
    assert.deepEqual(numbers(zeynep), []);
    await world.pass('40 s');
    same(numbers(zeynep), [ayse.number, mehmet.number, SELIN.phone], 'nobody has reacted');
  });

  onPhone('When no SMS can go out either, the screen says plainly that nobody knows yet and offers the emergency number.', 'the screen of the SOS');
});
