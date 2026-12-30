// The living family: its ways, its days, what belongs to it, what can be typed, and its life on a server that only pretends.

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { arrive, comeBack, moveIn } from '../family/begin.mjs';
import { SEA } from '../family/coast.mjs';
import { obey, understand } from '../family/commands.mjs';
import * as content from '../family/content.mjs';
import { battery, DIARIES, measure, NAMES, pageOf, pieceAt, piecesOf, whereabouts, ZONE } from '../family/days.mjs';
import { Guests } from '../family/guests.mjs';
import { idOf } from '../family/home.mjs';
import { journey, Ride, spot, SPOTS, WAYS } from '../family/tracks.mjs';
import { distance, Track } from '../lib/geo.mjs';
import { addDays, dayOf, iso, momentOf, ms, sleep, timeOf, weekday } from '../lib/time.mjs';

const days = (from, count) => Array.from({ length: count }, (_, i) => addDays(from, i));
const TWO_WEEKS = days('2026-12-23', 14); // with New Year's Eve, a match, the dentist and the doctor
const near = (a, b, metres, what) => assert.ok(distance(a, b) <= metres, `${what}: ${Math.round(distance(a, b))} m apart`);

/** How far somebody is out at sea, or minus how far from it on land, in metres. */
function atSea({ lat, lng }) {
  const [north, east] = [111_195, 111_195 * Math.cos((41 * Math.PI) / 180)];
  let inside = false;
  let nearest = Infinity;
  for (const [i, [aLat, aLng]] of SEA.entries()) {
    const [bLat, bLng] = SEA[(i + 1) % SEA.length];
    if ((aLat > lat) !== (bLat > lat) && lng < ((bLng - aLng) * (lat - aLat)) / (bLat - aLat) + aLng) inside = !inside;
    const [ax, ay, bx, by] = [(aLng - lng) * east, (aLat - lat) * north, (bLng - lng) * east, (bLat - lat) * north];
    const [dx, dy] = [bx - ax, by - ay];
    const part = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(ax + part * dx, ay + part * dy));
  }
  return inside ? nearest : -nearest;
}

describe('the ways', () => {
  test('begin and end at their places, with corners where a street has them', () => {
    for (const { from, to, by, corners } of WAYS) {
      const [first, last] = [corners[0], corners.at(-1)].map(([lat, lng]) => ({ lat, lng }));
      near(first, spot(from), 1, `${from}–${to} by ${by}`);
      near(last, spot(to), 1, `${from}–${to} by ${by}`);
      assert.ok(corners.every((corner) => corner.every((degrees) => Number(degrees.toFixed(5)) === degrees)));
    }
  });

  test('are as fast as their way of moving', () => {
    const usual = { walk: [1, 1.4], bus: [5, 9], car: [5, 11], ferry: [4, 8] };
    for (const { from, to, by, speed } of WAYS) {
      assert.ok(speed >= usual[by][0] && speed <= usual[by][1], `${from}–${to} by ${by}: ${speed} m/s`);
    }
  });

  test('lead everywhere, for the young and the old without a car', () => {
    for (const from of Object.keys(SPOTS)) {
      for (const to of Object.keys(SPOTS)) assert.ok(journey(from, to, 'ferry'), `${from} to ${to}`);
    }
  });

  test('keep to the land, and the ferries to the sea', () => {
    const piers = ['library', 'kadikoy', 'karakoy', 'uskudar'];
    for (const { from, to, by, corners } of WAYS) {
      const track = new Track(corners);
      for (let metres = 0; metres <= track.length; metres += 20) {
        const point = track.at(metres);
        const depth = atSea(point);
        const pier = piers.some((place) => distance(point, spot(place)) < 130);
        const where = `${from}–${to} by ${by} is ${Math.round(Math.abs(depth))} m`;
        if (by === 'ferry') assert.ok(depth > -20, `${where} inland after ${metres} m`);
        else assert.ok(pier || depth < 20, `${where} out at sea after ${metres} m`);
      }
    }
  });

  test('a bus stops on the way and starts gently', () => {
    const [leg] = journey('stop', 'kuzguncuk', 'bus').filter(({ by }) => by === 'bus');
    const ride = new Ride(leg);
    const speeds = Array.from({ length: Math.floor(ride.seconds) }, (_, second) => ride.at(second).speed);
    assert.equal(speeds[0], 0);
    assert.ok(speeds.slice(30, -30).some((speed) => speed === 0), 'it never stops');
    for (const [i, speed] of speeds.entries()) assert.ok(Math.abs(speed - (speeds[i - 1] ?? 0)) < 1.5, `jerks after ${i} s`);
    near(ride.at(0), spot('stop'), 1, 'the first stop');
    near(ride.at(ride.seconds), spot('kuzguncuk'), 1, 'the last stop');
  });
});

