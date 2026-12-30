// What belongs to the Yılmaz family: people, places, medicines, lists, appointments, moods and what they write. They write
// Turkish, as a family in Istanbul does. All of them are invented, and their numbers belong to nobody.

import { addDays, weekday } from '../lib/time.mjs';
import { chance, happens, pageOf, week } from './days.mjs';
import { SPOTS } from './tracks.mjs';

export const FAMILY = 'Yılmaz ailesi';

export const PEOPLE = {
  ayse: { role: 'owner', relation: 'Anne', color: 2, birthDate: '1985-04-18', phone: 'Galaxy S25' },
  mehmet: { role: 'admin', relation: 'Baba', color: 5, birthDate: '1982-09-07', phone: 'Pixel 9' },
  zeynep: { role: 'child', relation: null, color: 4, birthDate: '2010-01-17', phone: 'Galaxy A55' },
  can: { role: 'child', relation: null, color: 7, birthDate: '2013-06-03', phone: 'Redmi Note 13' },
  nermin: { role: 'elder', relation: 'Anneanne', color: 1, birthDate: '1954-05-12', phone: 'Galaxy A16', simpleMode: true },
  kemal: { role: 'elder', relation: 'Dede', color: 6, birthDate: '1952-02-24', phone: 'Galaxy A35' },
};

const at = (place) => ({ lat: SPOTS[place][0], lng: SPOTS[place][1] });

export const PLACES = {
  home: { name: 'Ev', kind: 'home', radiusM: 100, ...at('home') },
  school: { name: 'Okul', kind: 'school', radiusM: 120, ...at('school') },
  primary: { name: 'Ortaokul', kind: 'school', radiusM: 120, ...at('primary') },
  office: { name: 'Ofis', kind: 'work', radiusM: 120, ...at('office') },
  work: { name: 'Karaköy', kind: 'work', radiusM: 150, ...at('work') },
  kuzguncuk: { name: 'Kuzguncuk', kind: 'other', radiusM: 150, ...at('kuzguncuk') },
  court: { name: 'Spor salonu', kind: 'other', radiusM: 150, ...at('court') },
};

/** What the other spots of the ways are called. */
export const ELSEWHERE = {
  market: 'Kadıköy Çarşısı', bahariye: 'Bahariye', park: 'Yoğurtçu Parkı', library: 'Moda Kütüphanesi', shore: 'Moda Sahili',
  kadikoy: 'Kadıköy İskelesi', karakoy: 'Karaköy İskelesi', uskudar: 'Üsküdar İskelesi', tea: 'Çay bahçesi',
  grove: 'Fethi Paşa Korusu', stop: 'Üsküdar durağı', bazaar: 'Üsküdar Çarşısı', doctor: 'Aile Sağlığı Merkezi',
};

export const nameOf = (place) => PLACES[place]?.name ?? ELSEWHERE[place];

/** Who wants to hear about whose coming and going: `[listener, place, comes, goes]`. */
export const ALERTS = [
  ['ayse', 'home', ['mehmet', 'zeynep', 'can'], ['can']],
  ['ayse', 'school', ['zeynep'], []],
  ['ayse', 'primary', ['can'], ['can']],
  ['ayse', 'court', ['zeynep'], ['zeynep']],
  ['ayse', 'kuzguncuk', ['nermin', 'kemal'], []],
  ['mehmet', 'home', ['zeynep', 'can'], []],
  ['mehmet', 'court', [], ['zeynep']],
  ['nermin', 'kuzguncuk', ['ayse', 'mehmet', 'kemal'], []],
];

/** Who hears first when something is wrong with somebody. */
export const CLOSE = {
  ayse: ['mehmet', 'zeynep'],
  mehmet: ['ayse'],
  zeynep: ['ayse', 'mehmet'],
  can: ['ayse', 'mehmet'],
  nermin: ['ayse', 'kemal'],
  kemal: ['ayse', 'nermin'],
};

/** Ayşe's sister, for everybody in their own words. */
export const SELIN = {
  name: 'Selin', phone: '+905550000008',
  relation: { ayse: 'Kardeş', mehmet: 'Baldız', zeynep: 'Teyze', can: 'Teyze', nermin: 'Kızı', kemal: 'Kızı' },
};

/** Only what differs from the defaults of the server. */
export const SAFETY = {
  nermin: { inactivity: { enabled: true, hours: 4, from: '09:00', to: '22:00' }, unreachable: { tellClose: true } },
  kemal: { inactivity: { enabled: true, hours: 4, from: '09:00', to: '22:00' }, unreachable: { tellClose: true } },
  mehmet: { crash: { enabled: true, sensitivity: 'normal' } },
};

