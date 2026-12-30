// Slice f-map: home, sharing, history.
import { ALL } from '../lib/looks.mjs';
import { places } from '../lib/maps.mjs';

const free = { top: 138, bottom: 440, left: 0, right: 0 }; // between canopy and sheet
export const views = {
  home: { center: [29.0286, 40.9838], zoom: 14.35, padding: free, themes: ['light', 'dark'], langs: ['tr', 'ar'], spots: { zeynep: [29.0286, 40.9829], can: [29.0232, 40.9852] } },
  gym: { center: [29.0379, 40.9815], zoom: 14.35, padding: free, spots: { zeynep: [29.0379, 40.9802] } },
  office: { center: [29.0276, 40.9916], zoom: 14.35, padding: free, themes: ['light', 'dark'], spots: { ayse: places.office, zeynep: places.school } },
};

export const css = `
.person-head { display: flex; align-items: flex-start; padding-block: 4px 0; padding-inline: 20px 4px; }
.person-head .words { flex: 1; min-width: 0; padding-bottom: 4px; }
.person-head > .iconbtn { margin-top: -8px; } /* level with the title, not with title and line */
.day-head { padding: 0 20px; display: flex; align-items: center; justify-content: space-between; }
.time-row { display: flex; gap: 12px; padding: 8px 20px; align-items: baseline; }
.time-row .what { flex: 1; min-width: 0; }
`;

/** Others first in the family's own order, me last, then the invitation. */
export const everyone = (states = {}) => ['mehmet', 'zeynep', 'can', 'nermin', 'kemal', 'ayse'].map((who) => ({ who, state: states[who] }));

const timeRow = ({ when, what, value, quiet }) => `<div class="time-row${quiet ? ' soft' : ''}"><span class="body num soft when">${when}</span><span class="body what">${what}</span>${value ? `<span class="caption num soft">${value}</span>` : ''}</div>`;

const actions = ({ t }) => [
  ['handWaving', t('Nasılsın?', 'How are you?', 'كيف حالك؟')], ['chatCircle', t('Mesaj', 'Message', 'رسالة')], ['phone', t('Ara', 'Call', 'اتصال')],
  ['navigationArrow', t('Yol tarifi', 'Directions', 'الطريق')], ['siren', t('Siren', 'Siren', 'صفّارة')],
];

/** The person sheet at its middle height: one title, one line, five actions, the day. */
const personSheet = (k, { title, line, day, does = actions(k), height = 358 }) => `<section class="sheet on-map" style="height:${height}px;position:relative;z-index:10;clip-path:inset(-40px 0 0)">
    <div class="handle"></div>
    <header class="person-head"><div class="words"><h1 class="title">${title}</h1><p class="body soft num">${line}</p></div>${k.iconButton('x')}</header>
    <div style="padding:20px 20px 0">${k.rounds(...does)}</div>
    <div class="day-head" style="margin-top:24px"><h2 class="heading">${k.t('Bugün', 'Today', 'اليوم')}</h2>${k.icon('caretRight', { size: 16, cls: 'soft', style: 'margin-inline-end:-4px' })}</div>
    <div style="padding-top:4px">${day.map(timeRow).join('')}</div>
  </section>`;

// The sentence: only for words that are ours (evde, okulda, işte, yolda), never for a name the family chose.
const home = (k) => {
  const { t } = k;
  return `${k.map('home', [{ who: 'can' }, { who: 'zeynep', lit: true }])}
  ${k.canopy(everyone({ nermin: 'lowBattery' }), { lit: 'zeynep' })}${k.statusbar('14:05', { light: true })}<div style="flex:1"></div>
  ${personSheet(k, {
    title: t('Zeynep okulda', 'Zeynep is at school', 'زينب في المدرسة'),
    line: t('5 saattir · Pil %64', 'For 5 hr · Battery 64%', 'منذ 5 ساعات · البطارية 64%'),
    day: [
      { when: '08:24', what: t('Okul', 'School', 'المدرسة') },
      { when: '07:48', what: t('Araçla 3,2 km', 'By vehicle, 3.2 km', 'بالمركبة، 3.2 كم'), value: t('36 dk', '36 min', '36 د'), quiet: true },
      { when: t('Gece', 'Night', 'الليل'), what: t('Ev', 'Home', 'البيت') },
    ],
  })}${k.tabs('family', { unread: 'messages' })}${k.gesture()}`;
};

// A place the family named itself: the name alone, the place as it was written in the line below.
const homeNamed = (k) => {
  const { t } = k;
  return `${k.map('gym', [{ who: 'zeynep', lit: true }])}
  ${k.canopy(everyone(), { lit: 'zeynep' })}${k.statusbar('17:20', { light: true })}<div style="flex:1"></div>
  ${personSheet(k, {
    title: k.name('zeynep'),
    line: t('Spor salonu, 40 dakikadır · Pil %58', 'Spor salonu, for 40 min · Battery 58%', 'Spor salonu، منذ 40 دقيقة · البطارية 58%'),
    day: [
      { when: '16:40', what: 'Spor salonu' },
      { when: '16:22', what: t('Yürüyerek 1,1 km', 'On foot, 1.1 km', 'مشيًا، 1.1 كم'), value: t('18 dk', '18 min', '18 د'), quiet: true },
      { when: '08:24', what: t('Okul', 'School', 'المدرسة'), value: t('7 sa 58 dk', '7 hr 58 min', '7 س 58 د') },
    ],
  })}${k.tabs('family')}${k.gesture()}`;
};