describe('the days', () => {
  test('have no gaps, whatever the date', () => {
    for (const day of [...TWO_WEEKS, ...days('2026-06-15', 14), '2028-02-29', '2027-04-23']) {
      for (const who of NAMES) {
        let at = momentOf(day, '00:00', ZONE);
        for (const { from, to } of piecesOf(who, day)) {
          assert.equal(from, at, `${who} on ${day} at ${timeOf(at, ZONE)}`);
          assert.ok(to > from);
          at = to;
        }
        assert.equal(at, momentOf(addDays(day, 1), '00:00', ZONE), `${who} on ${day}`);
      }
    }
  });

  test('nobody jumps, and everybody is as fast as the way they move, in any minute of two weeks', () => {
    const limit = { still: 0.7, walking: 1.8, vehicle: 8.5 }; // m/s from minute to minute, with what a phone measures wrong
    const start = momentOf(TWO_WEEKS[0], '00:00', ZONE);
    for (const who of NAMES) {
      let last = null;
      for (let at = start; at < start + ms('14 d'); at += ms('1 min')) {
        const here = whereabouts(who, at);
        const speed = last ? distance(last, here) / 60 : 0;
        const allowed = Math.max(limit[here.motion], limit[last?.motion] ?? 0);
        assert.ok(speed <= allowed, `${who} at ${iso(at)}: ${speed.toFixed(1)} m/s while ${here.motion}`);
        const possible = here.speed <= allowed && here.accuracy >= 5 && here.accuracy <= 40;
        assert.ok(possible, `${who} at ${iso(at)}: ${JSON.stringify(here)}`);
        assert.equal(!!here.goal && !here.place, here.doing === 'on the way');
        last = here;
      }
    }
  });

  test('whoever is somewhere is really there, and only ferries are at sea', () => {
    for (const day of TWO_WEEKS) {
      for (const who of NAMES) {
        for (const { from, to, place, ride } of piecesOf(who, day)) {
          const middle = whereabouts(who, (from + to) / 2);
          if (place) near(middle, spot(place), 120, `${who} at ${place} on ${day}`);
          if (ride && ride.leg.by !== 'ferry' && ride.leg.to !== 'library' && ride.leg.from !== 'library') {
            assert.ok(atSea(middle) < 25, `${who} on ${day} between ${ride.leg.from} and ${ride.leg.to}`);
          }
        }
      }
    }
  });

  test('a phone knows where it is at every place', () => {
    const [from, to] = ['12:00', '13:00'].map((time) => momentOf('2026-12-30', time, ZONE));
    for (const place of Object.keys(SPOTS)) {
      for (const doing of ['waiting', 'shopping']) {
        const here = measure('ayse', { from, to, place, doing }, (from + to) / 2);
        near(here, spot(place), 80, place);
        assert.ok(here.accuracy >= 5 && here.accuracy <= 40, `${place}: ${here.accuracy}`);
      }
    }
  });

  test('the same date gives the same day, and another date a slightly different one', () => {
    const at = momentOf('2026-12-29', '08:41', ZONE);
    const before = whereabouts('mehmet', at);
    for (const day of days('2027-01-01', 60)) piecesOf('mehmet', day); // more than it remembers
    assert.deepEqual(whereabouts('mehmet', at), before);
    const starts = days('2026-12-21', 5).map((day) => timeOf(piecesOf('mehmet', day).find(({ ride }) => ride).from, ZONE));
    assert.ok(new Set(starts).size > 2, starts.join(' '));
  });

  test('people sleep at home, and pupils sit in class', () => {
    for (const day of TWO_WEEKS) {
      for (const who of NAMES) {
        const night = pieceAt(who, momentOf(day, '04:00', ZONE));
        const guests = day === '2027-01-01' && DIARIES[who].lives === 'kuzguncuk'; // they stayed over after the party
        assert.deepEqual([night.doing, night.place], ['sleep', guests ? 'home' : DIARIES[who].lives], `${who} on ${day}`);
      }
      const school = weekday(day) < 6 && day !== '2027-01-01';
      assert.equal(pieceAt('can', momentOf(day, '10:00', ZONE)).doing === 'class', school, day);
    }
  });

  test('batteries fill at night and drain in the day, and Can forgets his charger now and then', () => {
    let low = 0;
    for (const day of days('2026-12-01', 28)) {
      for (const who of NAMES) {
        const [morning, evening] = ['06:40', '21:30'].map((time) => battery(who, momentOf(day, time, ZONE)));
        assert.ok(evening.pct >= 2 && morning.pct <= 100 && Number.isInteger(evening.pct));
        if (who === 'can' && morning.pct < 60) low++;
        else assert.ok(morning.pct > 90 && evening.pct < morning.pct, `${who} on ${day}: ${morning.pct} and ${evening.pct}`);
      }
    }
    assert.ok(low >= 2 && low <= 9, `Can forgot it ${low} times in four weeks`);
  });
});

describe('what belongs to them', () => {
  test('everybody has what the app can show about a person', () => {
    assert.deepEqual(Object.keys(content.PEOPLE), NAMES);
    const colours = new Set();
    for (const who of NAMES) {
      const { color, birthDate, phone } = content.PEOPLE[who];
      colours.add(color);
      assert.ok(birthDate && phone && content.QUICK_REPLIES[who].length >= 4 && content.SELIN.relation[who], who);
      assert.ok(content.CLOSE[who].length && !content.CLOSE[who].includes(who), who);
    }
    assert.equal(colours.size, NAMES.length);
    const age = (who, day) => Math.floor((Date.parse(day) - Date.parse(content.PEOPLE[who].birthDate)) / ms('365.25 d'));
    assert.deepEqual(NAMES.map((who) => age(who, '2026-12-30')), [41, 44, 16, 13, 72, 74]);
  });

  test('places are where their owners go, with a radius the server accepts', () => {
    for (const [key, { radiusM, kind, name }] of Object.entries(content.PLACES)) {
      near(content.PLACES[key], spot(key), 1, name);
      assert.ok(radiusM >= 100 && radiusM <= 1000 && ['home', 'school', 'work', 'other'].includes(kind));
    }
    for (const place of Object.keys(SPOTS)) assert.ok(content.nameOf(place), place);
    for (const [listener, place, comes, goes] of content.ALERTS) {
      assert.ok(content.PLACES[place] && !comes.concat(goes).includes(listener));
    }
  });

  test('the elders are watched over, and there are medicines and cards to look at', () => {
    for (const who of ['nermin', 'kemal']) {
      assert.equal(content.SAFETY[who].inactivity.enabled, true);
      assert.ok(content.HEALTH_CARDS[who].bloodType && content.MEDICINES.some(({ of }) => of === who));
    }
    const { stock, times } = content.MEDICINES[0];
    assert.ok(stock.left / times.length < stock.warnDays, 'the box of Nermin is nearly empty');
  });

  test('every week has a dose taken late, one skipped and one missed', () => {
    const habits = (day) => ['09:00', '21:00'].map((time) => content.habit('nermin', 'Tansiyon ilacı', day, time));
    const states = days('2026-12-21', 7).flatMap(habits);
    assert.equal(states.filter((state) => state === null).length, 1);
    assert.equal(states.filter((state) => state?.state === 'skipped').length, 1);
    assert.equal(states.filter((state) => state?.after > 30).length, 1);
  });

  test('nobody writes in class or asleep, and everything happens in order', () => {
    for (const day of days('2026-12-14', 60)) {
      const all = content.happenings(day);
      assert.ok(all.length >= 6, day);
      for (const [i, { time, what, from, to, text }] of all.entries()) {
        assert.ok(i === 0 || time >= all[i - 1].time, `${day} ${time}`);
        const { doing } = pieceAt(from, momentOf(day, time, ZONE));
        assert.notEqual(doing, 'sleep', `${from} on ${day} at ${time}`);
        if (what !== 'say') continue;
        assert.notEqual(doing, 'class', `${from} on ${day} at ${time}: ${text}`);
        assert.ok(text.length > 1 && text.length < 120 && !text.includes('  ') && from !== to, text);
      }
    }
  });

  test('the calendar knows the same days as the diaries', () => {
    const dates = content.appointments('2026-12-23', '2027-01-31');
    for (const { key, day, who, by } of dates) {
      assert.ok(NAMES.includes(by) && who.every((name) => NAMES.includes(name)));
      const page = key.split(/[- ]/)[0];
      if (['dentist', 'doctor', 'match'].includes(page)) assert.ok(who.some((name) => pageOf(name, day) === page), key);
    }
    assert.deepEqual([...new Set(dates.map(({ key }) => key.slice(0, 5)))].sort(), ['12-31', 'denti', 'docto', 'match']);
    const yearly = content.traditions('2026-12-23').filter(({ every }) => every === 'year');
    const birthdays = NAMES.map((who) => content.PEOPLE[who].birthDate.slice(5));
    assert.deepEqual(yearly.map(({ day }) => day.slice(5)).sort(), birthdays.sort());
    assert.ok(yearly.every(({ day, key, who }) => day >= '2026-12-23' && day < '2027-12-23' && key === `birthday-${who}`));
  });

  test('people answer what they are asked', () => {
    const ayse = { who: 'ayse', place: 'office', goal: null, doing: 'work', homeAt: '18:10', seed: 'x' };
    const says = (text, more) => content.reply(text, { ...ayse, ...more });
    assert.equal(says('Neredesin?'), 'Ofisteyim');
    assert.equal(says('nerdesin', { place: null, goal: 'home', doing: 'on the way' }), 'Yoldayım. Eve gidiyorum');
    assert.equal(says('Akşam kaçta gelirsin?'), '18:10 gibi evdeyim');
    assert.equal(says('NE YAPIYORSUN', { who: 'can', doing: 'class' }), 'dersteyim, çıkınca yazarım');
    assert.equal(says('Günaydın', { doing: 'sleep' }), null);
    for (const place of Object.keys(SPOTS)) assert.ok(says('neredesin', { place }), place);
    for (const who of NAMES) {
      const awake = piecesOf(who, '2026-12-30').filter(({ doing }) => doing !== 'sleep');
      for (const { doing } of awake) assert.ok(says('ne yapıyorsun', { who, doing }), doing);
    }
  });
});