export const QUICK_REPLIES = {
  ayse: ['Yoldayım', 'Geldim', '5 dakikaya oradayım', 'Toplantıdayım, arayacağım', 'Tamam', 'Eve gelince konuşuruz'],
  mehmet: ['Vapurdayım', 'Geldim', '5 dakikaya oradayım', 'Seni arayacağım', 'Tamam', 'Bir şey lazım mı?'],
  zeynep: ['yoldayım', 'geldim', 'dersteyim', '5 dk', 'tamam', 'arayamam yaz'],
  can: ['geldim', 'parktayım', 'tamam', 'açım', 'şarjım az'],
  nermin: ['İyiyim', 'Evdeyim', 'Korudayım', 'Beni arar mısın?', 'Tamam yavrum'],
  kemal: ['İyiyim', 'Çay bahçesindeyim', 'Eve dönüyorum', 'Tamam', 'Beni arayın'],
};

/** `left` is what is in the box today; what is taken in the week before comes on top of it. */
export const MEDICINES = [
  {
    of: 'nermin', name: 'Tansiyon ilacı', dose: '1 tablet', times: ['09:00', '21:00'], days: { kind: 'daily' },
    note: 'Yemekten sonra, bol suyla', stock: { left: 8, perDose: 1, warnDays: 5 },
  },
  {
    of: 'nermin', name: 'Kalsiyum', dose: '1 tablet', times: ['13:00'], days: { kind: 'weekdays', list: [1, 3, 5] },
    note: 'Yemekle birlikte', stock: { left: 18, perDose: 1, warnDays: 5 },
  },
  {
    of: 'kemal', name: 'Kolesterol ilacı', dose: '1 tablet', times: ['21:00'], days: { kind: 'daily' },
    note: null, stock: { left: 21, perDose: 1, warnDays: 5 },
  },
  {
    of: 'ayse', name: 'Magnezyum', dose: '1 tablet', times: ['22:00'], days: { kind: 'daily' },
    note: 'Yatmadan önce', stock: { left: 12, perDose: 1, warnDays: 5 },
  },
];

/** What is in a new box. */
export const BOX = 28;

/** Whether somebody takes a dose, and how many minutes after its time. */
export function habit(who, name, day, time) {
  if (who === 'nermin' && name === 'Tansiyon ilacı') {
    if (weekday(day) === 6 && time === '09:00') return { state: 'taken', after: 80 }; // the phone was in the hall
    if (weekday(day) === 7 && time === '21:00') return { state: 'skipped', after: 6 };
    if (weekday(day) === 2 && time === '21:00') return null; // asleep in front of the television
  }
  return { state: 'taken', after: 1 + Math.round(8 * chance(who, name, day, time)) };
}

export const HEALTH_CARDS = {
  nermin: {
    bloodType: 'A+', allergies: ['Penisilin'], conditions: ['Yüksek tansiyon'],
    notes: 'Sol kulağım az işitir, lütfen sağ tarafımdan konuşun.', includeMeds: true, showOnLockScreen: true,
  },
  kemal: {
    bloodType: 'B+', allergies: [], conditions: ['Yüksek kolesterol', 'Kalp pili'],
    notes: 'Kalp pilim var, MR çekilemez.', includeMeds: true, showOnLockScreen: true,
  },
  ayse: {
    bloodType: 'A+', allergies: ['Arı sokması'], conditions: ['Astım'],
    notes: 'Astım spreyim çantamın ön gözünde.', includeMeds: true, showOnLockScreen: true,
  },
};

/** Lists as they stand today: who wrote it down, what, how much, and who ticked it when. Days count from today. */
export function lists(today) {
  const newYear = today.slice(5) >= '12-15' && today.slice(5) <= '12-31';
  const monday = 8 - weekday(today);
  return [
    {
      key: 'market', by: 'ayse', kind: 'shopping', title: 'Market', items: [
        { text: 'Süt', amount: '2 L', by: 'mehmet' }, { text: 'Ekmek', amount: '2' }, { text: 'Yumurta', amount: '10’lu' },
        { text: 'Domates', amount: '1 kg' }, { text: 'Beyaz peynir', amount: '500 g' },
        { text: 'Çay', amount: '1', by: 'mehmet' }, { text: 'Bulaşık deterjanı', amount: '1' },
        { text: 'Çilekli süt', amount: '4', by: 'can' }, { text: 'Mandalina', amount: '2 kg', done: ['ayse', -2, '18:04'] },
        { text: 'Yoğurt', amount: '1 kg', done: ['mehmet', -1, '18:06'] },
      ],
    },
    {
      key: 'tasks', by: 'ayse', kind: 'tasks', title: 'Yapılacaklar', items: [
        { text: 'Kombi servisini ara', for: 'ayse', due: 0 },
        { text: 'Eczaneden tansiyon ilacını al', for: 'mehmet', due: 1 },
        { text: 'Odanı topla', for: 'can', due: 1 },
        { text: 'Dönem ödevini teslim et', by: 'zeynep', for: 'zeynep', due: monday },
        { text: 'Balkon kapısını tamir ettir' },
        { text: 'Can’ın forma parasını yatır', for: 'mehmet', due: -2, done: ['mehmet', -2, '20:52'] },
        { text: 'Aidatı öde', for: 'ayse', due: -3, done: ['ayse', -4, '12:57'] },
      ],
    },
    newYear ? {
      key: 'table', by: 'nermin', kind: 'shopping', title: 'Yılbaşı alışverişi', items: [
        { text: 'Hindi', amount: '4 kg' }, { text: 'Pirinç', amount: '1 kg' }, { text: 'Nar', amount: '3' },
        { text: 'Maden suyu', amount: '6' }, { text: 'Kuruyemiş', amount: '500 g', for: 'mehmet' },
        { text: 'Peçete', amount: '1 paket', for: 'zeynep' },
        { text: 'Beyaz peynir', amount: '1 kg', done: ['kemal', -1, '12:08'] },
        { text: 'Yoğurt', amount: '2 kg', done: ['nermin', -1, '10:58'] },
        { text: 'Mum', amount: '8', by: 'zeynep', done: ['zeynep', -3, '17:21'] },
      ],
    } : {
      key: 'table', by: 'nermin', kind: 'shopping', title: 'Çarşamba sofrası', items: [
        { text: 'Yufka', amount: '6' }, { text: 'Kıyma', amount: '750 g' }, { text: 'Maden suyu', amount: '6' },
        { text: 'Süzme yoğurt', amount: '1 kg', for: 'mehmet' },
        { text: 'Nane', amount: '1 demet', done: ['nermin', -1, '10:58'] },
      ],
    },
  ];
}

