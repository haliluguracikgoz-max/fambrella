// A family whose server loses its database and goes on with a dump of it. `server/scripts/image.sh` makes the dump and puts
// it back as anybody would do it by hand, and calls this in between:
//
//   node tool/sim/restored.mjs before http://localhost:8787 people.json   a family moves in
//   node tool/sim/restored.mjs since  http://localhost:8787 people.json   after the dump somebody deletes their account
//   node tool/sim/restored.mjs after  http://localhost:8787 people.json   it is still a family, without the one who had gone

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { CAST, Run } from './lib/people.mjs';

const [when, api, file] = process.argv.slice(2);
const run = new Run({ api });
await run.world.meet();

/** With the same address on a new phone. */
async function comesBack(key, email) {
  const person = run.person({ ...CAST[key], email });
  await person.signIn();
  const [membership] = (await person.app.get('/me')).memberships;
  return Object.assign(person, { fid: membership?.family.id ?? null, id: membership?.memberId ?? null });
}

const steps = {
  async before() {
    const people = await run.household({ ayse: 'owner', mehmet: 'adult', can: 'child', kemal: 'elder' }, { fresh: true });
    await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(people).map(([key, { email }]) => [key, email]))));
    return 'a family of four has moved in';
  },

  async since(emails) {
    const kemal = await comesBack('kemal', emails.kemal);
    await kemal.app.delete('/me', { confirm: true });
    return 'Kemal has deleted his account';
  },

  async after(emails) {
    const [ayse, mehmet, can] = await Promise.all(['ayse', 'mehmet', 'can'].map((key) => comesBack(key, emails[key])));
    const { members } = await ayse.get();
    assert.deepEqual(members.filter(({ status }) => status === 'active').map(({ displayName }) => displayName), ['Ayşe', 'Mehmet', 'Can']);
    assert.equal(await ayse.locates(can), undefined, 'nobody sees anybody before they have chosen it anew');
    assert.equal((await comesBack('kemal', emails.kemal)).fid, null, 'his account is a new one');

    const { id } = await can.phone.sos();
    for (const { phone } of [ayse, mehmet]) await phone.alarms.next(({ type, data }) => type === 'sos.start' && data.sosId === id, { within: '10 s' });
    await can.phone.envelopes.next(({ type, data }) => type === 'sos.reach' && data.reached.length === 2, { within: '20 s', what: 'who has heard it' });
    await can.phone.safe();
    return 'they have signed in again, he is gone, and an SOS reaches everybody';
  },
};

try {
  console.log(await steps[when](when === 'before' ? {} : JSON.parse(await readFile(file, 'utf8'))));
  await run.settled();
} finally {
  run.end();
}
process.exit();