describe('what can be typed', () => {
  const means = (line, command, args = {}, by) => assert.deepEqual(understand(line), { command, by, args }, line);

  test('works in any case and without Turkish letters', () => {
    means('go can okul', 'go', { actor: 'can', place: 'primary' });
    means('GO ZEYNEP OKUL', 'go', { actor: 'zeynep', place: 'school' });
    means('trip Ayşe ev', 'trip', { actor: 'ayse', place: 'home' });
    means('trip AYŞE EVE', 'trip', { actor: 'ayse', place: 'home' });
    means('go nermin ev', 'go', { actor: 'nermin', place: 'kuzguncuk' });
    means('go kemal çarşı', 'go', { actor: 'kemal', place: 'bazaar' });
    means('go ayse carsi', 'go', { actor: 'ayse', place: 'market' });
    means('  quiet   KEMAL ', 'quiet', { actor: 'kemal' });
    means('ok dede', 'ok', { actor: 'kemal' });
  });

  test('takes numbers, times and words', () => {
    means('battery can 9', 'battery', { actor: 'can', percent: 9 });
    means('mood can 2 Dişim ağrıyor', 'mood', { actor: 'can', level: 2, text: 'Dişim ağrıyor' });
    means('timer zeynep 15', 'timer', { actor: 'zeynep', minutes: 15 });
    means('siren can Yemek hazır', 'siren', { member: 'can', text: 'Yemek hazır' });
    means('say mehmet Birazdan çıkıyorum', 'say', { actor: 'mehmet', text: 'Birazdan çıkıyorum' });
    means('share zeynep ayse off 1 h', 'share', { actor: 'zeynep', member: 'ayse', mode: 'off', time: ms('1 h') });
    means('share zeynep ayşe yaklaşık', 'share', { actor: 'zeynep', member: 'ayse', mode: 'approximate' });
    means('skip 2 h', 'skip', { time: ms('2 h') });
    means('skip 90dk', 'skip', { time: ms('90 min') });
    means('skip 7:05', 'skip', { time: '07:05' });
  });

  test('says who does it, and knows real people too', () => {
    means('mehmet: ask can', 'ask', { member: 'can' }, 'mehmet');
    means('Mehmet siren deniz Eve gel', 'siren', { member: 'deniz', text: 'Eve gel' }, 'mehmet');
    means('help', 'manual');
    means('help nermin', 'help', { actor: 'nermin' });
  });

  test('says in a sentence what is missing', () => {
    const wrong = (line, sentence) => assert.match(understand(line).problem ?? 'none', sentence, line);
    wrong('fly can', /I do not know "fly"/);
    wrong('constructor', /I do not know/);
    wrong('go', /^Who\?/);
    wrong('go ali okul', /^Who\?/);
    wrong('ali: ask can', /^Who\?/);
    wrong('go can', /^Where to\?/);
    wrong('go can moon', /^Where to\?/);
    wrong('battery can 101', /0 to 100/);
    wrong('mood can 6', /1 .* 5/);
    wrong('say can', /words are missing/);
    wrong('share zeynep ayse maybe', /off, precise or approximate/);
    wrong('skip tomorrow', /2 h/);
    wrong('off mehmet now', /do not understand "now"/);
  });
});

