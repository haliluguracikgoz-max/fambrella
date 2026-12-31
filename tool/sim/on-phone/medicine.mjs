// The finished app on a phone, with the real server: a reminder is answered in the notification, another one without
// internet, a third one that was marked elsewhere before, and Ayşe is told that Nermin has not marked hers.
//
//   bash tool/heavy.sh emulator bash -c 'source tool/phone.sh; bash tool/phone.sh start -timezone Europe/Istanbul &&
//     node tool/sim/on-phone/medicine.mjs <app-debug.apk>; bash tool/phone.sh stop'
//
// The app is a debug build with app/config/local.json: its server is port 8787 of this PC. PROOF_DIR says where the
// pictures go. Takes twelve minutes, because the first three reminders come at their real time. Only the half hour after
// which Ayşe hears about Nermin is skipped.

import { fileURLToPath } from 'node:url';
import { prescribe } from '../accept/stage.mjs';
import { Android, until } from '../lib/android.mjs';
import { Run } from '../lib/people.mjs';
import { startServer } from '../lib/server.mjs';
import { ms, sleep, timeOf } from '../lib/time.mjs';

const APP = 'online.fambrella.app';
const [apk] = process.argv.slice(2);
const phone = new Android({ app: APP, pictures: process.env.PROOF_DIR ?? fileURLToPath(new URL('../../../app/build/on-phone', import.meta.url)) });

const begun = Date.now();
let failed = 0;
const say = (text) => console.log(`${String(Math.round((Date.now() - begun) / 1000)).padStart(4)} s  ${text}`);
function result(what, good, more = '') {
  if (!good) failed++;
  say(`${good ? 'ok  ' : 'FAIL'} ${what}${more && `: ${more}`}`);
}

const server = await startServer({ purpose: 'medicine', fresh: true, port: 8787 });
const run = new Run({ api: server.api });
const { world } = run;
const now = () => timeOf(world.now(), world.zone);
const inMinutes = (count) => timeOf(world.now() + count * 60_000, world.zone);
const doseOf = async (person, med) => (await ayse.list(`/doses?memberId=${person.id}&from=${world.today()}&to=${world.today()}`)).find(({ medId }) => medId === med.id);
const tagOf = ({ memberId, dueAt }) => `dose:${memberId}:${Date.parse(dueAt)}`;
const lies = async (dose) => (await phone.notifications()).includes(tagOf(dose));

/** From an empty app to home. */
async function signIn({ email }) {
  await phone.sh(`cmd locale set-app-locales ${APP} --locales tr`);
  await phone.sh(`am start -W -n ${APP}/.MainActivity`);
  await phone.press('Başla', 60_000);
  const seen = (await run.dev.mail(email)).map(({ at }) => at);
  await phone.write(email);
  await phone.press('Kod gönder');
  const code = await run.dev.code(email, seen);
  await phone.shows('kod', 10_000);
  await phone.write(code);
  // The first minutes ask for permissions. She has given what she needs here already.
  for (let step = 0; step < 8 && !(await phone.shows('Menü', 4000)); step++) {
    for (const words of ['Aileme git', 'Şimdi değil']) {
      const button = await phone.find(words);
      if (button) {
        await phone.tap(button);
        break;
      }
    }
  }
  return phone.shows('Menü', 20_000);
}

/** Opens the notifications and touches a button of the one that names this medicine. */
async function pressInShade(med, button, name) {
  await phone.shade(true);
  const isThere = await phone.shows(med, 15_000);
  // Android draws only the first one in full.
  if (isThere && !(await phone.find(button))) await phone.press(med);
  await phone.picture(name);
  await phone.press(button);
}

