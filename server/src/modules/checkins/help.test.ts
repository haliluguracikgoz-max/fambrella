import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { createKit } from '../../testing/kit.ts';
import { stories } from './testing.ts';

const kit = await createKit();
const { ask, at, family, feed, home, last, mute, open, reads, tablet, token } = stories(kit);

describe('"Yardım lazım"', () => {
  test('goes critically to the close contacts and to whoever asked, at once', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('1m');

    expect(await nermin.phone.press(last(nermin), 'help')).toBe('Yakınlarına haber verdik.');

    for (const other of [kemal, ayse]) {
      expect(kit.pushes(other)).toMatchObject([
        {
          type: 'checkin.help',
          priority: 'critical',
          title: 'Nermin yardım istiyor',
          body: '“Yardım lazım” dedi, saat 12:01',
          memberId: nermin.id,
          data: { checkinId: id, memberId: nermin.id },
          notify: { sound: 'urgent', actions: [{ id: 'call', phone: '+90 555 000 00 03' }] },
        },
      ]);
    }
    expect(kit.pushes(mehmet)).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({
      state: 'help',
      endedBy: 'answer',
      answeredAt: at('09:01'),
    });
    const { told } = await ayse.get(`/checkins/${id}`);
    // Both phones rang.
    expect(told).toHaveLength(2);
    for (const { memberId } of [{ memberId: kemal.id }, { memberId: ayse.id }]) {
      expect(told).toContainEqual({ memberId, at: at('09:01'), reachedAt: at('09:01') });
    }
    expect(await feed(kemal, 'checkin')).toMatchObject([
      { type: 'checkin.help', actorId: nermin.id, data: { checkinId: id, note: null } },
    ]);
    expect(await feed(mehmet, 'checkin')).toEqual([]);
  });

  test('reaches the whole family when none of them made a sound', async () => {
    const { ayse, nermin, kemal, mehmet, can } = await home();
    ayse.phone.canRing = false;
    kemal.phone.canRing = false;
    const { id } = await ask(ayse, nermin);
    await nermin.post(`/checkins/${id}/answer`, { answer: 'help', note: 'Düştüm' });
    expect(reads(kemal)).toEqual(['Nermin yardım istiyor | “Düştüm”, saat 12:00']);

    // Both phones have the message, but neither has rung.
    await kit.clock.advance('19s');
    expect(kit.pushes(mehmet)).toEqual([]);
    await kit.clock.advance('1s');

    const wider = 'Nermin yardım istiyor | “Yardım lazım” dedi, saat 12:00. Henüz kimseye ulaşamadık.';
    for (const other of [mehmet, can]) {
      expect(reads(other)).toEqual([wider]);
      expect(last(other).priority).toBe('critical');
    }
    // Whoever comes to help reads there what has happened.
    expect(await mehmet.get(`/checkins/${id}`)).toMatchObject({ answerNote: 'Düştüm' });
  });

  test('stays with them when one phone rang', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    ayse.phone.canRing = false;
    const { id } = await ask(ayse, nermin);
    await nermin.phone.press(last(nermin), 'help');

    await kit.clock.advance('5m');

    expect(kit.pushes(mehmet)).toEqual([]);
    const { told } = await ayse.get(`/checkins/${id}`);
    expect(told).toContainEqual({ memberId: kemal.id, at: at('09:00'), reachedAt: at('09:00') });
    expect(told).toContainEqual({ memberId: ayse.id, at: at('09:00'), reachedAt: null });
  });

  test('pressed on two devices is one alarm, said again later it is a new one', async () => {
    const { ayse, nermin, kemal } = await home();
    const other = await tablet(nermin);
    await ask(ayse, nermin);
    const push = last(nermin);
    await nermin.phone.press(push, 'help');
    await other.phone.press(push, 'help');
    expect(kit.pushes(kemal)).toHaveLength(1);

    await kit.clock.advance('10m');
    await other.phone.press(push, 'help');
    expect(kit.pushes(kemal)).toHaveLength(2);
  });

  test('is never too late within a day of the end of the question', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);
    const push = last(nermin);
    await ayse.post(`/checkins/${id}/cancel`);
    await kit.clock.jump('23h');
    kit.clear();

    await nermin.phone.press(push, 'help');
    expect(reads(kemal)).toEqual(['Nermin yardım istiyor | “Yardım lazım” dedi, saat 12:00']);
    expect(reads(ayse)).toEqual(['Nermin yardım istiyor | “Yardım lazım” dedi, saat 12:00']);
  });

  test('a day later the phone hears so, and starts an SOS by itself', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    const push = last(nermin);
    await nermin.phone.press(push, 'ok');
    await kit.clock.jump('25h');
    kit.clear();

    const press = { token: token(push, 'help'), at: kit.clock.now() };
    await nermin.phone.post('/actions', press).fails('gone');
    expect(kit.pushes(kemal)).toEqual([]);
  });

  test('that arrives late says when it was pressed', async () => {
    const { ayse, nermin, kemal } = await home();
    await ask(ayse, nermin);
    const help = token(last(nermin), 'help');
    await kit.clock.advance('30m');
    kit.clear();
    await nermin.phone.post('/actions', { token: help, at: at('09:07') });
    expect(reads(kemal)).toEqual(['Nermin yardım istiyor | “Yardım lazım” dedi, saat 12:07']);
  });

  test('ends with "İyiyim": everybody who was alarmed hears it', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    ayse.phone.canRing = false;
    kemal.phone.canRing = false;
    await ask(ayse, nermin);
    const push = last(nermin);
    await nermin.phone.press(push, 'help');
    await kit.clock.advance('20s');
    kit.clear();

    await nermin.phone.press(push, 'ok');

    for (const other of [ayse, kemal, mehmet]) expect(reads(other)).toEqual(['Nermin iyi | “İyiyim” dedi']);
  });

  test('ends the alarm before the next circle hears of it', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    ayse.phone.canRing = false;
    kemal.phone.canRing = false;
    await ask(ayse, nermin);
    const push = last(nermin);
    await nermin.phone.press(push, 'help');
    await kit.clock.advance('10s');
    await nermin.phone.press(push, 'ok');
    await kit.clock.advance('1m');
    expect(kit.pushes(mehmet)).toEqual([]);
  });
});

