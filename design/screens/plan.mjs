// Slice f-plan: the calendar and the lists.
import { family, tints } from '../lib/family.mjs';
import { css as health, empty, timeRow } from './health.mjs';

export const css = `${health}
/* FbMonth without its own bar: the month is the title of the page and stands where every title stands. */
.monthbar { display: flex; align-items: center; margin-top: -4px; padding: 0 4px 0 20px; min-height: 48px; }
/* The circle grows with the text from 40 to 48, the day with it. */
.month { padding: 0 6px; --disc: min(48px, calc(40px*var(--s))); }
.month .names, .month .grid { display: grid; grid-template-columns: repeat(7, 1fr); text-align: center; }
.month .names { padding: 8px 0; color: var(--ink-soft); }
.day { position: relative; height: calc(var(--disc) + 8px); display: grid; place-items: center; }
.day > .no { width: var(--disc); height: var(--disc); border-radius: 50%; display: grid; place-items: center; padding-bottom: 6px; }
/* A circle without marks: the digits stand in its middle. */
.day.on > .no:last-child, .day.today > .no:last-child { padding-bottom: 0; }
.day.over > .no { color: var(--ink-soft); }
.day.on > .no { background: var(--sun); color: var(--on-sun); font-weight: 600; }
.day.today:not(.on) > .no { box-shadow: inset 0 0 0 1.5px var(--ink); font-weight: 600; }
/* Who has something that day, inside the circle, below the digits. */
.day > .marks { position: absolute; top: calc(4px + var(--disc)*.675); display: flex; gap: 2px; }
.day > .marks > i { width: 6px; height: 6px; border-radius: 50%; }
.day.on > .marks > i { background: var(--on-sun) !important; }

/* The first group stands right below the title. */
header + .group { padding-top: 4px; }
.suggest { display: flex; gap: 8px; margin: 0 -20px 8px; padding: 0 20px; overflow: hidden; }
`;

const OTHERS = ['mehmet', 'zeynep', 'can', 'nermin', 'kemal'];
/** The tint of a person; what is for everybody has one dot in ink. */
const dot = (who) => (who === 'all' ? 'var(--ink)' : tints[family[who].tint]);

/** The last week is always whole: at the end of a month one looks at the next days. `marks` counts on (32 is the 1st). */
const month = (k, { days, lead, on, today, marks }) => {
  const names = k.t('Pzt Sal Çar Per Cum Cmt Paz', 'Mon Tue Wed Thu Fri Sat Sun').split(' ');
  const whole = Math.ceil((lead + days) / 7) * 7 - lead;
  const cells = [...Array(lead).fill(0), ...Array.from({ length: whole }, (_, i) => i + 1)];
  return `<div class="month"><div class="names caption">${names.map((n) => `<span>${n}</span>`).join('')}</div>
    <div class="grid">${cells.map((d) => (d ? `<a class="day${d === on ? ' on' : ''}${d === today ? ' today' : ''}${d < today ? ' over' : ''}" data-tap><span class="no body num">${d > days ? d - days : d}</span>${marks[d] ? `<span class="marks">${marks[d].slice(0, 3).map((w) => `<i style="background:${dot(w)}"></i>`).join('')}</span>` : ''}</a>` : '<span class="day"></span>')).join('')}</div></div>`;
};