const REPEATED = [
  {
    key: 'dinner', by: 'nermin', weekday: 3, title: 'Akşam yemeği', kind: 'other', time: ['19:30', '22:00'],
    place: 'Kuzguncuk', who: ['ayse', 'mehmet', 'zeynep', 'can', 'nermin', 'kemal'], notes: null, remindMin: [120],
  },
  {
    key: 'volleyball-2', by: 'zeynep', weekday: 2, title: 'Voleybol antrenmanı', kind: 'other', time: ['16:45', '18:00'],
    place: 'Spor salonu', who: ['zeynep'], notes: null, remindMin: [60],
  },
  {
    key: 'volleyball-4', by: 'zeynep', weekday: 4, title: 'Voleybol antrenmanı', kind: 'other', time: ['16:45', '18:00'],
    place: 'Spor salonu', who: ['zeynep'], notes: null, remindMin: [60],
  },
];

const BIRTHDAYS = {
  ayse: 'Ayşe’nin doğum günü', mehmet: 'Mehmet’in doğum günü', zeynep: 'Zeynep’in doğum günü', can: 'Can’ın doğum günü',
  nermin: 'Anneannemizin doğum günü', kemal: 'Dedemizin doğum günü',
};

const SINGLE = {
  dentist: {
    by: 'ayse', title: 'Diş hekimi', kind: 'appointment', time: ['15:30', '16:15'], place: 'Bahariye', who: ['can', 'ayse'],
    notes: 'Dolgu', remindMin: [1440, 60],
  },
  doctor: {
    by: 'ayse', title: 'Tansiyon kontrolü', kind: 'appointment', time: ['10:30', '11:00'],
    place: 'Aile Sağlığı Merkezi, Üsküdar', who: ['nermin'], notes: 'Tansiyon defterini yanına al', remindMin: [1440, 60],
    tellClose: true,
  },
  match: {
    by: 'mehmet', title: 'Basketbol maçı', kind: 'other', time: ['11:00', '12:15'], place: 'Spor salonu',
    who: ['can', 'mehmet', 'ayse'], notes: 'Beyaz formalar', remindMin: [1440, 60],
  },
  '12-31 08:30': {
    by: 'ayse', title: 'Kan tahlili', kind: 'appointment', time: ['08:30', '09:00'], place: 'Aile Sağlığı Merkezi, Üsküdar',
    who: ['kemal'], notes: 'Aç karnına', remindMin: [1440, 60], tellClose: true,
  },
  '12-31 20:00': {
    by: 'ayse', title: 'Yılbaşı sofrası', kind: 'other', time: ['20:00', '23:59'], place: 'Bizde',
    who: ['ayse', 'mehmet', 'zeynep', 'can', 'nermin', 'kemal'], notes: null, remindMin: [180],
  },
};

/** What comes round in the calendar, beginning on or after a day: `[{ key, by, day, time | null, title, every, … }]`. */
export function traditions(from) {
  const weekly = REPEATED.map(({ weekday: wanted, ...event }) => (
    { ...event, day: addDays(from, (wanted - weekday(from) + 7) % 7), every: 'week' }
  ));
  const birthdays = Object.entries(BIRTHDAYS).map(([who, title]) => {
    const date = PEOPLE[who].birthDate.slice(5);
    const year = Number(from.slice(0, 4)) + (date < from.slice(5) ? 1 : 0);
    return {
      key: `birthday-${who}`, by: who === 'ayse' ? 'mehmet' : 'ayse', day: `${year}-${date}`, time: null, title,
      kind: 'birthday', place: null, notes: null, remindMin: [1440, 0], every: 'year',
      who: [who], // everybody else is reminded
    };
  });
  return [...weekly, ...birthdays];
}

/** What stands there once, between two days. */
export function appointments(from, to) {
  const found = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    for (const [name, event] of Object.entries(SINGLE)) {
      const fits = name.startsWith('12-31') ? name.startsWith(day.slice(5)) : happens(name, day);
      if (fits) found.push({ ...event, key: `${name}-${day}`, day, every: 'none' });
    }
  }
  return found;
}