// My own panel: what I can tell the others, and who sees me. Only here the sentence says "you".
const me = (k) => {
  const { t } = k;
  return `${k.map('office', [{ who: 'zeynep' }, { who: 'ayse', lit: true }])}
  ${k.canopy(everyone({ nermin: 'lowBattery' }), { lit: 'ayse' })}${k.statusbar('14:05', { light: true })}<div style="flex:1"></div>
  ${personSheet(k, {
    title: t('İştesin', 'You are at work', 'أنت في العمل'),
    line: t('5 saattir · Seni 4 kişi görüyor', 'For 5 hr · 4 people see you', 'منذ 5 ساعات · يراك 4 أشخاص'),
    does: [['path', t('Yola çık', 'Set off', 'انطلاق')], ['check', t('İyiyim', 'I’m OK', 'أنا بخير')], ['timer', t('Sayaç', 'Timer', 'مؤقّت')], ['eye', t('Paylaşım', 'Sharing', 'المشاركة')]],
    day: [
      { when: '08:52', what: t('İş', 'Work', 'العمل') },
      { when: '08:37', what: t('Yürüyerek 1,1 km', 'On foot, 1.1 km', 'مشيًا، 1.1 كم'), value: t('15 dk', '15 min', '15 د'), quiet: true },
      { when: t('Gece', 'Night', 'الليل'), what: t('Ev', 'Home', 'البيت') },
    ],
  })}${k.tabs('family')}${k.gesture()}`;
};

// Every form the two lines can take. A board for engineers and translators, not a screen.
const homeLines = (k) => {
  const { t } = k;
  const battery = (p) => `${t('Pil', 'Battery', 'البطارية')} ${k.lang === 'tr' ? `%${p}` : `${p}%`}`;
  const low = (p) => `<span style="color:var(--warn)">${battery(p)}</span>`;
  const items = [
    [t('Zeynep okulda', 'Zeynep is at school', 'زينب في المدرسة'), `${t('5 saattir', 'For 5 hr', 'منذ 5 ساعات')} · ${battery(64)}`, t('okul, ev, iş', 'school, home, work', 'المدرسة، البيت، العمل')],
    [t('Mehmet yolda', 'Mehmet is on the move', 'محمد في الطريق'), `${t('12 dakikadır', 'For 12 min', 'منذ 12 دقيقة')} · ${low(9)}`, t('hareket halinde', 'moving', 'أثناء التنقّل')],
    [k.name('zeynep'), `${t('Spor salonu, 40 dakikadır', 'Spor salonu, for 40 min', 'Spor salonu، منذ 40 دقيقة')} · ${battery(58)}`, t('adını ailenin verdiği yer', 'a place the family named', 'مكان سمّته العائلة')],
    [k.name('kemal'), `${t('Evden 1,2 km, 20 dakikadır', '1.2 km from home, for 20 min', '1.2 كم من البيت، منذ 20 دقيقة')} · ${battery(71)}`, t('başka bir yer', 'anywhere else', 'أي مكان آخر')],
    [k.name('zeynep'), `${t('Okul, 45 dk önce', 'School, 45 min ago', 'المدرسة، قبل 45 دقيقة')} · ${battery(64)}`, t('eski konum', 'old position', 'موقع قديم')],
    [k.name('nermin'), `${t('Yaklaşık konum', 'Approximate location', 'الموقع التقريبي')} · ${battery(80)}`, t('yaklaşık', 'approximate', 'تقريبي')],
    [k.name('mehmet'), t('Konum kapalı', 'Location off', 'الموقع مغلق'), t('o kapattı', 'switched off by them', 'أغلقه الطرف الآخر')],
    [k.name('mehmet'), t('Konumun ona kapalı', 'Your location is off for them', 'موقعك مغلق له'), t('ben kapattım', 'switched off by me', 'أغلقته أنا')],
    [k.name('kemal'), `${t('Telefon kapalı, 45 dakikadır', 'Phone off, for 45 min', 'الهاتف مغلق، منذ 45 دقيقة')} · ${low(3)}`, t('telefon kapalı', 'phone off', 'الهاتف مغلق')],
    [k.name('kemal'), `${t('Ulaşılamıyor, 50 dakikadır', 'Unreachable, for 50 min', 'تعذّر الوصول، منذ 50 دقيقة')} · ${battery(22)}`, t('ses yok', 'silent', 'لا استجابة')],
  ];
  return `<div style="flex:1;background:var(--card);padding:8px 20px">${items.map(([title, line, when], i) => `${i ? k.hair() : ''}<div style="padding:12px 0"><div style="display:flex;align-items:baseline;gap:12px"><h2 class="title" style="flex:1">${title}</h2><span class="caption soft">${when}</span></div><p class="body soft num">${line}</p></div>`).join('')}</div>`;
};

export default {
  home: { looks: ALL, render: home },
  me: { looks: ['tr', 'dark', 'big'], render: me },
  'home-named': { render: homeNamed },
  'home-lines': { looks: ['tr', 'en', 'ar'], render: homeLines, height: 900 },
};