/** The month is the title, below it the chosen day and what comes after it. */
const calendar = (k) => {
  const { t } = k;
  const day = (words, top = 24) => `<h2 class="heading" style="padding:${top}px 20px 2px">${words}</h2>`;
  return k.page({
    actions: k.iconButton('plus'),
    body: `<div class="monthbar"><h1 class="title" style="flex:1">${t('Aralık 2026', 'December 2026')}</h1>${k.iconButton('caretLeft', { size: 20 })}${k.iconButton('caretRight', { size: 20 })}</div>
      ${month(k, { days: 31, lead: 1, on: 31, today: 30, marks: { 2: ['ayse', 'zeynep'], 5: ['can'], 8: ['nermin'], 12: ['can'], 14: ['kemal'], 16: ['ayse'], 18: ['zeynep'], 19: ['can'], 22: ['mehmet'], 23: ['mehmet', 'nermin'], 26: ['can'], 27: ['all'], 30: ['can', 'all'], 31: ['kemal', 'all'], 33: ['can'] } })}
      ${day(t('31 Aralık Perşembe', 'Thursday, December 31'), 20)}
      <ol>
        ${timeRow(k, { when: '08:30', what: t('Kan tahlili', 'Blood test'), sub: t('Aç karnına, Üsküdar', 'Fasting, Üsküdar'), trail: k.avatar('kemal', { size: 28 }) })}
        ${timeRow(k, { when: '20:00', what: t('Yılbaşı sofrası', 'New Year’s dinner'), sub: t('Bizde', 'At our place'), trail: k.stack(OTHERS) })}
      </ol>
      ${day(t('2 Ocak Cumartesi', 'Saturday, January 2'))}
      <ol>${timeRow(k, { when: '11:00', what: t('Basketbol maçı', 'Basketball match'), sub: t('Caferağa Spor Salonu', 'Caferağa Sports Hall'), trail: k.avatar('can', { size: 28 }) })}</ol>`,
  });
};

/** Title and time are enough. What is not set stays quiet. */
const event = (k) => {
  const { t } = k;
  const unset = { colour: 'var(--ink-soft)' };
  return k.page({
    body: `<div class="titlefield"><h1 class="title">${t('Diş kontrolü', 'Dental check-up')}<span class="caret"></span></h1></div>
      <div class="chips" style="padding:0 20px">${k.chip(t('6 Ocak Çarşamba', 'Wed, January 6'))}${k.chip('15:30')}${k.chip(t('1 saat', '1 hour'))}</div>
      <div style="padding-top:28px">${k.people([...OTHERS, 'ayse'].map((who) => ({ who, state: ['can', 'ayse'].includes(who) ? 'seen' : 'waiting' })))}</div>
      <div style="padding-top:20px">
        ${k.row({ glyph: 'mapPin', title: t('Bahariye', 'Bahariye') })}${k.hair(60)}
        ${k.row({ glyph: 'bell', title: t('1 gün ve 1 saat önce', '1 day and 1 hour before') })}${k.hair(60)}
        ${k.row({ glyph: 'repeat', title: t('Tekrar', 'Repeat'), ...unset })}${k.hair(60)}
        ${k.row({ glyph: 'note', title: t('Not', 'Note'), ...unset })}
      </div>`,
    bottom: k.button(t('Takvime ekle', 'Add to the calendar')),
  });
};

/** A line of a list: circle, words with their amount as one would write them, whose it is. Sunk ones are quiet. */
export const item = (k, words, { amount, sunk, trail = '' } = {}) => `<div class="row${sunk ? ' in-basket' : ''}" style="gap:14px" data-tap>${sunk ? `<span class="sunk">${k.icon('check', { size: 20 })}</span>` : k.check(false)}<span class="body texts"><span>${words}${amount ? `<span class="soft num" style="margin-inline-start:8px">${amount}</span>` : ''}</span></span>${trail}</div>`;
export const lines = (k, items) => items.join(k.hair(60));
export const adding = (k) => `<div class="field"><span class="body soft">${k.t('Ekle', 'Add')}</span></div>`;

export const basket = (k, items) => `<h2 class="caption soft" style="padding:24px 20px 4px">${k.t('Sepette', 'In the basket')}</h2>${items.join('')}`;

const shopping = (k) => {
  const { t } = k;
  const face = (who) => k.avatar(who, { size: 28 });
  return k.page({
    title: t('Yılbaşı alışverişi', 'New Year’s shopping'), sub: t('Kemal alışverişte', 'Kemal is out shopping'), actions: k.iconButton('dotsThree'),
    body: `${lines(k, [
      item(k, t('Hindi', 'Turkey'), { amount: '4 kg' }), item(k, t('Pirinç', 'Rice'), { amount: '1 kg' }), item(k, t('Nar', 'Pomegranates'), { amount: '3' }),
      item(k, t('Maden suyu', 'Sparkling water'), { amount: '6' }), item(k, t('Kuruyemiş', 'Mixed nuts'), { amount: '500 g', trail: face('mehmet') }), item(k, t('Peçete', 'Napkins'), { trail: face('zeynep') }),
    ])}
    ${basket(k, [item(k, t('Beyaz peynir', 'White cheese'), { amount: '500 g', sunk: true }), item(k, t('Yoğurt', 'Yoghurt'), { amount: '2 kg', sunk: true }), item(k, t('Mum', 'Candles'), { sunk: true })])}`,
    bottom: adding(k), lined: true,
  });
};

