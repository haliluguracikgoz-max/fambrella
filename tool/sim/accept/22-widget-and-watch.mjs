import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { file } from '../lib/app.mjs';
import { AT, PLACES, ids, prescribe } from './stage.mjs';

/** A picture of one pixel. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export default feature(22, 'Widget and watch', ({ proves, onPhone, also }) => {
  proves('Home-screen widgets: a small SOS, and a wide one with the family (avatar, place, age of the position) plus **İyiyim** and **SOS**.', async ({ household, world }) => {
    const { ayse, mehmet, zeynep } = await household({ ayse: 'owner', mehmet: 'adult', zeynep: 'child' });
    await ayse.make('/places', PLACES.school);
    await zeynep.app.put('/me/photo', file(PIXEL));
    await zeynep.share(mehmet, 'approximate');
    await zeynep.phone.goTo(AT.school);
    await world.pass('15 min'); // when only place, battery or age changed, the phone sees it with its next sign of life
    const inWidget = async ({ phone }) => {
      const { summary } = await phone.configured(({ summary: { members } }) => members.some(({ name }) => name === 'Zeynep'));
      return summary.members.find(({ memberId }) => memberId === zeynep.id);
    };
    await ayse.phone.configured(({ summary }) => summary.members.some(({ placeName }) => placeName === 'Okul'), { what: 'the place in the widget' });
    const seen = await inWidget(ayse);
    assert.deepEqual([seen.name, seen.state, seen.placeName, seen.phone], ['Zeynep', 'ok', 'Okul', zeynep.number]);
    assert.ok(seen.since && seen.lastSeenAt && Number.isInteger(seen.colorIndex));
    assert.equal((await inWidget(mehmet)).placeName, null);

    const picture = await ayse.network.request(seen.photoUrl, { headers: { authorization: `Device ${ayse.phone.token}` } });
    assert.deepEqual([picture.status, picture.headers.get('content-type')], [200, 'image/png']);
  });

  onPhone('Watch app (Wear OS): SOS by holding, silent SOS, İyiyim, answering "Nasılsın?", the family list, siren and alerts on the wrist, a tile and a complication.', 'the watch');

  also('What the watch and the widget send through the phone works without the app: asking, answering, "İyiyim", the next dose', async ({ household, world }) => {
    const { ayse, zeynep } = await household({ ayse: 'owner', zeynep: 'child' });
    await zeynep.app.consent('health');
    await world.until('08:30');
    await prescribe(zeynep, zeynep, { name: 'Ventolin' });
    const [{ toId, fromIds }] = await ayse.phone.askHowAreYou(zeynep.id);
    assert.deepEqual([toId, fromIds], [zeynep.id, ids(ayse)]);
    const { summary } = await zeynep.phone.configured(({ summary: { question } }) => question, { what: 'the question' });
    assert.deepEqual([summary.question.fromMemberId, summary.question.fromName], [ayse.id, 'Ayşe']);
    await zeynep.phone.ok();
    await ayse.hears('checkin', 'Zeynep');

    const { summary: { nextDose } } = await zeynep.phone.configured((config) => config.summary.nextDose, { what: 'the next dose' });
    assert.match(nextDose.title, /Ventolin/);
    await zeynep.phone.deliver('POST', '/device/actions', { token: nextDose.takenToken, at: zeynep.phone.iso() });
    const [dose] = await zeynep.list(`/doses?memberId=${zeynep.id}&from=${world.today()}&to=${world.today()}`);
    assert.equal(dose.state, 'taken');
  });
});
