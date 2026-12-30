import { expect, test } from 'vitest';
import { plus } from '../../core/time.ts';
import { createKit, type TestUser } from '../../testing/kit.ts';
import { stories } from '../sos/testing.ts';

const kit = await createKit();
const closed = await createKit({ env: { LICENCE_ALARMS: 'closed' } });
const { ctx, clock } = kit;
const { help, end } = stories(kit);

/** The clock of Istanbul is three hours ahead. */
const at = (day: string, time: string) => new Date(`${day}T${time}:00.000+03:00`);
const jumpTo = (when: Date) => clock.jump(`${(when.getTime() - clock.now().getTime()) / 1000}s`);
/** Hour by hour, as the clean-up runs. */
const until = async (when: Date) => {
  await ctx.cleanup.start();
  while (plus(clock.now(), '1h') < when) await clock.jump('1h');
  await jumpTo(when);
};
/** What they read in the app. */
const told = async (who: TestUser) => {
  const { items } = await who.get('/notifications');
  return items.filter(({ type }: { type: string }) => type === 'licence.ending').toReversed();
};
/** The phone is switched off, so that nothing but the licence happens in all these days. */
const enter = async (name: string, values: Parameters<typeof ctx.licence.set>[1]) => {
  const who = await kit.user(name, { licence: 'trial' });
  await ctx.licence.set(who.email, values);
  await who.phone.offline();
  return who;
};

test('two days before the end of the trial and on the last day, in the morning, once each', async () => {
  await jumpTo(at('2027-04-05', '18:30'));
  const selin = await enter('Selin', { trialStartedAt: clock.now() });
  await until(at('2027-04-10', '09:59'));
  expect(await told(selin)).toEqual([]);
  await until(at('2027-04-10', '11:01'));
  expect(await told(selin)).toMatchObject([{ title: 'Ücretsiz günlerin bitiyor: 12 Nisan Pazartesi 18:30' }]);
  await until(at('2027-04-12', '09:59'));
  expect(await told(selin)).toHaveLength(1);
  await until(at('2027-04-12', '18:29'));
  expect(await told(selin)).toHaveLength(2);
  const [first, last] = await told(selin);
  expect(first).toMatchObject({
    body: 'Sonra Fambrella bu telefonda kapanır. Ailen nerede olduğunu görmez, hatırlatmalar gelmez. SOS yine çalışır.',
    link: '/licence',
  });
  expect(last).toMatchObject({ title: first.title, body: first.body });
});

test('on the day before when the last day is over too early', async () => {
  await jumpTo(at('2027-05-03', '08:00'));
  const deniz = await enter('Deniz', { trialStartedAt: clock.now() });
  await until(at('2027-05-08', '11:01'));
  expect(await told(deniz)).toHaveLength(1);
  await until(at('2027-05-09', '11:01'));
  expect(await told(deniz)).toHaveLength(2);
  await until(at('2027-05-10', '07:59'));
  expect(await told(deniz)).toHaveLength(2);
});

test('of a subscription that somebody has stopped and of a single year, but not of what the store renews', async () => {
  await jumpTo(at('2027-06-01', '12:00'));
  const paidUntil = at('2027-06-04', '15:00');
  const trialStartedAt = plus(clock.now(), '-30d');
  const paid = {
    trialStartedAt,
    paidUntil,
    store: 'play',
    givesAccess: true,
    checkedAt: clock.now(),
  } as const;
  const can = await enter('Can', { ...paid, renews: false });
  const elif = await enter('Elif', { ...paid, renews: true });
  const zeynep = await enter('Zeynep', { trialStartedAt, yearsUntil: paidUntil });
  await until(at('2027-06-02', '11:01'));
  expect(await told(can)).toMatchObject([{ title: 'Aboneliğin bitiyor: 4 Haziran Cuma 15:00' }]);
  expect(await told(zeynep)).toMatchObject([{ title: 'Bir yılın doluyor: 4 Haziran Cuma 15:00' }]);
  // They think better of it.
  await ctx.licence.set(can.email, { renews: true });
  await until(at('2027-06-04', '14:59'));
  expect(await told(can)).toHaveLength(1);
  expect(await told(zeynep)).toHaveLength(2);
  expect(await told(elif)).toEqual([]);
});

test('not at night, and not in the middle of an alarm but after it', async () => {
  await jumpTo(at('2027-07-01', '21:00'));
  const { ayse, mehmet } = await kit.family({
    members: { ayse: { role: 'owner', licence: 'trial' }, mehmet: 'adult' },
  });
  await ctx.licence.set(ayse.email, { trialStartedAt: plus(at('2027-07-03', '21:00'), '-7d') });
  await ayse.phone.offline();
  await mehmet.phone.offline();
  await until(at('2027-07-02', '09:59'));
  expect(await told(ayse.user)).toEqual([]);

  await ayse.phone.online();
  const { id } = await help(ayse, { kind: 'silent' });
  await clock.advance('3h');
  expect(await told(ayse.user)).toEqual([]);
  await end(ayse, id);
  await clock.advance('1h');
  expect(await told(ayse.user)).toHaveLength(1);
});

test('says that not even an SOS works where that is so', async () => {
  const nermin = await closed.user('Nermin', { licence: 'trial' });
  await closed.ctx.cleanup.start();
  await closed.clock.jump('6d');
  await closed.clock.jump('3h');
  const { items } = await nermin.get('/notifications');
  expect(items[0].body).toContain('SOS çalışmaz.');
});