describe('taking it back', () => {
  test('ends the question when nobody else asks', async () => {
    const { ayse, nermin, kemal } = await home();
    const { id } = await ask(ayse, nermin);

    await ayse.post(`/checkins/${id}/cancel`);
    await ayse.post(`/checkins/${id}/cancel`);
    await kit.clock.advance('1h');

    expect(nermin.phone.received).toContainEqual(
      expect.objectContaining({ type: 'cancel', data: { tag: `checkin:${id}` } }),
    );
    expect([...kit.pushes(kemal), ...kit.pushes(ayse)]).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({
      state: 'cancelled',
      endedBy: 'withdrawn',
      closedBy: ayse.id,
      answeredAt: null,
    });
  });

  test('leaves it to the others who ask', async () => {
    const { ayse, nermin, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await ask(mehmet, nermin);

    await ayse.post(`/checkins/${id}/cancel`);

    expect((await open(mehmet))[0]).toMatchObject({ state: 'open', fromIds: [mehmet.id] });
    await ayse.get(`/checkins/${id}`).fails('not_found');
    const push = last(nermin);
    kit.clear();
    await nermin.phone.press(push, 'ok');
    expect(reads(mehmet)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect(kit.pushes(ayse)).toEqual([]);
  });

  test('whoever was alarmed reads who ended it, and that there is still no answer', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('10m');
    kit.clear();

    // Whoever was only told cannot take it back, and whoever knows nothing of it finds nothing.
    await kemal.post(`/checkins/${id}/cancel`).fails('forbidden');
    await nermin.post(`/checkins/${id}/cancel`).fails('forbidden');
    await mehmet.post(`/checkins/${id}/cancel`).fails('not_found');
    await ayse.post(`/checkins/${id}/cancel`);

    expect(reads(kemal)).toEqual(['Ayşe soruyu geri aldı | Nermin henüz yanıt vermedi.']);
    expect(kit.pushes(ayse)).toEqual([]);
    await kit.clock.advance('1h');
    expect(kit.pushes(mehmet)).toEqual([]);
  });
});

describe('"Konuştum, iyi"', () => {
  test('ends it for everybody, and the whole family can see who said so', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('10m');
    const push = last(kemal);
    kit.clear();

    expect(await kemal.phone.press(push, 'settle')).toBe('Soruyu kapattık, bekleyenlere de haber verdik.');
    await kit.clock.advance('1h');

    expect(reads(ayse)).toEqual(['Kemal, Nermin ile konuştuğunu söyledi | Nermin henüz yanıt vermedi.']);
    expect([...kit.pushes(kemal), ...kit.pushes(mehmet)]).toEqual([]);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({
      state: 'cancelled',
      endedBy: 'settled',
      closedBy: kemal.id,
    });
    for (const one of [ayse, mehmet, nermin]) {
      expect(await feed(one, 'checkin.settled')).toMatchObject([
        {
          actorId: kemal.id,
          subjectId: nermin.id,
          data: { checkinId: id, kind: 'ask', reachable: true },
        },
      ]);
    }
  });

  test('says too that the phone could not be reached', async () => {
    const { ayse, nermin, kemal } = await home();
    await nermin.phone.offline();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('10m');
    kit.clear();

    await kemal.post(`/checkins/${id}/settle`);

    expect(reads(ayse)).toEqual([
      'Kemal, Nermin ile konuştuğunu söyledi | Nermin henüz yanıt vermedi, telefonuna da ulaşılamıyor.',
    ]);
    expect(await feed(ayse, 'checkin.settled')).toMatchObject([{ data: { reachable: false } }]);
  });

  test('is for those who asked or were told, not for the person', async () => {
    const { ayse, nermin, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await nermin.post(`/checkins/${id}/settle`).fails('forbidden');
    await mehmet.post(`/checkins/${id}/settle`).fails('not_found');
    expect(await ayse.post(`/checkins/${id}/settle`)).toMatchObject({ state: 'cancelled' });
  });
});

describe('"İyiyim" that nobody asked for', () => {
  test('the whole family hears it once, also when it arrives twice', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    await mute(mehmet, 'family');
    const body = { id: randomUUID(), note: 'Eve geldim' };

    await nermin.post('/ok', body);
    await nermin.post('/ok', body);

    expect(reads(ayse)).toEqual(['Nermin iyi | “Eve geldim”']);
    expect(last(ayse)).toMatchObject({
      type: 'checkin.ok',
      priority: 'normal',
      notify: { link: `/member/${nermin.id}` },
    });
    expect(kit.pushes(kemal)).toHaveLength(1);
    // Mehmet does not want this kind of news, but finds it in the feed.
    expect(kit.pushes(mehmet)).toEqual([]);
    expect(await feed(mehmet, 'checkin')).toMatchObject([
      { type: 'checkin.ok', actorId: nermin.id, data: { checkinId: null, note: 'Eve geldim' } },
    ]);
  });

  test('answers the question that is open, and nobody hears it twice', async () => {
    const { ayse, nermin, kemal, mehmet } = await home();
    const { id } = await ask(ayse, nermin);
    await kit.clock.advance('10m');
    kit.clear();

    await nermin.post('/ok', {});

    for (const other of [ayse, kemal, mehmet]) expect(reads(other)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect(await ayse.get(`/checkins/${id}`)).toMatchObject({ state: 'ok', endedBy: 'answer' });
    for (const one of [ayse, mehmet, nermin]) expect(await feed(one, 'checkin.ok')).toHaveLength(1);
  });

  test('from the widget or the watch reaches every family of the person', async () => {
    const { ayse, nermin } = await home();
    const { elif } = await family({
      name: 'Demir',
      members: { elif: 'owner', nermin: { role: 'elder', user: nermin.user } },
    });
    const now = { at: kit.clock.now() };

    await nermin.phone.post('/ok', now);
    await nermin.phone.post('/ok', now);

    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi']);
    expect(reads(elif)).toEqual(['Nermin iyi | “İyiyim” dedi']);
  });

  test('said before the question is no answer to it', async () => {
    const { ayse, nermin } = await home();
    await ask(ayse, nermin);
    await kit.clock.advance('1m');
    kit.clear();

    // It waited on her phone for the internet.
    await nermin.phone.post('/ok', { at: at('08:30') });

    expect(reads(ayse)).toEqual(['Nermin iyi | “İyiyim” dedi, saat 11:30']);
    expect((await open(ayse))[0].state).toBe('open');
  });
});