/** What they write and feel comes round every two weeks. */
const turn = (day) => (week(day) + 1) % 2;

/** From Monday to Sunday. 0 is a day without an answer. */
const LEVELS = {
  ayse: [3, 3, 4, 4, 3, 4, 5],
  mehmet: [3, 4, 4, 4, 4, 4, 5],
  zeynep: [2, 2, 5, 3, 2, 4, 4],
  can: [0, 4, 4, 5, 4, 5, 5],
  nermin: [4, 0, 5, 3, 4, 3, 4],
  kemal: [0, 3, 4, 3, 0, 3, 4],
};

/** By weekday, some only in one of the two weeks. */
const NOTES = {
  ayse: { 1: 'Yoğun bir gündü', 7: 'Sahil iyi geldi' },
  mehmet: { 3: [null, 'Mantı!'], 7: 'Hep birlikte yürüdük' },
  zeynep: {
    1: ['Matematik bitti, beynim de', 'Yarın yazılı var'], 2: [null, 'Yorgunum'], 3: [null, 'Yazılı bitti'],
    6: 'Kızlarla buluştuk',
  },
  can: { 4: 'Ödevi bitirdim', 5: ['Maçı aldık', null] },
  nermin: { 1: 'Koruda yürüdüm', 3: 'Hepiniz buradaydınız', 4: 'Dizim ağrıyor' },
  kemal: { 2: 'Tavlada yendim', 7: 'Koruya çıktık' },
};

/** `{ level, note, at }`, or null on a day without an answer. */
export function mood(who, day) {
  const today = weekday(day);
  if (day.slice(5) === '12-31') {
    return { level: who === 'can' ? 5 : 4, note: who === 'nermin' ? 'Sofrada yine tamız' : null, at: '21:15' };
  }
  let level = LEVELS[who][today - 1];
  let note = NOTES[who][today] ?? null;
  if (Array.isArray(note)) note = note[turn(day)];
  if (pageOf(who, day) === 'dentist' && who === 'can') [level, note] = [2, 'Dolgu yapıldı'];
  if (pageOf(who, day) === 'match' && who === 'can') [level, note] = [5, 'Kazandık'];
  if (!level) return null;
  const minutes = 15 + Math.round(50 * chance('mood', who, day));
  const late = ['kuzguncuk', 'dentist', 'dinner'].includes(pageOf(who, day)); // they see each other until ten
  return { level, note, at: late ? `22:${20 + Math.round(minutes / 4)}` : `21:${String(minutes % 60).padStart(2, '0')}` };
}