describe('living on a server', () => {
  let server;
  let family;
  let life;
  const told = [];
  const tell = (text) => told.push(text);
  /** As in real time, only faster: short steps, and what has been sent arrives in between. */
  const seconds = async (count, step = 5) => {
    for (let passed = 0; passed < count; passed += step) {
      await life.pass(life.now() + ms(`${step} s`));
      await sleep(5);
    }
  };

  before(async () => {
    server = await pretendServer();
    family = await arrive(server.api, tell);
  });
  after(async () => {
    if (life) life.over = true;
    family.run.end();
    await server.stop();
  });

  test('moves in two days ago and has lived them when it is over', async () => {
    const end = momentOf('2026-12-31', '09:30', ZONE);
    assert.equal(await family.look(), null);
    await family.run.world.start(end - ms('51 h'));
    life = await moveIn(family, { tell, end: () => end });
    assert.ok(Math.abs(life.now() - end) < 5000, `it is ${iso(life.now())}`);
    assert.deepEqual(life.troubles, []);

    const { members, places, lists, events, meds } = server.family();
    assert.deepEqual(members.map(({ displayName, role }) => `${displayName} ${role}`), [
      'Ayşe owner', 'Mehmet admin', 'Zeynep child', 'Can child', 'Nermin elder', 'Kemal elder',
    ]);
    assert.deepEqual([places.size, meds.size], [7, 4]);
    assert.ok(events.size >= 12);
    assert.deepEqual([...lists.values()].map(({ title }) => title), ['Market', 'Yapılacaklar', 'Yılbaşı alışverişi']);
    const [id, table] = [...lists].at(-1);
    lists.delete(id);
    assert.equal(await family.furnished(), false, 'the lists of a new family are not yet its furniture');
    lists.set(id, table);
    assert.equal(await family.furnished(), true);
  });

  test('everybody left tracks, arrived in time and gave signs of life', () => {
    const { positions, fences, beats } = server;
    for (const { key, id } of family.actors) {
      const points = positions.filter(({ memberId }) => memberId === id);
      assert.ok(points.length > 60, `${key} sent ${points.length} positions`);
      for (const [i, point] of points.slice(1).entries()) {
        const seconds = (Date.parse(point.at) - Date.parse(points[i].at)) / 1000;
        assert.ok(distance(points[i], point) < 9 * seconds + 45, `${key} jumps at ${point.at}`);
      }
      const signs = beats.filter((beat) => beat.memberId === id).map(({ at }) => Date.parse(at));
      for (const [i, at] of signs.slice(1).entries()) {
        assert.ok(at - signs[i] < ms('16 min'), `${key} was silent before ${iso(at)}`);
      }
    }
    const arrivals = (key, place, day) => fences
      .filter((one) => one.memberId === family.people[key].id && one.placeId === family.places[place] && one.kind === 'enter')
      .map(({ at }) => Date.parse(at)).filter((at) => dayOf(at, ZONE) === day).map((at) => timeOf(at, ZONE));
    const [school] = arrivals('zeynep', 'school', '2026-12-30');
    assert.ok(school > '08:14' && school < '08:28', `Zeynep was at school at ${school}`);
    const [dinner] = arrivals('mehmet', 'kuzguncuk', '2026-12-30');
    assert.ok(dinner > '18:40' && dinner < '19:20', `Mehmet was at the dinner at ${dinner}`);
  });

  test('they wrote, asked, answered, took their medicines and had moods', () => {
    const { messages, checkins, doses, moods, lists } = server.family();
    const bodies = [...messages.values()].map(({ body }) => body);
    const written = ['Şarj aletimi buldum', 'Dişçiden çıkınca biz de geliriz', 'Kan verdik. Kahvaltıyı hak ettim.'];
    for (const text of written) assert.ok(bodies.includes(text), text);
    const question = [...checkins.values()].find(({ toId }) => toId === family.people.nermin.id);
    assert.equal(question.note, 'Mutfaktaydım, duymadım');
    assert.ok(question.answeredAt - question.askedAt >= ms('7 min') && question.answeredAt - question.askedAt < ms('8 min'));
    const nermin = [...doses.entries()].filter(([id]) => id.startsWith(idOf(family.people.nermin.id, 'Tansiyon ilacı')));
    const taken = nermin.map(([id, { state }]) => `${id.split('_').slice(1).join(' ')} ${state}`).sort();
    assert.deepEqual(taken, ['12-29 09:00', '12-30 09:00', '12-30 21:00', '12-31 09:00'].map((when) => `2026-${when} taken`));
    assert.equal(moods.get(`${family.people.can.id} 2026-12-30`).note, 'Dolgu yapıldı');
    const [market] = lists.values();
    assert.ok(market.items.get(idOf(market.id, 'Yoğurt')).doneAt, 'nothing was ticked off');
    assert.ok(messages.values().next().value.readBy.size >= 4, 'nobody has read the first message');
  });

  test('a real person gets answers, but the family does not chat with itself', async () => {
    life.aloud = true;
    const guests = new Guests({ life, tell });
    await guests.begin();
    const deniz = server.joins('Deniz');
    const count = () => server.family().messages.size;
    const before = count();
    await seconds(20);
    await guests.look();
    await seconds(150);
    const welcome = [...server.family().messages.values()].slice(before).map(({ body }) => body);
    assert.deepEqual(welcome, ['Hoş geldin Deniz', 'Hoş geldin evladım, sofrada yerin hazır']);

    server.says(deniz, 'Anneanne neredesin?');
    await seconds(120);
    assert.equal([...server.family().messages.values()].at(-1).body, 'Kuzguncuk’tayım');
    const planned = content.chat('2026-12-31').map(({ text }) => text);
    const unplanned = () => [...server.family().messages.values()].filter(({ body }) => !planned.includes(body)).length;
    const quiet = unplanned();
    await seconds(600, 20);
    assert.equal(unplanned(), quiet, 'they answer each other');

    const question = server.asks(deniz, family.people.nermin.id);
    await seconds(100);
    assert.equal(server.family().checkins.get(question).state, 'ok');
    const siren = server.rings(deniz, family.people.zeynep.id);
    await seconds(60);
    assert.ok(server.pressed.includes(`here:${siren}`));
    const sos = server.sos(deniz);
    await seconds(60);
    assert.deepEqual(server.pressed.filter((token) => token.endsWith(sos)).map((token) => token.split(':')[0]).sort(), [
      'coming', 'coming', 'seen', 'seen', 'seen', 'seen',
    ]);
  });

  test('typed commands do what they say', async () => {
    const guests = new Guests({ life, tell });
    await guests.begin();
    const context = { life, guests, own: true, progress() {} };
    const types = (line) => obey(context, line);

    assert.match(await types('who'), /Ayşe +Ofis +work +\d+ %/);
    const { nermin, mehmet, can, kemal } = family.people;
    assert.match(await types('go nermin koru'), /^Nermin is at Fethi Paşa Korusu at \d\d:\d\d\.$/);
    await seconds(120);
    assert.equal(nermin.whereabouts(life.now()).goal, 'grove');
    assert.match(await types('battery can 9'), /9 %/);
    assert.equal(server.beats.at(-1).battery.pct, 9);
    assert.equal(can.battery(life.now()).pct, 9);

    assert.match(await types('silence kemal'), /gone/);
    assert.match(await types('ask kemal'), /Ayşe asks Kemal/);
    assert.match(await types('ok kemal'), /no network/);
    assert.match(await types('on kemal'), /is back/);
    assert.match(await types('quiet kemal'), /neither moves nor reacts/);
    assert.match(await types('go kemal ev'), /keeps quiet/);
    const there = kemal.whereabouts(life.now());
    const question = server.asks(server.joins('Elif'), kemal.id);
    await seconds(600, 60);
    assert.deepEqual([kemal.whereabouts(life.now()).lat, kemal.whereabouts(life.now()).motion], [there.lat, 'still']);
    assert.equal(server.family().checkins.get(question).state, 'open');
    await types('on kemal');

    assert.match(await types('sos mehmet Bacağım kötü'), /Mehmet has started an SOS: Bacağım kötü/);
    assert.equal(mehmet.phone.emergency.note, 'Bacağım kötü');
    assert.match(await types('sos mehmet'), /running already/);
    assert.match(await types('safe mehmet'), /Mehmet is safe/);
    assert.match(await types('safe mehmet'), /No SOS/);
    assert.match(await types('help nermin'), /Nermin needs help/);
    assert.match(server.pressed.at(-1), /^help:/);

    assert.match(await types('mood can 2 Dişim ağrıyor'), /Can feels 2 of 5: Dişim ağrıyor/);
    assert.match(await types('dose nermin'), /due at 21:00\. That is too early/);
    assert.match(await types('siren deniz Eve gel'), /Ayşe rings Deniz: Eve gel/);
    assert.match(await types('zeynep: siren can Kapıyı aç'), /Zeynep rings Can/);
    assert.match(await types('siren all Yemek hazır'), /Ayşe rings everybody: Yemek hazır/);
    assert.match(await types('ask nobody'), /Nobody here is called nobody/);
    server.refuses('/timers');
    assert.match(await types('timer zeynep 15'), /^That did not work: .*409 conflict/);
    assert.match(await types('timer zeynep 15'), /^Zeynep wants to be back by \d\d:\d\d/);
    assert.match(await types('invite'), /The invitation is [A-Z0-9]{6}/);

    assert.match(await types('pause nermin'), /"resume nermin" starts it again/); // a stopped phone holds nobody up
    assert.match(await types('ok nermin'), /Nermin is well/);
    assert.match(await types('off nermin'), /is off/);
    assert.match(await types('say nermin Merhaba'), /"on nermin" switches it on/);
    assert.match(await types('on nermin'), /is back/);
    assert.match(await types('resume nermin'), /protected again/);

    assert.match(await types('licence mehmet ended'), /off for Mehmet\. "licence mehmet active"/);
    await mehmet.phone.configured(({ off }) => off, { what: 'that it is off' });
    assert.equal(mehmet.able, false); // nobody chats or ticks anything in an app that is closed
    assert.match(await types('licence mehmet active'), /The licence of Mehmet is active/);
    await mehmet.phone.configured(({ off }) => !off, { what: 'that it is on again' });
    assert.ok(mehmet.able);
    assert.match(await types('licence misafir@example.com trial 2 d'), /misafir@example\.com is trial/);
    assert.match(await types('licence can plus'), /active, trial or ended/);

    const now = life.now();
    assert.match(await types('skip 1 h'), /^It is \d\d:\d\d\.$/);
    assert.ok(life.now() - now >= ms('1 h'));
    assert.match(await obey({ ...context, own: false }, 'skip 1 h'), /Only on a server of its own/);
  });

  test('one of them can be played by a real phone and taken back', async () => {
    const guests = new Guests({ life, tell });
    await guests.begin();
    const context = { life, guests, own: true, progress() {} };
    const { ayse } = family.people;
    assert.match(await obey(context, 'play ayse'), /ayse@example\.com/);
    assert.equal(ayse.person, null);
    server.mails('ayse@example.com', '424242');
    await guests.look();
    assert.ok(told.includes('The code for ayse@example.com is 424242.'));
    assert.match(await obey(context, 'go ayse ev'), /A real phone plays Ayşe/);
    assert.match(await obey(context, 'ask can'), /Mehmet asks Can/);
    assert.match(await obey(context, 'who'), /Ayşe .*a real phone/);
    await seconds(60);
    assert.match(await obey(context, 'back ayse'), /Ayşe is back/);
    assert.ok(ayse.able);
    assert.match(await obey(context, 'ask can'), /Ayşe asks Can/);
  });

  test('a later start finds everybody again, tells what happened meanwhile and makes nothing twice', async () => {
    const sizes = () => {
      const kept = Object.entries(server.family()).filter(([, value]) => value instanceof Map);
      return Object.fromEntries(kept.map(([key, { size }]) => [key, size]));
    };
    life.over = true;
    family.run.end();
    server.passes('3 h');
    const { doses: _, ...before } = sizes();
    const points = server.positions.length;
    const last = Date.parse(server.beats.at(-1).at);
    const old = family.id;
    server.family().name = 'Bizimkiler'; // what somebody may have done in the app
    server.family().members[3].displayName = 'Cano';

    family = await arrive(server.api, tell);
    const { seen, since } = await family.look();
    assert.ok(Math.abs(seen - last) < ms('16 min') && since < seen - ms('2 d'));
    life = await comeBack(family, { tell, seen });
    assert.equal(family.id, old);
    assert.deepEqual(life.troubles, []);
    const { doses, ...now } = sizes();
    assert.deepEqual(now, before);
    assert.ok(doses > 0);
    assert.equal(server.devices(), 6, 'they came with other phones');
    const late = server.positions.slice(points).filter(({ at }) => Date.parse(at) < life.now() - ms('5 min'));
    assert.ok(late.length > 5, `${late.length} positions of the time away`);
    assert.ok(late.every(({ at }) => Date.parse(at) >= seen));
  });

  test('what was missed while this PC slept is not said all at once, and a typed mood stays', async () => {
    const said = () => [...server.family().messages.values()].map(({ body }) => body);
    const missed = content.chat('2026-12-31').filter(({ time }) => time > '16:00' && time < '17:00').map(({ text }) => text);
    assert.ok(missed.length > 3 && timeOf(life.now(), ZONE) < '16:00');
    await family.run.world.pass(momentOf('2026-12-31', '17:30', ZONE) - life.now());
    await life.step();
    assert.ok(!missed.some((text) => said().includes(text)));
    await family.people.kemal.phone.pause(); // he takes his medicine all the same
    await life.pass(momentOf('2026-12-31', '18:30', ZONE));
    assert.match(await obey({ life }, 'dose nermin'), /has taken Tansiyon ilacı, due at 21:00/);
    await life.pass(momentOf('2026-12-31', '21:30', ZONE));
    assert.ok(said().includes('Aşağıdayım, acele etmeyin'), 'later they write again');
    const { moods, doses } = server.family();
    assert.equal(doses.get(`${idOf(family.people.kemal.id, 'Kolesterol ilacı')}_2026-12-31_21:00`).state, 'taken');
    assert.deepEqual(['can', 'ayse'].map((who) => moods.get(`${family.people[who].id} 2026-12-31`).level), [2, 4]);
  });

  test('lives in real time and says when the server is away', async () => {
    const guests = new Guests({ life, tell });
    await guests.begin();
    life.aloud = true;
    told.length = 0;
    const living = life.live(() => guests.look());
    assert.match(await life.turn(() => obey({ life, guests }, 'say zeynep Mutlu yıllar')), /Zeynep: Mutlu yıllar/);
    await server.stop();
    for (let tries = 0; !told.length && tries < 60; tries++) await sleep('100 ms');
    assert.match(told[0], /The server does not answer/);
    life.over = true;
    family.run.end();
    await living;
  });
});

