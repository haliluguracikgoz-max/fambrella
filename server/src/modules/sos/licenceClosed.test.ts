import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { HOME, stories } from './testing.ts';

/**
 * The second choice of the owner: emergencies need a licence too (`LICENCE_ALARMS=closed`). What it means for whoever
 * was in the middle of one stands in `licence/closed.test.ts`.
 */
const kit = await createKit({ env: { LICENCE_ALARMS: 'closed' } });
const { clock, ctx } = kit;
const { alarms, end, help } = stories(kit);

/** Zeynep’s free days are over. */
const family = async () => {
  const all = await kit.family({
    members: { ayse: 'owner', zeynep: { role: 'adult', licence: 'trial' } },
  });
  await all.zeynep.phone.at(HOME);
  await clock.jump('8d');
  await all.zeynep.phone.beat();
  kit.clear();
  return all;
};

test('a call is refused each time the phone tries, and taken as soon as she has paid', async () => {
  const { ayse, zeynep } = await family();
  const call = {
    id: randomUUID(),
    kind: 'sos',
    at: clock.now().toISOString(),
    point: null,
    note: null,
    smsSentTo: [],
  };
  for (const _ of [1, 2, 3]) {
    await zeynep.phone.post('/sos', call).fails('licence_required');
    await clock.advance('1m');
  }
  await zeynep.phone.post('/sos', { ...call, id: randomUUID(), kind: 'silent' }).fails('licence_required');
  expect(ayse.phone.received).toEqual([]);
  expect(kit.events(ayse)).toEqual([]);

  await ctx.licence.grant(zeynep.email);
  await zeynep.phone.post('/sos', call);
  expect(alarms(ayse)).toHaveLength(1);
});

test('whoever has only relatives without a licence is told at once that nobody was called', async () => {
  const { ayse, zeynep } = await family();
  const { id, items } = await help(ayse);
  // With an empty list her phone does not wait: it writes the messages itself.
  expect(items).toMatchObject([{ id, responses: [] }]);
  const { sos } = await ayse.phone.get('/config');
  expect(sos.smsRecipients).toMatchObject([{ phone: '+90 555 000 00 02' }]);
  expect(zeynep.phone.received).toEqual([]);
  await zeynep.user.get(`/me/sos/${id}`).fails('licence_required');
  await zeynep.user.get('/me/sos').fails('licence_required');
  await zeynep.post(`/sos/${id}/respond`, { state: 'coming' }).fails('licence_required');
  await end(ayse, id);
});

test('nothing is said about who would hear a silent one, because nobody does', async () => {
  const { zeynep } = await family();
  await zeynep.get(`/members/${zeynep.id}/silent-sos`).fails('licence_required');
  await zeynep.get(`/members/${zeynep.id}/emergency-contacts`).fails('licence_required');
});