/** What they write on ordinary days, two weeks in turn: when, who, what and, if not to everybody, to whom. */
const CHAT = {
  1: [[
    ['08:42', 'ayse', 'Yazılın kaçıncı ders kuzum', 'zeynep'],
    ['10:26', 'zeynep', 'üçüncü. dua et', 'ayse'],
    ['10:27', 'ayse', 'Ettim bile. Soruları iki kere oku', 'zeynep'],
    ['12:10', 'nermin', 'Korudan döndüm, dizim hiç ağrımadı'],
    ['12:19', 'kemal', 'Ben de çaydan geldim. Kapıda buluştuk.'],
    ['12:36', 'zeynep', 'matematik fena değildi'],
    ['12:41', 'mehmet', 'Senin fena değil dediğin doksan demek'],
    ['17:53', 'ayse', 'Çarşıdayım, ekmek alıyorum. Başka?'],
    ['17:55', 'mehmet', 'Süt bitmiş'],
    ['17:56', 'ayse', 'Listede gördüm, aldım'],
  ], [
    ['10:52', 'nermin', 'Koruya geldim, hava mis gibi'],
    ['12:22', 'ayse', 'Çok kalma anne, akşam serinliyor'],
    ['12:31', 'nermin', 'Döndüm bile, çorba ocakta'],
    ['15:06', 'can', 'parktayım'],
    ['15:09', 'ayse', 'Tamam oğlum, beşte evde ol'],
    ['17:02', 'can', 'çıktım'],
    ['18:14', 'mehmet', 'Vapurdayım, yediye doğru evdeyim'],
  ]],
  2: [[
    ['09:12', 'mehmet', 'Akşam internetçi gelecek, evde olan var mı'],
    ['09:20', 'ayse', 'Altıda evdeyim, yedide gelsin'],
    ['10:44', 'nermin', 'Çarşıda balık çok taze. Size de alayım mı?'],
    ['10:50', 'ayse', 'Siz yiyin anne, biz dün yedik'],
    ['16:21', 'zeynep', 'salondayım'],
    ['16:35', 'kemal', 'Tavlada üç sıfır öndeyim.'],
    ['16:38', 'mehmet', 'Orhan amcaya selam söyle'],
    ['19:41', 'ayse', 'İnternet düzeldi, Can bayram ediyor'],
  ], [
    ['10:41', 'nermin', 'Çarşıdan yufka aldım, yarına börek de var'],
    ['10:47', 'ayse', 'Anne yorma kendini'],
    ['10:49', 'nermin', 'Yormuyorum, otobüsle iki durak'],
    ['15:22', 'can', 'şarj aletimi gören var mı'],
    ['15:48', 'zeynep', 'koltuğun arkasına bak'],
    ['16:52', 'mehmet', 'Bugün erken çıkıyorum, altıda evdeyim'],
    ['18:03', 'zeynep', 'antrenman bitti, yürüyorum'],
    ['20:47', 'can', 'Şarj aletimi buldum'],
    ['21:36', 'ayse', 'Anne dokuz ilacını içtin mi? Telefon alınmadı diyor', 'nermin'],
    ['21:52', 'nermin', 'Televizyonun karşısında uyuyakalmışım. Bu saatten sonra içmeyeyim, sabah devam ederim', 'ayse'],
    ['21:54', 'ayse', 'Tamam annecim, sabah ararım', 'nermin'],
  ]],
  3: [[
    ['11:48', 'nermin', 'Akşama kuru fasulye pilav var, turşuyu da açtım'],
    ['12:23', 'zeynep', 'anneanne sen bir tanesin'],
    ['12:47', 'mehmet', 'Vapurla geliyorum, yediye oradayım'],
    ['13:05', 'ayse', 'Biz altı buçukta çıkarız. Bir şey lazım mı?'],
    ['13:20', 'nermin', 'Siz gelin yeter'],
    ['22:31', 'ayse', 'Eve geldik. Ellerine sağlık anne'],
    ['22:36', 'nermin', 'Afiyet olsun yavrum, çocukları öp'],
  ], [
    ['12:40', 'nermin', 'Akşama mantı açıyorum, hepinizi bekliyorum'],
    ['12:52', 'zeynep', 'Yaşasın! Bol yoğurtlu olsun'],
    ['13:12', 'mehmet', 'Tatlı benden'],
    ['13:13', 'mehmet', '18:30 vapurundayım'],
    ['13:24', 'ayse', 'Biz de altı buçuk gibi çıkarız'],
    ['13:58', 'kemal', 'Acele etmeyin, sofra sizi bekler.'],
    ['22:33', 'ayse', 'Evdeyiz. Mantı efsaneydi anne'],
    ['22:38', 'nermin', 'Afiyet şeker olsun'],
  ]],
  4: [[
    ['10:33', 'nermin', 'Ben koruya çıkıyorum. Kemal Karaköy’e gidecek, haberiniz olsun'],
    ['12:06', 'kemal', 'Karaköy’e indim. Mehmet’le balık yiyeceğiz.'],
    ['12:11', 'nermin', 'Ekmeği az ye Kemal'],
    ['12:39', 'mehmet', 'Merak etme anne, salata da yiyor'],
    ['15:17', 'can', 'eve geldim'],
    ['15:21', 'ayse', 'Aferin oğlum. Dolapta çorba var, ısıt'],
    ['18:06', 'zeynep', 'çıktım, eve yürüyorum'],
    ['19:09', 'can', 'geldim geldim, kulaklık takılıydı'],
    ['19:11', 'zeynep', 'üst komşu bile duydu'],
  ], [
    ['12:08', 'kemal', 'Karaköy’deyim, hava güneşli.'],
    ['12:15', 'mehmet', 'Yarım saate iniyorum baba, bize bir masa tut'],
    ['14:02', 'kemal', 'Eve döndüm. Balık güzeldi.'],
    ['15:18', 'can', 'geldim. açım'],
    ['15:23', 'ayse', 'Fırında börek var kuzum'],
    ['18:40', 'zeynep', 'koç beni ilk altıya aldı'],
    ['18:42', 'mehmet', 'İşte benim kızım'],
    ['18:47', 'nermin', 'Tebrik ederim yavrum, kendine dikkat et'],
  ]],
  5: [[
    ['08:55', 'ayse', 'Akşam çarşıdan geçeceğim, isteği olan?'],
    ['12:05', 'can', 'mandalina. bi de çilekli süt'],
    ['12:21', 'zeynep', 'tarih açıklandı, 88'],
    ['12:33', 'mehmet', 'Aferin kızıma'],
    ['12:40', 'nermin', 'Zihnine sağlık yavrum'],
    ['17:01', 'can', 'maçı aldık 21-18'],
    ['17:06', 'ayse', 'Helal. Terli terli durma, üstünü değiştir'],
    ['18:21', 'ayse', 'Mandalinalar tamam, süt de tamam'],
  ], [
    ['10:35', 'nermin', 'Üsküdar’dayım, pazar çok kalabalık'],
    ['10:40', 'ayse', 'Çantana dikkat et anne'],
    ['12:31', 'mehmet', 'Hafta sonu film gecesi yapalım mı'],
    ['12:35', 'zeynep', 'ben seçerim'],
    ['12:37', 'can', 'hayır ben'],
    ['12:40', 'ayse', 'Kura çekeriz'],
    ['17:20', 'can', 'evdeyim'],
  ]],
  6: [[
    ['10:24', 'nermin', 'Sabah ilacımı unutmuşum, şimdi içtim'],
    ['10:31', 'ayse', 'İyi ki yazdın anne. Mutfağa da bir not asalım mı'],
    ['10:35', 'nermin', 'Telefon söylüyor zaten, ben duymamışım'],
    ['13:52', 'zeynep', 'kızlarla buluştum, altı buçukta çıkarım'],
    ['13:55', 'mehmet', 'Tamam, çıkınca haber ver'],
    ['18:46', 'zeynep', 'geldim'],
  ], [
    ['10:26', 'nermin', 'Sabah ilacımı şimdi içtim, merak etmeyin'],
    ['11:22', 'ayse', 'Çarşıdayız. Zeynep, vitrindeki mavi kazağı buldum'],
    ['11:26', 'zeynep', 'hani şu balıkçı yaka mı'],
    ['11:27', 'ayse', 'O. Bedenin S değil mi'],
    ['11:28', 'zeynep', 'evettt'],
    ['13:49', 'zeynep', 'bahariyedeyiz, altı buçukta çıkarım'],
    ['18:45', 'zeynep', 'evdeyim. kazak çok güzel'],
  ]],
  7: [[
    ['11:12', 'nermin', 'Dedenizle korudayız, iki sincap gördük'],
    ['11:16', 'can', 'ceviz verin'],
    ['11:19', 'nermin', 'Verdik, birini elimden aldı'],
    ['14:41', 'mehmet', 'Sahile iniyoruz. Zeynep, kütüphaneden çıkınca gel istersen'],
    ['14:46', 'zeynep', 'ödev bitmez, siz gidin'],
    ['20:15', 'nermin', 'Çarşambaya ne istersiniz? Şimdiden söyleyin'],
    ['20:21', 'can', 'mantı'],
    ['20:22', 'zeynep', 'mantı'],
    ['20:25', 'mehmet', 'Oy birliğiyle mantı'],
  ], [
    ['11:20', 'kemal', 'Korudayız. Anneanneniz beni geçti.'],
    ['11:24', 'mehmet', 'Şaşırmadık'],
    ['16:31', 'ayse', 'Sahilden döndük, elimiz yüzümüz dondu'],
    ['16:36', 'nermin', 'Ihlamur için hemen'],
    ['20:12', 'nermin', 'Çarşambaya kuru fasulye pişireyim mi?'],
    ['20:18', 'zeynep', 'evet turşu da olsun'],
  ]],
};