const shoppingEmpty = (k) => {
  const { t } = k;
  return k.page({
    title: t('Market', 'Groceries'), actions: k.iconButton('dotsThree'),
    body: empty(k, 'lists', t('Ne lazım?', 'What do we need?'), t('Buraya yazdığını bütün aile görür.', 'The whole family sees what you write here.')),
    bottom: `<div class="suggest loose">${[t('Ekmek', 'Bread'), t('Süt', 'Milk'), t('Yumurta', 'Eggs'), t('Peynir', 'Cheese')].map((w) => k.chip(w)).join('')}</div>${adding(k)}`,
  });
};

const todo = (k) => {
  const { t } = k;
  const task = (words, who) => item(k, words, { trail: who ? k.avatar(who, { size: 28 }) : `<span class="caption soft">${t('Kim?', 'Who?')}</span>` });
  const part = (title, tasks) => k.group(tasks, { title });
  return k.page({
    title: t('Yapılacaklar', 'To do'), actions: k.iconButton('dotsThree'),
    body: `${part(t('Bugün', 'Today'), [task(t('Kombi servisini ara', 'Call the boiler service'), 'ayse'), task(t('Mandalina ve kestane al', 'Buy tangerines and chestnuts'), 'ayse')])}
      ${part(t('Yarın', 'Tomorrow'), [task(t('Eczaneden tansiyon ilacını al', 'Pick up the blood pressure tablets'), 'mehmet'), task(t('Odanı topla', 'Tidy your room'), 'can')])}
      ${part(t('4 Ocak Pazartesi', 'Monday, January 4'), [task(t('Dönem ödevini teslim et', 'Hand in the term paper'), 'zeynep')])}
      ${part(t('Bir ara', 'Some time'), [task(t('Balkon kapısını tamir ettir', 'Have the balcony door repaired'))])}`,
    bottom: adding(k), lined: k.scale > 1.15,
  });
};

/** What stands in a list, opened: its words in the size of a title, a day for a task, and who does it. */
const opened = (k, behind, { words, days }) => {
  const { t } = k;
  return k.over(behind, {
    body: `<div class="titlefield"><h1 class="title">${words}</h1></div>
      ${days ? `<div class="suggest" style="margin:0;padding:0 20px 24px">${days.map(([w, on]) => k.chip(w, { on })).join('')}</div>` : ''}
      ${k.people([...OTHERS, 'ayse'].map((who) => ({ who, state: who === 'mehmet' ? 'seen' : 'waiting' })))}`,
    actions: `${k.button(t('Kaydet', 'Save'))}${k.button(t('Listeden çıkar', 'Remove from the list'), { kind: 'quiet', style: 'color:var(--sos-text)' })}`,
  });
};
const task = (k) => opened(k, todo(k), {
  words: k.t('Eczaneden tansiyon ilacını al', 'Pick up the blood pressure tablets'),
  days: [[k.t('Bugün', 'Today')], [k.t('Yarın', 'Tomorrow'), true], [k.t('Başka gün', 'Another day')], [k.t('Bir ara', 'Some time')]],
});
const thing = (k) => opened(k, shopping(k), { words: k.t('Kuruyemiş 500 g', 'Mixed nuts 500 g') });

export default {
  month: { render: calendar },
  event: { render: event },
  shopping: { render: shopping },
  'shopping-empty': { render: shoppingEmpty },
  todo: { render: todo },
  task: { looks: ['tr', 'dark', 'big', 'long-big'], render: task },
  item: { looks: ['tr', 'dark', 'big'], render: thing },
};
