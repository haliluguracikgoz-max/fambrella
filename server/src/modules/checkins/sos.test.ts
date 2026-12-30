import { describe, expect, test } from 'vitest';
import { createKit, type TestMember } from '../../testing/kit.ts';
import { sosIdOf } from './emergency.ts';
import { stories } from './testing.ts';

const kit = await createKit();
const { ask, at, feed, home, last, leave, meant, newDay, family, open, reads, safe, sos, token } =
  stories(kit);

const events = (who: TestMember) => kit.events(who, 'checkin.changed').length;
const cancelled = (who: TestMember, tag: string) =>
  who.phone.received.some((one) => one.type === 'cancel' && one.data.tag === tag);

test('the SOS that a phone starts by itself has the id of the button', () => {
  // The values of `docs/api/device.md`. The phones calculate the same.
  expect(sosIdOf('help-checkin-1')).toBe('708c72d2-29aa-8f73-bd5a-0bb46451b1d9');
  expect(sosIdOf('abc.def_GHI-123')).toBe('82169f14-3095-86d6-89cb-2c5ba71b35f7');
});

describe('"Yardım lazım" and an SOS are one emergency', () => {
  test('the phone heard no answer and started the SOS: the button that arrives later alarms nobody again', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    const help = token(last(nermin), 'help');
    await sos(nermin, 'sos', sosIdOf(help));
    kit.clear();

    expect(await nermin.phone.post('/actions', { token: help, at: kit.clock.now() })).toMatchObject({
      ok: true,
    });
    await kit.clock.advance('1m');
    expect([...kit.pushes(ayse), ...kit.pushes(kemal)]).toEqual([]);
  });

  test('also when that SOS is over already', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    const help = token(last(nermin), 'help');
    const sosId = await sos(nermin, 'sos', sosIdOf(help));
    await kit.clock.advance('10m');
    await safe(nermin, sosId);
    kit.clear();

    await nermin.phone.post('/actions', { token: help, at: at('09:00') });
    await kit.clock.advance('1m');
    expect([...kit.pushes(ayse), ...kit.pushes(kemal)]).toEqual([]);
  });

  test('an SOS takes over an open question and an open call for help, without a word', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    ayse.phone.canRing = false;
    kemal.phone.canRing = false;
    const { id } = await ask(ayse, nermin);
    await nermin.phone.press(last(nermin), 'help');
    await kit.clock.advance('10s');
    kit.clear();

    await sos(nermin);
    await kit.clock.advance('1h');

    // No wider circle after twenty seconds: the SOS has told everybody.
    expect([ayse, mehmet, kemal].flatMap((one) => kit.pushes(one))).toEqual([]);
    for (const one of [ayse, kemal]) expect(cancelled(one, `checkin:${id}:help:1`)).toBe(true);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({ state: 'help', endedBy: 'sos' });
  });

  test('whoever asks somebody in danger is sent to the SOS', async () => {
    const { ayse, nermin } = await home();
    const sosId = await sos(nermin);
    const problem = await ayse.post('/checkins', { memberIds: [nermin.id] }).fails('conflict');
    expect(problem).toMatchObject({
      message: 'Nermin yardım istiyor. Sormak yerine SOS sayfasını aç.',
      details: { sosId },
    });
  });
});

