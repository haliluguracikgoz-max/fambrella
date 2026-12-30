import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { notifications } from '../../db/schema/index.ts';
import { createKit } from '../../testing/kit.ts';
import { stories } from './testing.ts';

const kit = await createKit();
const { ask, at, block, family, feed, home, last, leave, newDay, open, reads, set, tablet, token } =
  stories(kit);

describe('asking', () => {
  test('the phone shows who asks, with two answers, and whoever asked sees that it arrived', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();

    const question = await ask(ayse, nermin, 'Evde misin?');

    expect(kit.pushes(nermin)).toMatchObject([
      {
        type: 'checkin.ask',
        title: 'Nasılsın?',
        body: 'Ayşe soruyor: “Evde misin?”',
        priority: 'high',
        memberId: ayse.id,
        notify: {
          channel: 'checkin',
          tag: `checkin:${question.id}`,
          link: `/checkins/${question.id}`,
          face: { name: 'Ayşe' },
          actions: [
            { id: 'ok', label: 'İyiyim', kind: 'server' },
            { id: 'help', label: 'Yardım lazım', kind: 'server' },
          ],
        },
        data: { checkinId: question.id, level: 1 },
      },
    ]);
    expect(await open(ayse)).toEqual([
      {
        id: question.id,
        kind: 'ask',
        fromIds: [ayse.id],
        toId: nermin.id,
        note: 'Evde misin?',
        noteFromId: ayse.id,
        askedAt: at('09:00'),
        quietSince: null,
        shownAt: at('09:00'),
        reachable: true,
        step: 1,
        loud: true,
        steps: [at('09:00'), at('09:05'), at('09:10'), at('09:20')],
        nextStepAt: at('09:05'),
        firstIds: [kemal.id],
        told: [],
        state: 'open',
        endedBy: null,
        endedAt: null,
        answeredAt: null,
        answerNote: null,
        closedBy: null,
      },
    ]);
    const event = expect.objectContaining({ data: { id: question.id, memberId: nermin.id } });
    expect(kit.events(ayse, 'checkin.changed')).toContainEqual(event);
    expect(kit.events(nermin, 'checkin.changed')).toContainEqual(event);
    // Nobody else knows of it.
    expect(kit.events(mehmet, 'checkin.changed')).toEqual([]);
    expect(await open(mehmet)).toEqual([]);
    await mehmet.get(`/checkins/${question.id}`).fails('not_found');
  });

  test('one request asks several people, each of them once', async () => {
    const { ayse, nermin, can } = await home();
    const body = { id: randomUUID(), memberIds: [nermin.id, can.id, nermin.id] };

    const { items } = await ayse.post('/checkins', body);
    const again = await ayse.post('/checkins', body);

    const asked = (list: { id: string; toId: string }[]) => list.map(({ id, toId }) => id + toId).sort();
    expect(items.map((item: { toId: string }) => item.toId).sort()).toEqual([nermin.id, can.id].sort());
    expect(asked(again.items)).toEqual(asked(items));
    expect(kit.pushes(nermin)).toHaveLength(1);
    expect(kit.pushes(can)).toHaveLength(1);
  });

  test('several people who ask the same person become one question', async () => {
    const { ayse, nermin, mehmet, kemal } = await home();

    const first = await ask(ayse, nermin);
    await kit.clock.advance('1m');
    const second = await ask(mehmet, nermin, 'Merak ettim');
    await kit.clock.advance('1m');
    await ask(kemal, nermin);

    expect(second.id).toBe(first.id);
    expect(reads(nermin)).toEqual([
      'Nasılsın? | Ayşe soruyor',
      'Nasılsın? | Ayşe ve Mehmet soruyor',
      'Nasılsın? | Ayşe ve 2 kişi daha soruyor',
    ]);
    // On her phone the newest replaces the others, and the time goes on from the first one.
    expect(new Set(kit.pushes(nermin).map((push) => push.notify?.tag)).size).toBe(1);
    expect((await open(ayse))[0]).toMatchObject({
      fromIds: [ayse.id, mehmet.id, kemal.id],
      note: 'Merak ettim',
      noteFromId: mehmet.id,
      askedAt: at('09:00'),
      nextStepAt: at('09:05'),
    });
    await nermin.phone.press(last(nermin), 'ok');
    for (const asker of [ayse, mehmet, kemal]) expect(reads(asker)).toEqual(['Nermin iyi | “İyiyim” dedi']);
  });

  test('two who ask at the very same moment too', async () => {
    const { ayse, nermin, mehmet } = await home();

    const [a, b] = await Promise.all([ask(ayse, nermin), ask(mehmet, nermin)]);

    expect(a.id).toBe(b.id);
    expect((await open(nermin))[0].fromIds.sort()).toEqual([ayse.id, mehmet.id].sort());
  });

  test('only people of the family can be asked, and not oneself', async () => {
    const { ayse, nermin } = await home();
    const { elif } = await family({ name: 'Demir', members: { elif: 'owner' } });

    await ayse.post('/checkins', { memberIds: [ayse.id] }).fails('invalid_request');
    await ayse.post('/checkins', { memberIds: [] }).fails('invalid_request');
    await ayse.post('/checkins', { memberIds: [nermin.id, elif.id] }).fails('not_found');
    const ours = `/families/${ayse.familyId}/checkins`;
    await elif.user.post(ours, { memberIds: [nermin.id] }).fails('not_found');
    expect(kit.pushes(nermin)).toEqual([]);
  });

  test('three times within an hour, then it is enough', async () => {
    const { ayse, nermin, mehmet, can } = await home();
    for (let i = 0; i < 3; i += 1) {
      await ask(ayse, nermin);
      await kit.clock.advance('1m');
      await nermin.phone.press(last(nermin), 'ok');
    }
    kit.clear();

    const problem = await ayse.post('/checkins', { memberIds: [nermin.id] }).fails('rate_limited');

    expect(problem.message).toBe('Nermin için son bir saatte üç kez sordun. Biraz bekle ya da ara.');
    expect(problem.details).toEqual({ retryAfterSec: 57 * 60 });
    expect(kit.pushes(nermin)).toEqual([]);
    // It counts only between the two of them, and whoever can be asked is asked.
    const { items } = await ayse.post('/checkins', { memberIds: [nermin.id, can.id] });
    expect(items.map((item: { toId: string }) => item.toId)).toEqual([can.id]);
    await ask(mehmet, nermin);
    await kit.clock.advance('57m');
    await ask(ayse, nermin);
  });

  test('a limited account cannot ask, but it is asked and answers', async () => {
    const { ayse, mehmet, nermin } = await home();
    await kit.ctx.accounts.suspend(mehmet.userId);

    const body = { id: randomUUID(), memberIds: [nermin.id] };
    const { message } = await mehmet.post('/checkins', body).fails('forbidden');
    expect(message).toContain('Bir bildirim yüzünden hesabını kısıtladık');
    await mehmet.phone.post('/checkins', body).fails('forbidden');
    expect(kit.pushes(nermin)).toEqual([]);

    const { id } = await ask(ayse, mehmet);
    expect(await mehmet.post(`/checkins/${id}/answer`, { answer: 'ok' })).toMatchObject({ state: 'ok' });
    await mehmet.post('/ok', {});
    expect(reads(nermin)).toEqual(['Mehmet iyi | “İyiyim” dedi']);
  });

  test('the words of somebody they have blocked are not shown, the question is', async () => {
    const { ayse, nermin, mehmet } = await home();
    await block(nermin, mehmet);

    await ask(mehmet, nermin, 'Neden yazmıyorsun?');

    expect(reads(nermin)).toEqual(['Nasılsın? | Mehmet soruyor']);
    expect((await open(nermin))[0]).toMatchObject({ fromIds: [mehmet.id], note: null, noteFromId: null });
    // Whoever wrote them does not learn it.
    expect((await open(mehmet))[0]).toMatchObject({ note: 'Neden yazmıyorsun?' });
    await ask(ayse, nermin, 'Çay içelim mi?');
    await ask(mehmet, nermin, 'Bana da yaz');
    expect((await open(nermin))[0]).toMatchObject({ note: 'Çay içelim mi?', noteFromId: ayse.id });
  });

  test('the widget and the watch show it with both answers', async () => {
    const { ayse, nermin } = await home();
    const question = await ask(ayse, nermin);

    const { summary } = await nermin.phone.get('/config');
    expect(summary.question).toMatchObject({
      checkinId: question.id,
      fromMemberId: ayse.id,
      fromName: 'Ayşe',
      askedAt: at('09:00'),
    });
    await nermin.phone.post('/actions', { token: summary.question.okToken, at: kit.clock.now() });
    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect((await nermin.phone.get('/config')).summary.question).toBe(null);
  });

  test('the watch asks through the phone', async () => {
    const { ayse, nermin } = await home();
    const body = { id: randomUUID(), memberIds: [nermin.id] };

    const { items } = await ayse.phone.post('/checkins', body);

    expect(items).toMatchObject([{ toId: nermin.id, fromIds: [ayse.id] }]);
    expect((await ayse.phone.post('/checkins', body)).items).toMatchObject([{ id: items[0].id }]);
    expect(kit.pushes(nermin)).toHaveLength(1);
    await ayse.phone.post('/checkins', { id: randomUUID(), memberIds: [randomUUID()] }).fails('not_found');
  });
});