/** What takes their place on days that are not like others. */
const CHAT_OF = {
  dentist: [
    ['12:40', 'nermin', 'Akşama mantı açıyorum, hepinizi bekliyorum'],
    ['12:52', 'zeynep', 'Yaşasın! Bol yoğurtlu olsun'],
    ['13:12', 'mehmet', 'Tatlı benden'],
    ['13:13', 'mehmet', '18:30 vapurundayım'],
    ['13:24', 'ayse', 'Dişçiden çıkınca biz de geliriz'],
    ['13:58', 'kemal', 'Acele etmeyin, sofra sizi bekler.'],
    ['16:29', 'can', 'yarım yüzüm yok'],
    ['16:33', 'zeynep', 'akşama geçer. mantıyı yavaş ye'],
    ['22:34', 'ayse', 'Evdeyiz. Ellerine sağlık anne'],
    ['22:39', 'nermin', 'Afiyet şeker olsun'],
  ],
  doctor: [
    ['08:47', 'ayse', 'Anne bugün doktorun var, defterini unutma', 'nermin'],
    ['08:58', 'nermin', 'Çantama koydum bile', 'ayse'],
    ['11:18', 'nermin', 'Doktordan çıktım, tansiyonum 13’e 8'],
    ['11:23', 'ayse', 'Çok iyi. İlaçlar aynı mı?'],
    ['11:26', 'nermin', 'Aynı. Üç ay sonra yine gel dedi'],
    ['11:40', 'kemal', 'Yürüyüşe devam demedi mi?'],
    ['11:43', 'nermin', 'Onu sana da söyledi'],
    ['17:04', 'can', 'eve gidiyorum'],
  ],
  match: [
    ['09:04', 'mehmet', 'Maç on birde. Forma çantada mı Can?'],
    ['09:07', 'can', 'evet ama çorap yok'],
    ['09:09', 'ayse', 'Çamaşırlığın üstünde'],
    ['10:26', 'nermin', 'Sabah ilacımı şimdi içtim. Can’ım, kolay gelsin'],
    ['12:19', 'can', 'kazandıkkk 48-41'],
    ['12:22', 'zeynep', 'helal kardeşim'],
    ['12:26', 'kemal', 'Aslan torunum benim.'],
    ['12:31', 'nermin', 'Kutlarım yavrum. Kek yapıyorum, çarşambaya kalırsa ne âlâ'],
    ['18:46', 'zeynep', 'geldim'],
  ],
  '12-31': [
    ['09:27', 'kemal', 'Kan verdik. Kahvaltıyı hak ettim.'],
    ['09:33', 'ayse', 'Geçmiş olsun babacığım, sonuç ne zaman?'],
    ['09:36', 'kemal', 'Pazartesi.'],
    ['14:12', 'nermin', 'Dolmaları sardım, tatlı da hazır. Elimiz boş gelmeyelim'],
    ['14:18', 'mehmet', 'Yedide kapınızdayım'],
    ['16:41', 'ayse', 'Çarşıdayım, eksik var mı?'],
    ['16:43', 'can', 'cips'],
    ['16:44', 'zeynep', 'mandalina'],
    ['16:46', 'ayse', 'İkisi de tamam'],
    ['18:42', 'mehmet', 'Aşağıdayım, acele etmeyin'],
  ],
  '01-01': [
    ['00:04', 'zeynep', 'mutlu yıllar bizimkiler'],
    ['14:31', 'mehmet', 'Kuzguncuk’a vardık, çay koyuluyor'],
    ['14:36', 'ayse', 'Ellerinize sağlık anne, çok güzel bir geceydi'],
    ['14:44', 'nermin', 'Sağlıkla nice yıllara yavrum'],
  ],
};