/**
 * Just enough of a server for the family to live on. It keeps what it is given and passes messages on, and knows no rules:
 * whether the real one agrees, only the real one can tell.
 */
async function pretendServer() {
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const mails = [];
  const users = new Map(); //      address → { id, email, displayName }
  const phones = new Map(); //     device token → { email, installId, socket, waiting }
  const sessions = new Map(); //   access token → address
  const families = new Map();
  const log = { positions: [], fences: [], beats: [], pressed: [], greetings: [] };
  let version = 1;
  let refused = null; //           the end of a path whose next call is refused

  const only = () => [...families.values()][0];
  const memberOf = (email) => only()?.members.find(({ userId }) => userId === users.get(email)?.id);
  const phonesOf = (memberId) => [...phones.values()].filter(({ email }) => memberOf(email)?.id === memberId);

  function send(memberId, type, data, more = {}) {
    const envelope = {
      v: 1, id: randomUUID(), type, familyId: only().id, memberId, at: iso(now()), expiresAt: null, priority: 'normal',
      notify: null, data, ...more,
    };
    for (const phone of phonesOf(memberId)) {
      if (phone.socket) phone.socket.write(frame({ type: 'envelope', envelope }));
      else phone.waiting.push(envelope);
    }
  }
  /** Every phone fetches its configuration again. */
  const changed = () => {
    version++;
    for (const { id } of only()?.members ?? []) send(id, 'config.changed', { version: current() });
  };
  const everybodyBut = (id) => only().members.filter((one) => one.id !== id).map((one) => one.id);
  const chat = (message) => {
    only().messages.set(message.id, message);
    const link = `/chat/${message.conversationId}`;
    const notify = { channel: 'chat', title: '', body: message.body, tag: 'chat', link, actions: [] };
    for (const id of everybodyBut(message.fromId)) if (!message.to || message.to === id) send(id, 'chat', {}, { notify });
    return message;
  };
  const question = (fromId, toId, id = randomUUID()) => {
    const checkin = { id, fromIds: [fromId], toId, askedAt: now(), state: 'open', note: null };
    only().checkins.set(id, checkin);
    const data = { checkinId: id, level: 1, okToken: `ok:${id}`, helpToken: `help:${id}` };
    send(toId, 'checkin.ask', data, { notify: { channel: 'checkin', tag: id, actions: [] } });
    return checkin;
  };
  const siren = (fromId, memberIds, message, id = randomUUID()) => {
    const data = { sirenId: id, round: 1, message, answerToken: `here:${id}` };
    for (const to of memberIds) send(to, 'siren.start', data, { priority: 'critical' });
    return { id, fromId, message, targets: memberIds.map((memberId) => ({ memberId, state: 'ringing' })) };
  };
  const sos = (memberId, id = randomUUID(), kind = 'sos') => {
    const data = { sosId: id, kind, comingToken: `coming:${id}`, seenToken: `seen:${id}` };
    for (const to of everybodyBut(memberId)) send(to, 'sos.start', data, { priority: 'critical' });
    return { id, kind, responses: everybodyBut(memberId).map((one) => ({ memberId: one })) };
  };

  /** All doses of a member between two days, as the medicines say. */
  function doses(memberId, from, to) {
    const found = [];
    for (const { id, memberId: of, name, times, days: when, startDate } of only()?.meds.values() ?? []) {
      if (of !== memberId) continue;
      for (let day = from < startDate ? startDate : from; day <= to; day = addDays(day, 1)) {
        if (when.kind === 'weekdays' && !when.list.includes(weekday(day))) continue;
        for (const time of times) {
          const at = momentOf(day, time, ZONE);
          const key = `${id}_${day}_${time}`;
          const state = only().doses.get(key)?.state ?? (at > now() ? 'upcoming' : at > now() - ms('1 h') ? 'due' : 'missed');
          found.push({ id: key, medId: id, memberId, dueAt: iso(at), state, name });
        }
      }
    }
    return found.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  const licences = new Map();
  const config = (email) => {
    const me = memberOf(email);
    const today = dayOf(now(), ZONE);
    const coming = me ? doses(me.id, today, addDays(today, 2)).filter(({ state }) => ['upcoming', 'due'].includes(state)) : [];
    const [next] = coming.map(({ id, name, dueAt }) => ({ doseId: id, title: name, at: dueAt }));
    return {
      version: current(), serverTime: iso(now()), lang: 'tr', off: licences.get(email) === 'ended',
      owner: { userId: users.get(email).id, families: me ? [{ familyId: only().id, memberId: me.id }] : [] },
      tracking: { enabled: true, movingIntervalSec: 45, movingDistanceM: 75, live: null },
      geofences: [...only()?.places.values() ?? []].map(({ id, lat, lng, radiusM }) => ({ placeId: id, lat, lng, radiusM })),
      sos: { activeId: null, serverTimeoutMs: 8000, smsRecipients: [], silentSmsRecipients: [] },
      reminders: coming.map(({ id, dueAt, name }) => ({
        id, at: dueAt, kind: 'dose', title: name, body: '1 tablet', repeatEveryMin: 10,
        expiresAt: iso(Date.parse(dueAt) + ms('2 h')),
        actions: [{ id: 'taken', label: 'Aldım', kind: 'server', token: `taken:${id}` }],
      })),
      summary: me && { familyId: only().id, meId: me.id, nextDose: next },
    };
  };
  /** Another one on every day, because the reminders reach only a few days ahead. */
  const current = () => version * 1000 + Math.floor(now() / ms('1 d')) % 1000;

  const state = (email) => ({
    family: { id: only().id, name: only().name },
    me: memberOf(email).id,
    members: only().members.map((member) => {
      const seen = log.beats.findLast(({ memberId }) => memberId === member.id);
      return { ...member, presence: { state: 'ok', lastSeenAt: seen?.at ?? null, battery: seen?.battery ?? null } };
    }),
  });
  const join = ({ id: userId, displayName }, role, relation = null) => {
    const member = { id: randomUUID(), userId, status: 'active', displayName, role, relation, joinedAt: iso(now()) };
    only().members.push(member);
    changed();
    const notify = { channel: 'family', tag: member.id, link: '/home', actions: [] };
    for (const id of everybodyBut(member.id)) send(id, 'member', {}, { notify });
    return member;
  };
  const press = ({ token, at }) => {
    log.pressed.push(token);
    const [what, id] = token.split(/:(.*)/);
    if (what === 'taken') only().doses.set(id, { state: 'taken', at });
    if (what === 'ok' || what === 'help') Object.assign(only().checkins.get(id), { state: what, answeredAt: now() });
  };

  const mail = (to, code) => mails.unshift({ at: iso(now()), to, kind: 'otp', code });

  /** By method and path. `email` is who asks, `ids` what the path names. */
  const routes = [
    ['GET /health', () => ({})],
    ['GET /dev/mail', ({ query }) => ({ items: mails.filter(({ to }) => to === query.to) })],
    ['GET /dev/clock', () => ({ now: iso(now()) })],
    ['POST /dev/clock', ({ body }) => {
      ahead = body.to ? Date.parse(body.to) - Date.now() : ahead + body.advanceSec * 1000;
      return { now: iso(now()) };
    }],
    ['POST /dev/licence', ({ body }) => {
      licences.set(body.email, body.state);
      changed();
    }],
    ['POST /auth/otp', ({ body }) => void mail(body.email, String(100_000 + mails.length))],
    ['POST /auth/verify', ({ body }) => {
      const { email, device } = body;
      if (!users.has(email)) users.set(email, { id: randomUUID(), email, displayName: null });
      const [accessToken, deviceToken] = [randomUUID(), randomUUID()];
      sessions.set(accessToken, email);
      for (const [token, phone] of phones) if (phone.installId === device.installId) phones.delete(token);
      phones.set(deviceToken, { email, installId: device.installId, socket: null, waiting: [] });
      const accessExpiresAt = iso(now() + ms('300 d'));
      return { accessToken, accessExpiresAt, refreshToken: '', deviceId: '', deviceToken, user: users.get(email) };
    }],
    ['POST /auth/logout', ({ email }) => {
      for (const [token, phone] of phones) if (phone.email === email) phones.delete(token);
    }],
    ['GET /me', ({ email }) => {
      const { id, role } = memberOf(email) ?? {};
      const memberships = id ? [{ family: { id: only().id, name: only().name }, memberId: id, role }] : [];
      return { user: users.get(email), memberships };
    }],
    ['PATCH /me', ({ email, body }) => Object.assign(users.get(email), body)],
    ['PUT /me/consents/:kind', () => ({})],
    ['POST /families', ({ email, body }) => {
      const kept = 'places lists events meds doses messages checkins moods trips timers sirens invites other'.split(' ');
      families.set(body.id, { ...body, members: [], ...Object.fromEntries(kept.map((name) => [name, new Map()])) });
      for (const kind of ['shopping', 'tasks']) keep(only().lists, { id: randomUUID(), kind, title: '', items: new Map() });
      join(users.get(email), 'owner');
      return state(email);
    }],
    ['POST /invites/:code/accept', ({ email, ids }) => {
      const invite = only().invites.get(ids[0]);
      invite.usedAt = iso(now());
      join(users.get(email), invite.role, invite.relation);
      return state(email);
    }],
    ['GET /families/:fid', ({ email }) => state(email)],
    ['POST /families/:fid/invites', ({ body }) => {
      const code = createHash('sha256').update(randomUUID()).digest('hex').slice(0, 6).toUpperCase();
      const [url, expiresAt] = [`https://www.fambrella.online/i/${code}`, iso(now() + ms('2 d'))];
      only().invites.set(code, { memberId: null, email: null, usedAt: null, ...body, code, url, expiresAt });
      return only().invites.get(code);
    }],
    ['PATCH /families/:fid/members/:mid', ({ ids, body }) =>
      Object.assign(only().members.find(({ id }) => id === ids[1]), body)],
    ['GET /families/:fid/members/:mid/safety', () => ({
      inactivity: { enabled: false, hours: 4 }, crash: { enabled: false }, unreachable: { tellClose: false },
    })],
    ['GET /families/:fid/conversations', () => ({ items: [{ id: only().id, kind: 'family' }] })],
    ['POST /families/:fid/conversations', ({ email, body }) => ({
      id: [memberOf(email).id, body.memberId].sort().join('_').slice(0, 60), kind: 'direct',
    })],
    ['GET /families/:fid/conversations/:id/messages', ({ ids }) => {
      const all = [...only().messages.values()].filter(({ conversationId }) => conversationId === ids[1]);
      return { items: all.reverse().slice(0, 50).map(({ readBy, ...message }) => message) };
    }],
    ['POST /families/:fid/conversations/:id/messages', ({ email, ids, body }) => only().messages.get(body.id) ??
      chat({ ...body, conversationId: ids[1], fromId: memberOf(email).id, at: iso(now()), readBy: new Set() })],
    ['POST /families/:fid/conversations/:id/read', ({ email, ids, body }) => {
      const last = only().messages.get(body.messageId);
      for (const message of only().messages.values()) {
        if (message.conversationId === ids[1] && message.at <= last.at) message.readBy.add(memberOf(email).id);
      }
    }],
    ['POST /families/:fid/checkins', ({ email, body }) => ({
      items: body.memberIds.map((to) => question(memberOf(email).id, to, body.id)),
    })],
    ['POST /families/:fid/checkins/:id/answer', ({ ids, body: { answer, note } }) =>
      Object.assign(only().checkins.get(ids[1]), { state: answer, note, answeredAt: now() })],
    ['POST /families/:fid/sirens', ({ email, body }) => siren(memberOf(email).id, body.memberIds, body.message, body.id)],
    ['GET /families/:fid/doses', ({ query }) => ({ items: doses(query.memberId, query.from, query.to) })],
    ['POST /families/:fid/doses/:id', ({ ids, body }) => void only().doses.set(ids[1], body)],
    ['GET /families/:fid/moods', ({ query }) => ({
      items: [...only().moods.values()].filter(({ day }) => day >= query.from && day <= query.to),
    })],
    ['PUT /families/:fid/mood', ({ email, body }) => {
      const memberId = memberOf(email).id;
      only().moods.set(`${memberId} ${body.day}`, { memberId, ...body });
    }],
    ['POST /families/:fid/lists', ({ body }) => keep(only().lists, { ...body, items: new Map() })],
    ['PATCH /families/:fid/lists/:id', ({ ids, body }) => Object.assign(only().lists.get(ids[1]), body)],
    ['POST /families/:fid/lists/:id/items', ({ ids, body }) => keep(only().lists.get(ids[1]).items, body)],
    ['PATCH /families/:fid/lists/:id/items/:item', ({ ids, body: { done, at } }) =>
      Object.assign(only().lists.get(ids[1]).items.get(ids[2]), { doneAt: done ? at : null })],
    ['POST /families/:fid/ok', ({ body }) => void log.greetings.push(body.note)],
    ['POST /families/:fid/:things', ({ ids, body }) => {
      const thing = keep(only()[ids[1]], body);
      if (['places', 'meds'].includes(ids[1])) changed();
      return thing;
    }],
    ['GET /families/:fid/:things', ({ ids }) => ({ items: [...only()[ids[1]].values()] })],
    ['PUT /families/:fid/.*', () => ({})],
    ['POST /families/:fid/.*', () => ({})],

    ['GET /device/config', ({ email }) => config(email)],
    ['GET /device/envelopes', ({ phone }) => ({ items: phone.waiting.splice(0) })],
    ['POST /device/heartbeat', ({ email, phone, body }) => {
      log.beats.push({ memberId: memberOf(email)?.id, ...body });
      return { configVersion: current(), live: null, envelopes: phone.waiting.splice(0, 20) };
    }],
    ['POST /device/locations', ({ email, phone, body }) => {
      const memberId = memberOf(email)?.id;
      log.positions.push(...body.points.map((point) => ({ memberId, ...point })));
      log.beats.push({ memberId, at: iso(now()), battery: body.battery });
      return { configVersion: current(), live: null, envelopes: phone.waiting.splice(0, 20) };
    }],
    ['POST /device/geofence', ({ email, body }) => {
      const memberId = memberOf(email).id;
      log.fences.push(...body.events.map((event) => ({ memberId, ...event })));
    }],
    ['POST /device/actions', ({ body }) => {
      press(body);
      return { ok: true };
    }],
    ['POST /device/sos', ({ email, body }) => ({ items: [sos(memberOf(email).id, body.id, body.kind)] })],
    ['POST /device/.*', () => undefined],
  ].map(([route, answer]) => {
    const [method, path] = route.split(' ');
    return { method, path: new RegExp(`^/v1${path.replace(/:\w+/g, '([^/]+)')}$`), answer };
  });
  const keep = (things, thing) => things.get(thing.id) ?? things.set(thing.id, thing).get(thing.id);

  const failure = (status, code, message = '') => ({ status, body: { error: { code, message, details: {} } } });

  function call(method, address, headers, body) {
    const url = new URL(address, 'http://pretend');
    const [kind, token] = (headers.authorization ?? '').split(' ');
    const phone = kind === 'Device' ? phones.get(token) : null;
    const email = phone?.email ?? sessions.get(token);
    const secret = /^\/v1\/(me|families|invites|device)\b/.test(url.pathname);
    if (secret && !email) return failure(401, 'unauthorized');
    if (refused && url.pathname.endsWith(refused)) {
      refused = null;
      return failure(409, 'conflict');
    }
    for (const { method: wanted, path, answer } of routes) {
      const match = method === wanted && path.exec(url.pathname);
      if (!match) continue;
      const query = Object.fromEntries(url.searchParams);
      const given = answer({ query, email, phone, body, ids: match.slice(1).map(decodeURIComponent) });
      return given === undefined ? { status: 204 } : { status: 200, body: given };
    }
    return failure(404, 'not_found', `${method} ${url.pathname}`);
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const given = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    const { status, body } = call(req.method, req.url.replace(/^\/health/, '/v1/health'), req.headers, given);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body && JSON.stringify(body));
  });

  const sockets = new Set();
  server.on('upgrade', (req, socket) => {
    const phone = phones.get(req.headers.authorization?.split(' ')[1]);
    if (!phone || !req.url.startsWith('/v1/device/ws')) return socket.destroy();
    const key = `${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
    socket.write([
      'HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${createHash('sha1').update(key).digest('base64')}`, '', '',
    ].join('\r\n'));
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => {
      sockets.delete(socket);
      if (phone.socket === socket) phone.socket = null;
    });
    let rest = Buffer.alloc(0);
    socket.on('data', (data) => {
      rest = Buffer.concat([rest, data]);
      for (let message; (message = unframe(rest));) {
        rest = rest.subarray(message.length);
        if (message.closes) return socket.end();
        const { type, id, method, path, body } = JSON.parse(message.text);
        if (type === 'hello') {
          phone.socket = socket;
          const welcome = { type: 'welcome', serverTime: iso(now()), keepaliveSec: 240, configVersion: current(), live: null };
          socket.write(frame(welcome));
          for (const envelope of phone.waiting.splice(0)) socket.write(frame({ type: 'envelope', envelope }));
        }
        if (type !== 'call') continue;
        socket.write(frame({ type: 'result', id, body: null, ...call(method, `/v1${path}`, req.headers, body) }));
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const guest = (id) => only().members.find((member) => member.id === id);
  return {
    api: `http://127.0.0.1:${server.address().port}`,
    ...log,
    family: only,
    devices: () => new Set([...phones.values()].map(({ installId }) => installId)).size,
    passes: (time) => (ahead += ms(time)),
    mails: mail,
    /** A real person comes in through the app, and does things there. */
    joins: (displayName) => join({ id: randomUUID(), displayName }, 'adult').id,
    says: (id, body) => chat({
      id: randomUUID(), body, conversationId: only().id, fromId: guest(id).id, at: iso(now()), readBy: new Set(),
    }),
    asks: (id, toId) => question(guest(id).id, toId).id,
    rings: (id, toId) => siren(guest(id).id, [toId], 'Beni ara').id,
    sos: (id) => sos(guest(id).id).id,
    refuses: (path) => (refused = path),
    stop: async () => {
      if (!server.listening) return;
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

/** One text frame, unmasked as a server sends it. */
function frame(object) {
  const text = Buffer.from(JSON.stringify(object));
  if (text.length < 126) return Buffer.concat([Buffer.from([0x81, text.length]), text]);
  const head = Buffer.alloc(text.length < 65_536 ? 4 : 10);
  head[0] = 0x81;
  head[1] = head.length === 4 ? 126 : 127;
  if (head.length === 4) head.writeUInt16BE(text.length, 2);
  else head.writeBigUInt64BE(BigInt(text.length), 2);
  return Buffer.concat([head, text]);
}

/** The first frame of what a phone has sent, or null while it is not complete. */
function unframe(bytes) {
  if (bytes.length < 6) return null;
  let size = bytes[1] & 0x7f;
  let start = 2;
  if (size === 126) [size, start] = [bytes.readUInt16BE(2), 4];
  else if (size === 127) [size, start] = bytes.length < 14 ? [Infinity, 10] : [Number(bytes.readBigUInt64BE(2)), 10];
  const length = start + 4 + size;
  if (bytes.length < length) return null;
  const mask = bytes.subarray(start, start + 4);
  const text = Buffer.from(bytes.subarray(start + 4, length)).map((byte, i) => byte ^ mask[i % 4]).toString();
  return { length, text, closes: (bytes[0] & 0x0f) === 8 };
}