describe('an answer', () => {
  test('on one device ends it on all of them, and nothing follows', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const other = await tablet(nermin);
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('2m');

    expect(await nermin.phone.press(last(nermin), 'ok')).toBe('İyi olduğunu bildirdik.');
    await kit.clock.advance('1h');

    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect(last(ayse).notify).toMatchObject({ link: `/checkins/${id}`, channel: 'checkin' });
    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}` } });
    expect(other.phone.received).toContainEqual(gone);
    expect(kit.pushes(nermin)).toHaveLength(1);
    expect([...kit.pushes(kemal), ...kit.pushes(mehmet)]).toEqual([]);
    expect(await open(ayse)).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({
      state: 'ok',
      endedBy: 'answer',
      answeredAt: at('09:02'),
      nextStepAt: null,
    });
    expect(await feed(ayse, 'checkin')).toMatchObject([
      { type: 'checkin.ok', actorId: nermin.id, data: { checkinId: id, note: null } },
    ]);
    expect(await feed(mehmet, 'checkin')).toEqual([]);
  });

  test('in the app may carry a few words', async () => {
    const { ayse, nermin } = await home();
    const { id } = await ask(ayse, nermin);

    const body = { answer: 'ok', note: ' Mutfaktaydım, duymadım ' };
    expect(await nermin.post(`/checkins/${id}/answer`, body)).toMatchObject({
      state: 'ok',
      answerNote: 'Mutfaktaydım, duymadım',
    });

    expect(reads(ayse)).toEqual(['Nermin iyi | “Mutfaktaydım, duymadım”']);
  });

  test('may be followed by a few words, which make no second sound', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('11m');
    await kemal.phone.offline();
    kit.clear();
    const say = (note?: string) => nermin.post(`/checkins/${id}/answer`, { answer: 'ok', note });

    await say();
    await kit.clock.advance('1m');
    await say('Mutfaktaydım, duymadım');
    await say('Mutfaktaydım, duymadım');

    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi', 'Nermin iyi | “Mutfaktaydım, duymadım”']);
    const [answer, words] = kit.pushes(ayse).map((push) => push.notify);
    expect(answer).toMatchObject({ sound: 'default', tag: `checkin:${id}:news` });
    expect(words).toMatchObject({ sound: 'none', tag: `checkin:${id}:news` });
    // Kemal, who was told as well, has heard nothing yet: his phone was away.
    await kemal.phone.online();
    expect(kit.pushes(kemal).map((push) => push.notify)).toMatchObject([
      { title: 'Nermin iyi', body: '“Mutfaktaydım, duymadım”', sound: 'default' },
    ]);
    const answered = { state: 'ok', answeredAt: at('09:12'), answerNote: 'Mutfaktaydım, duymadım' };
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject(answered);
    for (const one of [ayse, nermin, kemal]) {
      expect(await feed(one, 'checkin.ok')).toMatchObject([{ data: { note: 'Mutfaktaydım, duymadım' } }]);
    }
    // And one line in the list of the app, not two.
    const listed = await kit.ctx.db
      .select()
      .from(notifications)
      .where(and(eq(notifications.memberId, ayse.id), eq(notifications.type, 'checkin.over')));
    expect(listed).toHaveLength(1);

    // Much later they would only surprise.
    await kit.clock.advance('61m');
    kit.clear();
    await say('Şimdi pazardayım');
    expect(kit.pushes(ayse)).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject(answered);
  });

  test('that waited in the phone keeps its time, also with words', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('40m');
    kit.clear();

    const said = { answer: 'ok', note: 'Pazardayım', at: at('09:20') };
    expect(await nermin.post(`/checkins/${id}/answer`, said)).toMatchObject({ answeredAt: at('09:20') });

    for (const one of [ayse, kemal]) expect(reads(one)).toEqual(['Nermin iyi | “Pazardayım”, saat 12:20']);
  });

  test('has a time that can be true, whatever the clock of the phone says', async () => {
    const { ayse, nermin } = await home();
    const answered = async (phoneClock: string) => {
      const { id } = await ask(ayse, nermin);
      await kit.clock.advance('5m');
      return nermin.post(`/checkins/${id}/answer`, { answer: 'ok', at: phoneClock });
    };

    // Not before the question, and not in the future.
    expect(await answered(at('07:00'))).toMatchObject({ answeredAt: at('09:00') });
    expect(await answered(at('23:00'))).toMatchObject({ answeredAt: at('09:10') });
  });

  test('is heard by whoever asked, although their licence has ended meanwhile', async () => {
    await newDay();
    const { ayse, mehmet, nermin } = await family({
      members: { ayse: 'owner', mehmet: { role: 'adult', licence: 'trial' }, nermin: 'elder' },
    });
    await kit.clock.jump('6d');
    await kit.clock.jump('23h');
    for (const { phone } of [ayse, mehmet, nermin]) await phone.beat();
    await ask(mehmet, nermin);
    kit.clear();
    await kit.clock.jump('2h');
    for (const { phone } of [ayse, mehmet, nermin]) await phone.beat();
    expect(await kit.ctx.licence.of(mehmet.userId)).toMatchObject({ state: 'ended' });

    await nermin.post('/ok', {});

    expect(reads(mehmet, 'checkin.over')).toEqual(['Nermin iyi | “İyiyim” dedi']);
  });

  test('belongs to the person who was asked alone', async () => {
    const { ayse, nermin, mehmet } = await home();
    const { id } = await ask(ayse, nermin);

    await ayse.post(`/checkins/${id}/answer`, { answer: 'ok' }).fails('forbidden');
    await mehmet.post(`/checkins/${id}/answer`, { answer: 'ok' }).fails('not_found');
    await nermin.post(`/checkins/${id}/answer`, { answer: 'maybe' }).fails('invalid_request');
    expect((await open(ayse))[0].state).toBe('open');
  });

  test('pressed without internet counts with its own time, and calms those who were alarmed', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    const ok = token(last(nermin), 'ok');
    await nermin.phone.offline();
    await kit.clock.advance('12m');
    kit.clear();

    await nermin.phone.post('/actions', { token: ok, at: at('09:03') });

    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi, saat 12:03']);
    expect(reads(kemal)).toEqual(['Nermin iyi | “İyiyim” dedi, saat 12:03']);
  });

  test('at the last second is an answer: nobody is alarmed', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    await kit.clock.to(at('09:09:59.900'));

    await nermin.phone.press(last(nermin), 'ok');
    await kit.clock.advance('1h');

    expect(kit.pushes(kemal)).toEqual([]);
    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi']);
  });

  test('in the same moment as the alarm: whoever was alarmed hears the answer too', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.to(at('09:09:59.900'));
    const ok = { token: token(last(nermin), 'ok'), at: at('09:10') };

    // Both at once, and in either order it has to end well.
    await Promise.all([nermin.phone.post('/actions', ok), kit.clock.advance('1s')]);
    await kit.clock.advance('30m');

    const { state, told } = await ayse.get(`/checkins/${id}`);
    expect(state).toBe('ok');
    expect(kit.pushes(kemal, 'checkin.unanswered')).toHaveLength(told.length);
    expect(kit.pushes(kemal, 'checkin.over')).toHaveLength(told.length);
    expect(kit.pushes(ayse, 'checkin.over')).toHaveLength(1);
  });
});

describe('nobody answers', () => {
  test('it is asked louder, then the close contacts hear of it, then the whole family', async () => {
    const { ayse, nermin, kemal, mehmet, can } = await home();
    const { id } = await ask(ayse, nermin);
    kit.clear();

    await kit.clock.advance('5m');
    expect(kit.pushes(nermin)).toMatchObject([
      {
        title: 'İyi misin?',
        body: 'Ayşe yanıtını bekliyor. Soruldu: 12:00.',
        priority: 'critical',
        data: { level: 2 },
        notify: { tag: `checkin:${id}` },
      },
    ]);
    expect([ayse, kemal, mehmet, can].flatMap((other) => kit.pushes(other))).toEqual([]);

    await kit.clock.advance('5m');
    const text = 'Nermin yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok. Soruldu: 12:00.';
    expect(reads(kemal)).toEqual([text]);
    expect(last(kemal)).toMatchObject({
      type: 'checkin.unanswered',
      priority: 'high',
      memberId: nermin.id,
      data: { checkinId: id, memberId: nermin.id },
      notify: {
        link: `/checkins/${id}`,
        actions: [
          { id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 03' },
          { id: 'settle', label: 'Konuştum, iyi', kind: 'server' },
        ],
      },
    });
    // Whoever asked hears it too.
    expect(reads(ayse)).toEqual([text]);
    expect([...kit.pushes(mehmet), ...kit.pushes(can)]).toEqual([]);
    expect((await open(kemal))[0]).toMatchObject({
      step: 3,
      steps: [at('09:00'), at('09:05'), at('09:10'), at('09:20')],
      told: [{ memberId: kemal.id, at: at('09:10'), reachedAt: at('09:10') }],
    });

    kit.clear();
    await kit.clock.advance('10m');
    const still = 'Nermin hâlâ yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok. Soruldu: 12:00.';
    for (const other of [ayse, kemal, mehmet, can]) expect(reads(other)).toEqual([still]);
    // Only for the close contact it rings like an alarm.
    expect(last(kemal).priority).toBe('critical');
    expect([ayse, mehmet, can].map((other) => last(other).priority)).toEqual(['high', 'high', 'high']);
    expect((await open(mehmet))[0]).toMatchObject({ step: 4, nextStepAt: null });

    // Then it is quiet, but only an answer ends it: using the phone does not.
    kit.clear();
    await kit.clock.advance('3h');
    await nermin.phone.beat({ lastActivityAt: kit.clock.now() });
    expect([ayse, kemal, mehmet, can, nermin].flatMap((one) => kit.pushes(one))).toEqual([]);
    expect((await open(ayse))[0].state).toBe('open');
  });

  test('everybody who hears of it finds it in the feed once', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    const entry = {
      type: 'checkin.unanswered',
      subjectId: nermin.id,
      data: { checkinId: id, kind: 'ask', reachable: true },
    };

    await kit.clock.advance('10m');
    for (const one of [ayse, nermin, kemal]) expect(await feed(one, 'checkin')).toMatchObject([entry]);
    expect(await feed(mehmet, 'checkin')).toEqual([]);

    await kit.clock.advance('10m');
    for (const one of [ayse, nermin, kemal, mehmet]) {
      expect(await feed(one, 'checkin')).toMatchObject([entry]);
    }
  });

  test('no alarm ends with nobody: after 20 seconds the next circle hears', async () => {
    const { ayse, nermin, kemal, mehmet, can } = await home();
    await ask(ayse, nermin);
    // Kemal's phone has lost its network without a word.
    kemal.phone.vanish();
    await kit.clock.advance('10m');
    expect(kit.pushes(mehmet)).toEqual([]);

    await kit.clock.advance('20s');

    const wider =
      'Nermin yanıt vermiyor | “Nasılsın?” sorusuna yanıt yok, henüz kimseye de ulaşamadık. Soruldu: 12:00.';
    expect(reads(mehmet)).toEqual([wider]);
    expect(reads(can)).toEqual([wider]);
    const { told } = (await open(ayse))[0];
    expect(told[0]).toEqual({ memberId: kemal.id, at: at('09:10'), reachedAt: null });
    expect(told.slice(1)).toHaveLength(3);
    for (const one of told.slice(1)) expect(one.reachedAt).toBe(at('09:10:20'));
  });

  test('a phone that cannot be reached is not a person who does not answer', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    await nermin.phone.offline();
    await kit.clock.advance('3m');

    expect(await ask(ayse, nermin)).toMatchObject({ reachable: false, shownAt: null });
    await kit.clock.advance('20m');

    const why = 'yanıt yok, telefonu kapalı ya da internetsiz olabilir. Soruldu: 12:03.';
    expect(reads(kemal)).toEqual([
      `Nermin: telefonuna ulaşılamıyor | “Nasılsın?” sorusuna ${why}`,
      `Nermin: telefonuna hâlâ ulaşılamıyor | “Nasılsın?” sorusuna ${why}`,
    ]);
    expect(await feed(mehmet, 'checkin')).toMatchObject([{ data: { reachable: false } }]);
    // The question waits for her, once and with the newest words.
    await nermin.phone.online();
    expect(reads(nermin)).toEqual(['İyi misin? | Ayşe yanıtını bekliyor. Soruldu: 12:03.']);
  });

  test('only the main device says whether they can be reached', async () => {
    const { ayse, nermin } = await home();
    await tablet(nermin);
    await nermin.phone.offline();
    expect((await ask(ayse, nermin)).reachable).toBe(true);
    // A lift, or the way from Wi-Fi to mobile data, says nothing yet. Three minutes do.
    await kit.clock.advance('3m');
    expect((await open(ayse))[0].reachable).toBe(false);
  });

  test('after twelve hours it ends without a word', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('30m');
    await kit.clock.jump('11h');
    kit.clear();

    await kit.clock.advance('30m');

    expect([ayse, nermin, kemal].flatMap((one) => kit.pushes(one))).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({ state: 'expired', endedAt: at('21:00') });
    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}` } });
    expect(nermin.phone.received).toContainEqual(gone);
  });

  test('somebody who has left the family is not looked for any more', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);

    await leave(nermin);
    await kit.clock.advance('1h');

    expect([...kit.pushes(ayse), ...kit.pushes(kemal)]).toEqual([]);
    expect(await open(ayse)).toEqual([]);
  });

  for (const goes of ['leaves', 'is removed', 'deletes the account'] as const) {
    test(`when somebody ${goes}, whoever had been told reads that it is over without an answer`, async () => {
      const { ayse, mehmet, nermin, kemal } = await home();
      const { id } = await ask(mehmet, nermin);
      await kit.clock.advance('10m');
      expect(kit.pushes(kemal, 'checkin.unanswered')).toHaveLength(1);
      await kemal.phone.offline();
      kit.clear();

      if (goes === 'deletes the account') await kit.ctx.accounts.delete(nermin.userId);
      else await kit.ctx.accounts.leave(await nermin.me(), { removed: goes === 'is removed' });
      await kit.settle();

      if (goes !== 'deletes the account') {
        const gone = expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}` } });
        expect(nermin.phone.received).toContainEqual(gone);
        expect(await mehmet.get(`/checkins/${id}`)).toMatchObject({ state: 'cancelled' });
      }
      await kemal.phone.online();
      for (const one of [mehmet, kemal]) {
        expect(reads(one, 'checkin.over')).toEqual([
          'Nermin artık ailede değil | “Nasılsın?” sorusu yanıtsız kapandı.',
        ]);
        expect(last(one, 'checkin.over')).toMatchObject({
          priority: 'high',
          notify: { tag: `checkin:${id}:news` },
        });
      }
      kit.clear();
      await kit.clock.advance('1h');
      expect([ayse, mehmet, kemal].flatMap((one) => reads(one))).toEqual([]);
    });
  }

  test('whoever had been told and leaves reads no longer that somebody does not answer', async () => {
    const { mehmet, nermin, kemal } = await home();
    const { id } = await ask(mehmet, nermin);
    await kit.clock.advance('10m');
    kit.clear();
    await leave(kemal);
    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}:news` } });
    expect(kemal.phone.received).toContainEqual(gone);
    expect(await open(mehmet)).toHaveLength(1);
  });
});