const KEMALS_MISTAKE = [
  ['kemal', 'Kusura bakmayın, düğmeyi merak ettim.'],
  ['zeynep', 'dede ödümüzü kopardın'],
  ['ayse', 'Çalıştığını da görmüş olduk babacığım, canın sağ olsun'],
];

/** The conversation of a day: `[{ time, from, to: null | name, text }]`. */
export function chat(day) {
  const occasion = ['dentist', 'doctor', 'match'].find((name) => happens(name, day));
  const lines = CHAT_OF[day.slice(5)] ?? CHAT_OF[occasion] ?? CHAT[weekday(day)][turn(day)];
  return lines.map(([time, from, text, to = null]) => ({ time, from, text, to }));
}

/**
 * What else happens on a weekday: questions, a siren, a trip, a safety timer, a sign of life in the morning. `after` are the
 * minutes until the answer to a question.
 */
const HAPPENINGS = {
  1: [
    { time: '08:10', what: 'ok', from: 'nermin', note: 'Günaydın, ikimiz de iyiyiz' },
    { time: '16:20', what: 'ask', from: 'ayse', to: 'can', after: 2, note: 'Maçtayım' },
  ],
  2: [{ time: '11:20', what: 'ask', from: 'ayse', to: 'kemal', after: 4, note: null }],
  3: [{ time: '14:15', what: 'ask', from: 'ayse', to: 'nermin', after: 7, note: 'Mutfaktaydım, duymadım' }],
  4: [
    { time: '18:07', what: 'trip', from: 'zeynep', dest: 'home', followers: ['ayse', 'mehmet'] },
    { time: '19:05', what: 'siren', from: 'ayse', to: 'can', message: 'Yemek hazır' },
  ],
  5: [{ time: '08:15', what: 'ok', from: 'kemal', note: 'Günaydın' }],
  6: [
    { time: '16:10', what: 'ask', from: 'mehmet', to: 'zeynep', after: 3, note: 'kahve içiyoruz' },
    { time: '18:31', what: 'timer', from: 'zeynep', minutes: 20, note: 'Eve yürüyorum', tell: ['ayse', 'mehmet'] },
  ],
  7: [{ time: '13:20', what: 'ask', from: 'zeynep', to: 'nermin', after: 5, note: 'Yemekteyiz kuzum' }],
};

/** Everything of a day that is more than being somewhere, in order. */
export function happenings(day) {
  const special = ['12-31', '01-01'].includes(day.slice(5));
  const moods = Object.keys(PEOPLE).flatMap((who) => {
    const one = mood(who, day);
    return one ? [{ time: one.at, what: 'mood', from: who, level: one.level, note: one.note }] : [];
  });
  return [
    ...chat(day).map((message) => ({ what: 'say', ...message })),
    ...(special ? [] : HAPPENINGS[weekday(day)]),
    ...moods,
  ].sort((a, b) => a.time.localeCompare(b.time));
}

/** Once, on the second day of the past: an SOS that was none. */
export const mistake = { time: '10:22', from: 'kemal', chat: KEMALS_MISTAKE };

/** What the parents write when an alarm came from somebody. */
export const WORRY = { ayse: 'İyi misin? Arıyorum, aç', mehmet: 'Neredesin, iyi misin? Hemen çıkıyorum' };

/** For whoever joins the family. */
export const WELCOME = { ayse: (name) => `Hoş geldin ${name}`, nermin: () => 'Hoş geldin evladım, sofrada yerin hazır' };

/** What somebody says about what they are doing. */
export const BUSY = {
  class: 'dersteyim, çıkınca yazarım', work: 'İşteyim, birazdan bakarım', volleyball: 'antrenmandayım',
  basketball: 'parktayım, oynuyoruz', match: 'Maçtayız', shopping: 'Çarşıdayım', lunch: 'Yemekteyim', dinner: 'Sofradayız',
  cooking: 'Mutfaktayım, elim hamurlu', walk: 'Yürüyüşteyim', tea: 'Çay bahçesindeyim', backgammon: 'Tavlanın başındayım',
  television: 'Dizi izliyorum', homework: 'ödev yapıyorum', games: 'oyundayım', friends: 'arkadaşlarlayım',
  dentist: 'Dişçideyiz', doctor: 'Doktordayım', 'blood test': 'Kan vermeye geldim', guests: 'Misafirim var',
  newspaper: 'Gazete okuyorum', party: 'Sofradayız', waiting: 'Bekliyorum', 'on the way': 'Yoldayım',
};