let ayse;
let nermin;
try {
  await world.meet();
  ({ ayse, nermin } = await run.household({ ayse: 'owner', nermin: 'elder' }));
  await ayse.app.consent('health');
  await nermin.app.consent('health');
  // From here on her phone is the one on the table. The simulated one keeps only its screens, to look at the server.
  ayse.phone.dispose();

  await phone.sh('input keyevent WAKEUP; wm dismiss-keyguard; settings put system time_12_24 24; settings put global hide_error_dialogs 1');
  if (apk) {
    await phone.adb(['uninstall', APP]);
    say((await phone.adb(['install', '-r', '-d', apk], { timeout: 240_000 })).split('\n').at(-1));
  }
  for (const right of ['POST_NOTIFICATIONS', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']) {
    await phone.sh(`pm grant ${APP} android.permission.${right}`);
  }
  result('Ayşe is at home in the app', await signIn(ayse));
  await phone.picture('1-home');

  const [first, second] = [inMinutes(3), inMinutes(5)];
  const pressure = await prescribe(ayse, ayse, { times: [first] });
  const antibiotic = await prescribe(ayse, ayse, { name: 'Antibiyotik', dose: '1 kapsül', times: [second] });
  const nermins = await prescribe(ayse, nermin, { name: 'Kalsiyum', times: [first] });
  say(`it is ${now()}, due at ${first} and ${second}`);
  await phone.sh('input keyevent HOME');

  // With internet.
  const taken = await doseOf(ayse, pressure);
  result('the reminder comes', await until(() => lies(taken), ms('4 min')), now());
  result('… and not before its time', now() >= first);
  await pressInShade('Tansiyon ilacı', 'Aldım', '2-reminder');
  const answered = await until(async () => (await doseOf(ayse, pressure)).state === 'taken' && doseOf(ayse, pressure), 20_000);
  result('"Aldım" in the notification reaches the server', answered, answered?.at);
  result('… and the reminder is gone', await until(async () => !(await lies(taken)), 20_000));
  await phone.shade(false);

  // Without.
  await phone.internet(false);
  const alone = await doseOf(ayse, antibiotic);
  result('without internet the next one comes too', await until(() => lies(alone), ms('4 min')), now());
  const pressedAt = world.now();
  await pressInShade('Antibiyotik', 'Aldım', '3-without-internet');
  result('… and after "Aldım" it says that this is still to be sent', await phone.shows('Henüz gönderilmedi', 20_000) && !(await phone.find('Aldım')));
  await phone.picture('4-not-sent-yet');
  await phone.shade(false);
  await sleep(10_000);
  result('… the server knows nothing of it yet', (await doseOf(ayse, antibiotic)).state === 'due');
  await phone.internet(true);
  const late = await until(async () => (await doseOf(ayse, antibiotic)).state === 'taken' && doseOf(ayse, antibiotic), 90_000);
  result('back on the internet the answer arrives, with the time of the press', late && Math.abs(Date.parse(late.at) - pressedAt) < 30_000, late?.at);
  result('… and then it goes away by itself, and does not ring again', await until(async () => !(await lies(alone)), 20_000));

  // She has marked it on her tablet, and the phone, which cannot know that, asks her as well.
  const third = inMinutes(3);
  const vitamin = await prescribe(ayse, ayse, { name: 'Vitamin', times: [third] });
  const twice = await doseOf(ayse, vitamin);
  await sleep(15_000); // The phone needs a moment to hear of it.
  await phone.internet(false);
  result('a third one rings without internet', await until(() => lies(twice), ms('4 min')), now());
  await ayse.post(`/doses/${twice.id}`, { state: 'taken', at: new Date(world.now()).toISOString() });
  await sleep(2000);
  await pressInShade('Vitamin', 'Aldım', '5-pressed-twice');
  await phone.internet(true);
  result('… and says that it was marked before, and stays until it is read', await phone.shows('Bu dozu zaten alındı olarak işaretledin', 90_000));
  await phone.picture('6-taken-before');
  await sleep(6000);
  result('… also after six seconds', await phone.shows('Bu dozu zaten alındı olarak işaretledin', 2000));
  await phone.shade(false);

  // Nermin has not marked hers.
  const missed = await doseOf(nermin, nermins);
  await world.pass('31 min');
  result('half an hour later Ayşe is told about Nermin', await until(() => lies(missed), 90_000), now());
  await phone.shade(true);
  result('… in careful words', await phone.shows('Nermin ilacını almamış görünüyor'));
  await phone.picture('7-relative');
  await phone.press('Nermin ilacını almamış görünüyor');
  result('a tap leads to the medicine', await phone.shows('Kalsiyum', 30_000));
  await sleep(2000);
  await phone.picture('8-medicine');
  say(await phone.words());

  // She had only forgotten to mark it. While that page is open the phone says nothing, because the page does:
  // Android needs a second until it has gone.
  await phone.sh('input keyevent HOME');
  await sleep(5000);
  await nermin.post(`/doses/${missed.id}`, { state: 'taken', at: missed.dueAt });
  // One message for several medicines: the server waits a minute.
  await world.pass('65 s');
  await phone.shade(true);
  result('and when she marks it, the notification says so', await phone.shows('Nermin ilacını', 30_000) && !(await phone.find('Nermin ilacını almamış görünüyor')));
  await phone.picture('9-corrected');
  await phone.press('Nermin ilacını');
  result('… and so does the page behind it', await phone.shows('Kalsiyum', 30_000) && !(await phone.find('alınmamış görünüyor')));
  await phone.picture('10-taken');
} catch (error) {
  failed++;
  say(`FAIL ${error.stack}`);
  await phone.picture('failed');
} finally {
  await phone.internet(true);
  if (apk) await phone.adb(['uninstall', APP]);
  run.end();
  await server.stop();
}
say(failed ? `${failed} failed` : 'all of it is so');
process.exit(failed ? 1 : 0);
