import assert from 'node:assert/strict';
import { feature } from '../lib/accept.mjs';
import { AT, near } from './stage.mjs';

export default feature(14, 'Car crash detection', ({ proves, onPhone }) => {
  onPhone('On only while driving. A strong impact followed by a sudden stop opens a full-screen **30 s** countdown with siren: "İyiyim" or "Yardım çağır".', 'the sensors and the countdown');

  proves('No answer starts an SOS of kind *crash*, with SMS if there is no internet.', async ({ household }) => {
    const { ayse, mehmet } = await household({ ayse: 'owner', mehmet: 'adult' });
    await mehmet.phone.goTo(AT.karakoy, { motion: 'vehicle' });
    await mehmet.phone.sos({ kind: 'crash' });
    const { data } = await ayse.phone.alarms.next('sos.start');
    assert.deepEqual([data.kind, data.name], ['crash', 'Mehmet']);
    near(data.point, AT.karakoy);
    await mehmet.phone.safe();

    mehmet.network.lose();
    await mehmet.phone.sos({ kind: 'crash' });
    assert.deepEqual(mehmet.phone.sms.map(({ to }) => to), [ayse.number]);
  });

  proves('Off by default, explained honestly: it can miss a crash and can be wrong.', async ({ household }) => {
    const { ayse } = await household({ ayse: 'owner' });
    assert.deepEqual(ayse.phone.config.crash, { enabled: false, sensitivity: 'normal', countdownSec: 30 });
    await ayse.setSafety(ayse, { crash: { enabled: true, sensitivity: 'high' } });
    await ayse.phone.configured(({ crash }) => crash.enabled && crash.sensitivity === 'high', { what: 'the switched on detection' });
  });
});