/** How somebody names the place where they are. */
const HERE = {
  home: 'Evdeyim', kuzguncuk: 'Kuzguncuk’tayım', school: 'Okuldayım', primary: 'Okuldayım', office: 'Ofisteyim',
  work: 'İşteyim, Karaköy’deyim', market: 'Kadıköy çarşıdayım', bahariye: 'Bahariye’deyim', park: 'Yoğurtçu Parkı’ndayım',
  court: 'Spor salonundayım', library: 'Moda’da kütüphanedeyim', shore: 'Moda sahilindeyim',
  kadikoy: 'Kadıköy iskelesindeyim', karakoy: 'Karaköy’deyim, sahilde', uskudar: 'Üsküdar iskelesindeyim',
  tea: 'Çay bahçesindeyim', grove: 'Korudayım', stop: 'Üsküdar’da duraktayım', bazaar: 'Üsküdar çarşısındayım',
  doctor: 'Sağlık ocağındayım',
};

const TOWARDS = {
  home: 'Eve gidiyorum', kuzguncuk: 'Kuzguncuk’a gidiyorum', school: 'Okula gidiyorum', primary: 'Okula gidiyorum',
  office: 'Ofise gidiyorum', work: 'İşe gidiyorum', market: 'Çarşıya gidiyorum', court: 'Spor salonuna gidiyorum',
  shore: 'Sahile gidiyorum', grove: 'Koruya çıkıyorum', tea: 'Çay bahçesine gidiyorum', bazaar: 'Üsküdar’a gidiyorum',
};

const pick = (seed, ...choices) => choices[Math.floor(chance(seed) * choices.length)];

/** What somebody hears in a message and says to it. `homeAt` is the next arrival at home, as `18:10`. */
const ANSWERS = [
  [/nerede|nerde/, ({ place, goal }) => (place ? HERE[place] : `Yoldayım. ${TOWARDS[goal] ?? 'Birazdan varırım'}`)],
  [/kaçta|ne zaman|gel(iyor|cek|ecek) m/, ({ homeAt }) => (homeAt ? `${homeAt} gibi evdeyim` : 'Evdeyim zaten')],
  [/günaydın/, () => 'Günaydın'],
  [/iyi geceler/, () => 'İyi geceler'],
  [/nasılsın|naber|ne haber|iyi mi/, ({ seed }) => pick(seed, 'İyiyim, sen nasılsın?', 'İyiyim iyiyim, sen?')],
  [/n(e )?apıyor|ne yapıyor/, ({ doing, place }) => BUSY[doing] ?? HERE[place] ?? 'Hiç, dinleniyorum'],
  [/(^| )ara($| )|arar mısın/, ({ doing }) => (BUSY[doing] ? 'Şu an müsait değilim, birazdan ararım' : 'Arıyorum')],
  [/(^| )aç(ım|ız)?($| )|acıktı|yemek/, ({ who }) => FOOD[who] ?? 'Birazdan yeriz'],
  [/sağ ?ol|teşekkür|sağlık/, ({ seed }) => pick(seed, 'Ne demek', 'Rica ederim')],
  [/öptüm|öpüyorum|seviyorum/, () => 'Ben de seni'],
  [/geliyorum|yoldayım|çıktım|geç kal/, ({ seed }) => pick(seed, 'Tamam, dikkat et', 'Tamam, bekliyoruz')],
  [/geldim|vardım|evdeyim/, ({ seed }) => pick(seed, 'Tamam, iyi', 'İyi ki yazdın')],
  [/lazım|ister m|alayım/, ({ who, seed }) => (who === 'can' ? 'Çikolata' : pick(seed, 'Bir ekmek yeter', 'Yok, sağ ol'))],
  [/\?| m[ıiuü]($| )/, ({ doing, seed }) => pick(seed, 'Olur', 'Bence olur', BUSY[doing] ?? 'Olur tabii')],
  [/./, ({ seed }) => (chance(seed, 'glance') < 0.45 ? 'Tamam' : null)],
];

const FOOD = { ayse: 'Dolapta çorba var, ısıt', nermin: 'Gel yavrum, sofra hazır', can: 'Ben de açım' };

/** What somebody writes back, or null when reading it is enough. `person` is `{ who, place, goal, doing, homeAt, seed }`. */
export function reply(text, person) {
  if (person.doing === 'sleep') return null;
  const said = text.toLocaleLowerCase('tr');
  const words = ANSWERS.find(([heard]) => heard.test(said))?.[1](person) ?? null;
  const small = PEOPLE[person.who].role === 'child'; // as the young ones write
  return small && words ? words.toLocaleLowerCase('tr') : words;
}
