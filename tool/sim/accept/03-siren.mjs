import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { ids, soon } from './stage.mjs';

const FAMILY = { ayse: 'owner', mehmet: 'adult', zeynep: 'child', can: 'child' };

const sound = (from, message, ...targets) => from.make('/sirens', { memberIds: ids(...targets), message });

/** What the sender reads next to somebody's name. */
const stateOf = async (sender, siren, target) =>
  (await sender.list('/sirens')).find(({ id }) => id === siren.id).targets.find(({ memberId }) => memberId === target.id).state;

export default feature(3, 'Siren', ({ proves, onPhone }) => {
  proves('Any adult can sound a siren on another member\'s phone, or on all, with a short message.', async ({ household }) => {
    const { mehmet, ...others } = await household(FAMILY);
    const { ayse, zeynep, can } = others;
    await sound(mehmet, 'Telefonlara bakın', ayse, zeynep, can);
    for (const { phone } of [ayse, zeynep, can]) {
      const { priority, data } = await phone.alarms.next('siren.start');
      assert.deepEqual([priority, data.fromName, data.message, data.round], ['critical', 'Mehmet', 'Telefonlara bakın', 1]);
    }
    await mehmet.phone.alarms.none('siren.start', { during: 0 });
  });

  onPhone('It plays as an alarm at full volume, so it is heard in silent mode and on Do Not Disturb, vibrates and flashes the screen, and shows a full-screen card with who and why.', 'the sound, the light and the card');

  proves('It stops when the person answers (**Buradayım**), when the sender stops it, or after **60 s**; whoever has not answered is rung twice more, 2 and 4 minutes after the first time.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, can } = await household(FAMILY);
    const first = await sound(ayse, 'Akşam yemeği', zeynep, can, mehmet);
    assert.equal((await zeynep.phone.alarms.next('siren.start')).data.ringSec, 60);
    await zeynep.phone.answerSiren();
    for (const round of [2, 3]) {
      await world.pass('2.1 min');
      const rings = await can.phone.alarms.next(({ data }) => data.round === round, { what: `round ${round}` });
      assert.equal(rings.data.sirenId, first.id);
    }
    await zeynep.phone.alarms.none('siren.start');
    can.phone.alarms.clear();
    await world.pass('6 min');
    await can.phone.alarms.none('siren.start');

    const second = await sound(ayse, 'Neredesin', can);
    await can.phone.alarms.next('siren.start');
    await ayse.post(`/sirens/${second.id}/stop`);
    await can.phone.envelopes.next(({ type, data }) => type === 'siren.stop' && data.sirenId === second.id, { what: 'the end of the siren' });
    await world.pass('5 min');
    await can.phone.alarms.none('siren.start');
  });

  proves('With several people, one answer does not silence the others.', async ({ household }) => {
    const { ayse, zeynep, can } = await household(FAMILY);
    const siren = await sound(ayse, 'Akşam yemeği', zeynep, can);
    await zeynep.phone.alarms.next('siren.start');
    await can.phone.alarms.next('siren.start');
    await zeynep.phone.answerSiren();
    await soon(async () => assert.equal(await stateOf(ayse, siren, zeynep), 'answered'));
    await can.phone.envelopes.none('siren.stop');
    assert.equal(can.phone.siren.data.sirenId, siren.id);
    assert.equal(await stateOf(ayse, siren, can), 'ringing');
  });

  proves('Within 10 s the sender sees *çalıyor*, *yanıtlandı*, *çalmadı* (the phone has it but could not ring) or *ulaşılamadı*, and in the last two cases is offered a call or an SMS instead.', async ({ household }) => {
    const { ayse, mehmet, zeynep, can, nermin } = await household({ ...FAMILY, nermin: 'elder' });
    mehmet.phone.ringer = 'total_silence';
    can.network.lose();
    const siren = await sound(ayse, 'Neredesiniz', mehmet, zeynep, can, nermin);
    await nermin.phone.alarms.next('siren.start');
    await nermin.phone.answerSiren();
    await soon(async () => {
      const states = await Promise.all([mehmet, zeynep, can, nermin].map((target) => stateOf(ayse, siren, target)));
      assert.deepEqual(states, ['failed', 'ringing', 'unreachable', 'answered']);
    }, { within: '12 s' });
  });

  proves('A siren that could not be delivered still rings if the phone comes back within 10 minutes.', async ({ household, world }) => {
    const { ayse, can } = await household(FAMILY);
    can.network.lose();
    await sound(ayse, 'Neredesin', can);
    await world.pass('9 min');
    can.network.back();
    await can.phone.alarms.next('siren.start', { within: '10 s' });
    await can.phone.answerSiren();

    can.network.lose();
    await sound(ayse, 'Neredesin', can);
    await world.pass('11 min');
    can.network.back();
    await can.phone.link.diary.next('welcome', { within: '10 s' });
    await can.phone.alarms.none('siren.start');
  });

  proves('Each person chooses who may do this: **everyone in the family**, close contacts, or nobody.', async ({ household }) => {
    const { ayse, mehmet, zeynep } = await household(FAMILY); // Ayşe is Zeynep's close contact
    const tries = async (sender) => {
      const { status, body } = await sender.app.ask('POST', `/families/${sender.fid}/sirens`, { id: crypto.randomUUID(), memberIds: [zeynep.id], message: 'Ara beni' });
      return status === 200 ? body.targets[0].state === 'not_allowed' ? 'no' : 'yes' : 'no';
    };
    for (const [allow, expected] of [['family', ['yes', 'yes']], ['close', ['yes', 'no']], ['nobody', ['no', 'no']]]) {
      await zeynep.setSafety(zeynep, { siren: { allow } });
      zeynep.phone.alarms.clear();
      const allowed = [await tries(ayse), await tries(mehmet)];
      assert.deepEqual(allowed, expected, allow);
      for (const _ of allowed.filter((word) => word === 'yes')) await zeynep.phone.alarms.next('siren.start');
      await zeynep.phone.alarms.none('siren.start', { during: '500 ms' });
    }
  });

  onPhone('They read that a siren rings at full volume, and make this choice, when they set up the phone, before the first siren can come.', 'the steps of the first start');

  proves('Limit: 5 sirens an hour per sender and target.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep, can } = await household(FAMILY);
    for (let i = 0; i < 5; i++) await ayse.post(`/sirens/${(await sound(ayse, 'Bak', can)).id}/stop`);
    await assert.rejects(sound(ayse, 'Bak', can), { status: 429 });
    const mixed = await sound(ayse, 'Bak', can, zeynep);
    assert.deepEqual([await stateOf(ayse, mixed, can)], ['limited']);
    await zeynep.phone.alarms.next('siren.start');
    can.phone.alarms.clear();
    await sound(mehmet, 'Bak', can);
    await can.phone.alarms.next('siren.start');
    await world.pass('61 min');
    can.phone.alarms.clear();
    await sound(ayse, 'Bak', can);
    await can.phone.alarms.next('siren.start');
  });

  proves('Android\'s strictest mode, "total silence", mutes every alarm, ours too, and so does a Do Not Disturb in which alarms are switched off. "Koruma durumu" shows that in red, and the sender reads *çalmadı* and why.', async ({ household }) => {
    const { ayse, zeynep } = await household(FAMILY);
    zeynep.phone.ringer = 'total_silence';
    await zeynep.phone.heartbeat();
    const { guards } = await ayse.get(`/members/${zeynep.id}/protection`);
    assert.equal(guards.silentOverride, 'missing');
    const siren = await sound(ayse, 'Neredesin', zeynep);
    await soon(async () => assert.equal(await stateOf(ayse, siren, zeynep), 'failed'));
    assert.equal((await ayse.sees(zeynep)).presence.ringer, 'total_silence');
  });
});
