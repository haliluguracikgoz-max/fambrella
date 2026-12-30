// Slice f-map: home, sharing, history.
import { ALL } from '../lib/looks.mjs';

const free = { top: 138, bottom: 440, left: 0, right: 0 }; // between canopy and sheet
export const views = {
  home: { center: [29.0279, 40.9838], zoom: 14.35, padding: free, themes: ['light', 'dark'], langs: ['tr', 'ar'], spots: { zeynep: [29.0286, 40.9829], can: [29.0232, 40.9852] } },
  gym: { center: [29.0378, 40.9807], zoom: 14.35, padding: free, spots: { zeynep: [29.0379, 40.9802] } },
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
const personSheet = (k, { title, line, day, height = 358 }) => `<section class="sheet on-map" style="height:${height}px;position:relative;z-index:10;overflow:hidden">
    <div class="handle"></div>
    <header class="person-head"><div class="words"><h1 class="title">${title}</h1><p class="body soft num">${line}</p></div>${k.iconButton('x')}</header>
    <div style="padding:20px 20px 0">${k.rounds(...actions(k))}</div>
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
      { when: '07:48', what: t('Otobüsle 3,2 km', 'By bus, 3.2 km', 'بالحافلة، 3.2 كم'), value: t('36 dk', '36 min', '36 د'), quiet: true },
      { when: t('Gece', 'Night', 'الليل'), what: t('Ev', 'Home', 'البيت') },
    ],
  })}${k.tabs('family')}${k.gesture()}`;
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
      { when: '16:22', what: t('Yürüyerek 1,1 km', 'On foot, 1.1 km', 'مشياً، 1.1 كم'), value: t('18 dk', '18 min', '18 د'), quiet: true },
      { when: '08:24', what: t('Okul', 'School', 'المدرسة'), value: t('7 sa 58 dk', '7 hr 58 min', '7 س 58 د') },
    ],
  })}${k.tabs('family')}${k.gesture()}`;
};

export default { home: { looks: ALL, render: home }, 'home-named': { render: homeNamed } };