describe('a silent SOS', () => {
  /** Kemal, her close contact, is the danger: she has left him out. */
  async function inDanger() {
    const people = await home();
    await meant(people.nermin, [people.ayse, people.mehmet, people.can]);
    return people;
  }

  test('whoever gets it sees the takeover, whoever is left out sees nothing change', async () => {
    const { ayse, mehmet, nermin, kemal } = await inDanger();
    const { id } = await ask(kemal, nermin);
    await ask(ayse, nermin);
    await kit.clock.advance('6m');
    kit.clear();

    await sos(nermin, 'silent');

    // Ayşe knows: for her the SOS has taken over.
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({
      state: 'help',
      endedBy: 'sos',
      nextStepAt: null,
    });
    expect(await open(ayse)).toEqual([]);
    // For Kemal the question goes on, step by step, as with any phone that has lost its connection.
    expect(await kemal.get(`/checkins/${id}`)).toMatchObject({
      state: 'open',
      step: 2,
      reachable: false,
      nextStepAt: at('09:10'),
    });
    await kit.clock.advance('4m');
    const why = 'Telefonu kapalı ya da internetsiz olabilir.';
    expect(reads(kemal)).toEqual([
      `Nermin: telefonuna ulaşılamıyor | “Nasılsın?” sorusuna 10 dakikadır yanıt yok. ${why}`,
    ]);
    await kit.clock.advance('10m');
    expect(reads(kemal).slice(1)).toEqual([
      `Nermin: telefonuna hâlâ ulaşılamıyor | “Nasılsın?” sorusuna 20 dakikadır yanıt yok. ${why}`,
    ]);
    expect(await kemal.get(`/checkins/${id}`)).toMatchObject({ state: 'open', step: 4 });
    expect([ayse, mehmet].flatMap((one) => kit.pushes(one))).toEqual([]);
    // And in what he can see nobody is missing who would otherwise have been told.
    const { told } = await kemal.get(`/checkins/${id}`);
    expect(told.map((one: { memberId: string }) => one.memberId)).toContain(ayse.id);
    // Her own phone shows no trace either: somebody else may be holding it.
    expect(await nermin.get(`/checkins/${id}`)).toMatchObject({ state: 'open' });
  });

  test('"Yardım lazım" that was open goes on for whoever is left out', async () => {
    const { ayse, mehmet, nermin, kemal, can } = await inDanger();
    kemal.phone.canRing = false;
    await ask(kemal, nermin);
    const { id } = (await open(kemal))[0];
    await nermin.phone.press(last(nermin), 'help');
    await kit.clock.advance('10s');
    kit.clear();

    await sos(nermin, 'silent');

    // Neither the message goes from his phone nor does the open page hear of a change.
    expect(cancelled(kemal, `checkin:${id}:help:1`)).toBe(false);
    expect(events(kemal)).toBe(0);
    const seen = await kemal.get(`/checkins/${id}`);
    expect(seen).toMatchObject({ state: 'help', endedBy: 'answer' });

    // Nobody could be reached, so now the family would be told. He sees that it was, and those who know of the SOS
    // hear nothing more.
    await kit.clock.advance('30s');
    expect(await kemal.get(`/checkins/${id}`)).toMatchObject({ state: 'help', endedBy: 'answer' });
    expect([ayse, mehmet, can].flatMap((one) => kit.pushes(one, 'checkin.help'))).toEqual([]);
  });

  test('a question of somebody who is left out finds a phone that has just lost its connection', async () => {
    const { nermin, kemal, ayse } = await inDanger();
    await nermin.phone.beat();
    await sos(nermin, 'silent');
    // "Cannot be reached" a moment after her last sign of life would be possible in no other case.
    expect(await ask(kemal, nermin)).toMatchObject({ state: 'open', reachable: true });
    await kit.clock.advance('1m');
    expect((await open(kemal))[0]).toMatchObject({ state: 'open', reachable: true });
    await kit.clock.advance('1m');
    expect((await open(kemal))[0]).toMatchObject({ state: 'open', reachable: false });
    const problem = await ayse.post('/checkins', { memberIds: [nermin.id] }).fails('conflict');
    expect(problem.message).toBe('Nermin sessizce yardım istiyor. Arama, mesaj atma, soru da sorma.');
  });

  test('an "İyiyim" from her phone is no all-clear for those who know, and as always for the others', async () => {
    const { ayse, mehmet, nermin, kemal } = await inDanger();
    const { id } = await ask(kemal, nermin);
    await sos(nermin, 'silent');
    kit.clear();

    // He makes her press it, or presses it himself.
    await nermin.phone.post('/ok', { at: kit.clock.now() });

    expect(reads(kemal)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect(await kemal.get(`/checkins/${id}`)).toMatchObject({ state: 'ok' });
    expect([ayse, mehmet].flatMap((one) => kit.pushes(one))).toEqual([]);
    expect(await feed(ayse, 'checkin.ok')).toEqual([]);
  });
});

describe('words that follow an "İyiyim"', () => {
  test('are no all-clear for those who know of an SOS that has begun since', async () => {
    const { ayse, nermin, kemal, mehmet, can } = await home();
    await meant(nermin, [ayse, mehmet, can]);
    const { id } = await ask(kemal, nermin);
    await ask(ayse, nermin);
    await nermin.post(`/checkins/${id}/answer`, { answer: 'ok' });
    await sos(nermin, 'silent');
    await kit.clock.advance('1m');
    kit.clear();

    const words = { answer: 'ok', note: 'Her şey yolunda' };
    expect(await nermin.post(`/checkins/${id}/answer`, words)).toMatchObject({ answerNote: words.note });

    expect(kit.pushes(ayse)).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({ endedBy: 'sos', answerNote: null });
    expect(await feed(ayse, 'checkin.ok')).toMatchObject([{ data: { note: null } }]);
    // Kemal was left out. He reads them as always, because anything else would be a trace.
    expect(reads(kemal)).toEqual(['Nermin iyi | “Her şey yolunda”']);
    expect(await kemal.get(`/checkins/${id}`)).toMatchObject({ state: 'ok', answerNote: words.note });
  });
});

describe('a late trip', () => {
  const trip = ({ familyId, id: memberId }: TestMember, followers: TestMember[], tripId: string) => ({
    tripId,
    familyId,
    memberId,
    followerIds: followers.map((one) => one.id),
    destName: 'Ev',
  });
  const late = async (who: TestMember, followers: TestMember[], tripId: string) => {
    await kit.ctx.bus.emit('trip.late', { ...trip(who, followers, tripId), dueAt: kit.clock.now() });
    await kit.settle();
  };
  const arrives = async (who: TestMember, followers: TestMember[], tripId: string) => {
    await kit.ctx.bus.emit('trip.arrived', { ...trip(who, followers, tripId), at: kit.clock.now() });
    await kit.settle();
  };
  const TRIP = '5a1f0000-0000-4000-8000-000000000001';

  async function onTheWay() {
    await newDay();
    const people = await family({
      members: { ayse: 'owner', mehmet: 'adult', zeynep: 'adult', kemal: 'elder' },
    });
    const asked: unknown[] = [];
    kit.ctx.bus.on('checkin.asked', (event) => void asked.push(event));
    return { ...people, asked };
  }

  test('the traveller is asked, the followers can see it, and they are the first to hear', async () => {
    const { ayse, mehmet, zeynep, kemal, asked } = await onTheWay();

    await late(zeynep, [mehmet], TRIP);

    expect(reads(zeynep)).toEqual(['İyi misin? | Varış saatin geçti, merak ettik']);
    const [question] = await open(mehmet);
    expect(question).toMatchObject({ kind: 'trip_late', fromIds: [], step: 1, firstIds: [mehmet.id] });
    expect(asked).toEqual([
      { checkinId: question.id, familyId: zeynep.familyId, memberId: zeynep.id, tripId: TRIP },
    ]);
    // Seeing it is not being alarmed.
    expect([ayse, mehmet, kemal].flatMap((one) => kit.pushes(one))).toEqual([]);
    expect(await open(ayse)).toEqual([]);
    await ayse.get(`/checkins/${question.id}`).fails('not_found');

    await kit.clock.advance('10m');
    expect(reads(mehmet)).toEqual([
      'Zeynep yanıt vermiyor | Varış saati geçti, “İyi misin?” sorusuna da yanıt yok.',
    ]);
    expect([ayse, kemal].flatMap((one) => kit.pushes(one))).toEqual([]);
    await kit.clock.advance('10m');
    // Who follows the trip stays between the traveller and them.
    expect(reads(ayse)).toEqual([
      'Zeynep hâlâ yanıt vermiyor | “İyi misin?” sorusuna 20 dakikadır yanıt yok.',
    ]);
    expect(await ayse.get(`/checkins/${question.id}`)).toMatchObject({ firstIds: [] });
  });

  test('arriving ends it, and using the phone does not', async () => {
    const { mehmet, zeynep } = await onTheWay();
    await late(zeynep, [mehmet], TRIP);
    await kit.clock.advance('10m');
    kit.clear();
    await zeynep.phone.post('/activity', { at: kit.clock.now(), kind: 'unlock' });
    expect(await open(mehmet)).toHaveLength(1);

    await arrives(zeynep, [mehmet], TRIP);

    expect(reads(mehmet)).toEqual(['Zeynep vardı | Soru kendiliğinden kapandı.']);
    expect(await open(mehmet)).toEqual([]);
  });

  test('a follower who has talked to the traveller can close it', async () => {
    const { mehmet, zeynep, kemal } = await onTheWay();
    await late(zeynep, [mehmet], TRIP);
    const [{ id }] = await open(mehmet);
    await kemal.post(`/checkins/${id}/settle`).fails('not_found');
    expect(await mehmet.post(`/checkins/${id}/settle`)).toMatchObject({ state: 'cancelled' });
    expect(await feed(kemal, 'checkin.settled')).toHaveLength(1);
  });

  test('somebody asks already: then it is about the trip as well', async () => {
    const { ayse, mehmet, zeynep, asked } = await onTheWay();
    const { id } = await ask(ayse, zeynep);
    await late(zeynep, [mehmet], TRIP);

    expect(asked).toMatchObject([{ checkinId: id, tripId: TRIP }]);
    expect(kit.pushes(zeynep, 'checkin.ask')).toHaveLength(1);
    expect(await open(mehmet)).toMatchObject([{ id, kind: 'ask', fromIds: [ayse.id] }]);
    // Ayşe wants to hear it from her, so arriving is not enough for her.
    await arrives(zeynep, [mehmet], TRIP);
    expect(await open(ayse)).toMatchObject([{ id, state: 'open' }]);
    expect(await open(mehmet)).toEqual([]);
  });

  test('a follower who has left the family hears nothing, and the close contacts do', async () => {
    const { ayse, mehmet, zeynep } = await onTheWay();
    await late(zeynep, [mehmet], TRIP);
    await leave(mehmet);
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);
    expect(kit.pushes(ayse)).toHaveLength(1);
  });
});