describe('whoever asked leaves the family', () => {
  test('nobody waits any more, so the question ends', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    const { id } = await ask(mehmet, nermin);

    await leave(mehmet);

    expect(await open(nermin)).toEqual([]);
    const gone = expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}` } });
    expect(nermin.phone.received).toContainEqual(gone);
    await kit.clock.advance('1h');
    expect([ayse, kemal].flatMap((one) => kit.pushes(one))).toEqual([]);
  });

  test('somebody else who asked as well still gets an answer', async () => {
    const { ayse, mehmet, nermin } = await home();
    await ask(mehmet, nermin);
    await ask(ayse, nermin);

    await leave(mehmet);
    await kit.clock.advance('5m');

    expect(last(nermin).body).toBe('Ayşe yanıtını bekliyor. Soruldu: 12:00.');
    expect(await open(ayse)).toMatchObject([{ fromIds: [ayse.id] }]);
  });

  test('once others have been told it goes on, also when the account is deleted', async () => {
    const { ayse, mehmet, nermin, kemal } = await home();
    await ask(mehmet, nermin);
    await kit.clock.advance('10m');

    await kit.ctx.accounts.delete(mehmet.userId);
    await kit.settle();

    expect(await open(kemal)).toMatchObject([{ fromIds: [], step: 3 }]);
    await kit.clock.advance('10m');
    expect(reads(ayse)).toEqual([
      'Mehmet aileden ayrıldı | Artık birbirinizin konumunu görmüyorsunuz.',
      'Nermin hâlâ yanıt vermiyor | “İyi misin?” sorusuna yanıt yok. Soruldu: 12:00.',
    ]);
  });
});

describe('"Nasılsın?" is no siren by the back door', () => {
  const again = { priority: 'high', data: { level: 1 }, body: 'Mehmet yanıtını bekliyor. Soruldu: 12:00.' };

  test('it rings only when somebody asks who may sound one', async () => {
    const { nermin, kemal, mehmet } = await home();
    await set(nermin, nermin, { siren: { allow: 'close' } });

    expect(await ask(mehmet, nermin)).toMatchObject({ loud: false });
    await kit.clock.advance('5m');
    expect(last(nermin)).toMatchObject(again);

    // Her close contact asks as well, and now it rings.
    await ask(kemal, nermin);
    expect(last(nermin)).toMatchObject({ priority: 'critical', data: { level: 2 } });
  });

  test('never when the person allows nobody, and the next step comes all the same', async () => {
    const { nermin, mehmet, kemal } = await home();
    await set(nermin, nermin, { siren: { allow: 'nobody' } });

    await ask(mehmet, nermin);
    await kit.clock.advance('5m');
    expect(last(nermin)).toMatchObject(again);
    await kit.clock.advance('5m');
    expect(kit.pushes(kemal)).toHaveLength(1);
  });

  test('nor from one child to another', async () => {
    await newDay();
    const { can, zeynep } = await family({ members: { ayse: 'owner', can: 'child', zeynep: 'child' } });
    await ask(can, zeynep);
    await kit.clock.advance('5m');
    expect(last(zeynep)).toMatchObject({ priority: 'high', data: { level: 1 } });
  });
});

describe('the times of that person', () => {
  test('two families with different rules at the same time', async () => {
    const ours = await home();
    const theirs = await family({ name: 'Demir', members: { elif: 'owner', kemal: 'elder' } });
    await set(ours.nermin, ours.nermin, { escalation: { louderMin: 10, closeMin: 30, familyMin: 60 } });

    const a = await ask(ours.ayse, ours.nermin);
    const b = await ask(theirs.elif, theirs.kemal);

    expect(a.steps).toEqual([at('09:01'), at('09:11'), at('09:31'), at('10:01')]);
    expect(b.steps).toEqual([at('09:01'), at('09:06'), at('09:11'), at('09:21')]);
    await kit.clock.advance('10m');
    expect(kit.pushes(ours.kemal)).toEqual([]);
    expect(kit.pushes(theirs.elif)).toHaveLength(1);
    await kit.clock.advance('20m');
    expect(kit.pushes(ours.kemal)).toHaveLength(1);
  });

  test('a change in the middle counts at once', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    await ask(ayse, nermin);
    await kit.clock.advance('7m');
    kit.clear();

    // One minute instead of five between the second step and the third: that was a minute ago.
    await set(ayse, nermin, { escalation: { louderMin: 1, closeMin: 2, familyMin: 30 } });

    expect(kit.pushes(kemal)).toHaveLength(1);
    expect((await open(ayse))[0]).toMatchObject({ step: 3, nextStepAt: at('09:35') });
    await kit.clock.advance('27m');
    expect(kit.pushes(mehmet)).toEqual([]);
    await kit.clock.advance('1m');
    expect(kit.pushes(mehmet)).toHaveLength(1);
  });
});

describe('the server restarts', { timeout: 60_000 }, () => {
  test('between the steps: none is lost, and none comes twice', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    await ask(ayse, nermin);
    for (let i = 0; i < 5; i += 1) {
      await kit.restart();
      await kit.clock.advance('5m');
    }
    expect(kit.pushes(nermin, 'checkin.ask')).toHaveLength(2);
    expect(kit.pushes(kemal)).toHaveLength(2);
    expect(kit.pushes(mehmet)).toHaveLength(1);
  });

  test('after a long time away the phones first get the time to bring the answer', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    await ask(ayse, nermin);
    await kit.clock.advance('5m');
    kit.clear();

    await kit.clock.jump('40m');
    await kit.restart();

    expect(kit.pushes(kemal)).toEqual([]);
    expect((await open(ayse))[0]).toMatchObject({ step: 2, nextStepAt: at('09:47') });
    await kit.clock.advance('2m');
    expect(kit.pushes(kemal)).toHaveLength(1);
    // And the family is not alarmed in the same minute as the close contacts.
    await kit.clock.advance('9m');
    expect(kit.pushes(mehmet)).toEqual([]);
    await kit.clock.advance('1m');
    expect(kit.pushes(mehmet)).toHaveLength(1);
  });
});
