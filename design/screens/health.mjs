// Slice f-health: medicines, the week of doses, the health card, the consent before all of it.
import { keyboard } from '../lib/umbrella.mjs';
import { css as daily } from './daily.mjs';

export const css = `${daily}
/* What you add is the title of the page: its name is typed where the title will stand. */
.titlefield { padding: 4px 20px 20px; }
.titlefield .caret { width: 2px; height: calc(28px*var(--s)); vertical-align: -5px; margin-inline-start: 2px; }

/* A medicine: name and how long it lasts, below them its day. */
.med { display: block; padding: 12px 20px; }
.med > .top { display: flex; align-items: center; gap: 12px; }
.med > .top > .body { flex: 1; min-width: 0; }
.times { display: flex; flex-wrap: wrap; gap: 0 20px; }
.times > span { display: inline-flex; align-items: center; gap: 4px; }

/* What became of a dose, next to the tick and the clock. Only the missed one has a colour, and it is the only empty ring. */
.missed { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--warn); flex: none; }
.skipped { width: 12px; height: 2px; border-radius: 1px; background: var(--ink-soft); flex: none; }
.ahead { width: 5px; height: 5px; border-radius: 50%; background: color-mix(in srgb, var(--ink-soft) 45%, transparent); }

.week { padding: 0 20px; }
.week .line { display: flex; align-items: center; gap: 12px; min-height: calc(40px*var(--s)); }
/* The last column ends on the margin with its ink. */
.week .days { flex: 1; display: grid; grid-template-columns: repeat(7, 1fr); margin-inline-end: -8px; }
.week .days > * { display: grid; place-items: center; text-align: center; }
/* Seven names next to each other: they grow with the text only up to 15. */
.week .days > .caption { font-size: min(15px, calc(13px*var(--s))); }

/* A small number: one tap more or less. */
.stepper { display: flex; align-items: center; margin: 0 20px; min-height: 56px; padding: 0 4px; border-radius: 16px; background: var(--ground); }
.stepper > .title { flex: 1; text-align: center; }
/* The seven days of a week, from margin to margin. */
.weekdays { display: flex; justify-content: space-between; padding: 0 20px; }
.weekdays > a { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-weight: 600; font-size: min(15px, calc(13px*var(--s))); box-shadow: inset 0 0 0 1px var(--line); }
.weekdays > .on { background: var(--action); color: var(--on-action); box-shadow: none; }
.onerow { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; }

/* The health card: what a stranger may read, large. */
.fact { padding: 10px 20px; }
.fact > * { display: block; }
`;

/** The words of PLAY.md 5.5, sentence by sentence. Not one may be left out or changed. */
export const CONSENT = [
  ['İlaçlarını, kan grubunu, alerjilerini, hastalıklarını, notlarını ve ruh halini yalnızca sen istersen saklarız: sana hatırlatmak, kartını kilit ekranında göstermek ve kaçan bir dozu yakınlarına bildirmek için.',
    'We store your medicines, blood type, allergies, conditions, notes and mood only if you want us to: to remind you, to show your card on the lock screen and to tell your close contacts about a missed dose.'],
  ['Kabul ediyor musun?', 'Do you agree?'],
  ['İznini geri alırsan hepsini sileriz.', 'If you withdraw your consent, we delete all of it.'],
  ['Fambrella tıbbi bir cihaz değildir; sağlığınla ilgili kararlar için doktoruna danış.', 'Fambrella is not a medical device; ask your doctor about decisions on your health.'],
];
/** Stands under every list of medicines and on the page of the card. */
const noDoctor = (k, above = 24) => `<p class="caption soft" style="padding:${above}px 20px 32px">${k.t(...CONSENT[3])}</p>`;

/** Asked once, before the first medicine, card or mood. `from`: somebody else has written something down for me. */
const consent = (k, { from, given } = {}) => {
  const { t } = k, big = k.scale > 1.15;
  return `${k.statusbar('14:05')}<div class="page">
    <div class="scroll" style="display:flex;flex-direction:column">
      <div style="flex:1;min-height:${big ? 148 : 180}px;display:grid;place-items:center">${from ? k.avatar(from, { size: big ? 88 : 112 }) : k.picture('meds', big ? 120 : 184)}</div>
      <h1 class="title" style="padding:0 20px;text-wrap:balance">${from ? t('Ayşe senin için ilaç ekledi', 'Ayşe added a medicine for you') : t('Sağlık bilgilerin, yalnızca sen istersen', 'Your health, only if you want us to')}</h1>
      ${from ? `<p class="body soft" style="padding:4px 20px 0;text-wrap:balance">${t('Sen kabul edene kadar onu yalnızca giren kişi görür.', 'Until you agree, only the person who entered it can see it.')}</p>` : ''}
      <p class="body" style="padding:16px 20px 0">${t(...CONSENT[0])}</p>
      <p class="body" style="padding:12px 20px 0;text-wrap:balance"><span class="label">${given ? t('30 Aralık 2026’da izin verdin.', 'You agreed on December 30, 2026.') : t(...CONSENT[1])}</span> ${t(...CONSENT[2])}</p>
      <p class="caption soft" style="padding:12px 20px 0">${t(...CONSENT[3])}</p>
    </div>
    ${given ? `<div class="foot" style="padding-top:8px">${k.button(t('İzni geri al', 'Withdraw'), { kind: 'destructive' })}</div>` : k.answers(t('Şimdi değil', 'Not now'), t('Kabul ediyorum', 'I agree'))}</div>${k.gesture()}`;
};

/** An entry with a time, like FbTimeRow: 20 for the time, 76 for the words. */
export const timeRow = (k, { when, what, sub, trail = '', lit, body = '' }) => `<li class="entry"><span class="${lit ? 'label' : 'body soft'} num when">${lit ? `<span class="lit">${when}</span>` : when}</span>
    <div class="what"><span class="${lit ? 'heading' : 'body'}">${what}</span>${sub ? `<span class="caption num soft">${sub}</span>` : ''}${body}</div>${trail}</li>`;

/** An empty feature: picture, one line, one sentence, in the middle of what is left. FbEmpty. */
export const empty = (k, file, title, body) => `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 32px 72px;text-align:center;text-wrap:balance">${k.picture(file, 148)}
  <h2 class="heading" style="margin-top:24px">${title}</h2><p class="body soft" style="margin-top:6px">${body}</p></div>`;

/** One medicine with its day: a list of [time, taken | missed | skipped | now | (still ahead)]. What went wrong is said in words. */
const medicine = (k, { name, day, lasts, low }) => {
  const after = { taken: k.icon('check', { size: 16 }), missed: ` ${k.t('alınmadı', 'missed')}`, skipped: ` ${k.t('atlandı', 'skipped')}` };
  return `<div class="med" data-tap><div class="top"><span class="body">${name}</span><span class="caption num" style="color:var(--${low ? 'warn' : 'ink-soft'})">${lasts}</span></div>
  <div class="times body num">${day.map(([time, state]) => `<span style="color:var(--${{ missed: 'warn', now: 'ink' }[state] ?? 'ink-soft'})">${time}${after[state] ?? ''}</span>`).join('')}</div></div>`;
};

/** My medicines, and below them the day of those I look after. */
const meds = (k) => {
  const { t } = k;
  return k.page({
    title: t('İlaç zamanı', 'Time for your medicine'), actions: k.iconButton('plus'),
    body: `<ol>${timeRow(k, { when: '14:00', what: t('Antibiyotik', 'Antibiotic'), sub: t('1 kapsül, tok karnına', '1 capsule, after food'), lit: true,
      body: `<div class="do">${k.button(t('Aldım', 'Taken'), { dense: true, style: 'min-width:104px' })}${k.button(t('10 dk ertele', 'In 10 min'), { kind: 'quiet', dense: true })}</div>` })}</ol>
    <div style="padding-top:20px">
      ${medicine(k, { name: t('Antibiyotik', 'Antibiotic'), day: [['06:00', 'taken'], ['14:00', 'now'], ['22:00']], lasts: t('Son gün 3 Ocak', 'Last day Jan 3') })}${k.hair(20)}
      ${medicine(k, { name: t('Magnezyum', 'Magnesium'), day: [['22:00']], lasts: t('12 gün yeter', 'Lasts 12 days') })}${k.hair(20)}
      ${k.row({ title: t('Son 7 günde hepsi alındı', 'All taken in the last 7 days'), go: true })}
    </div>
    <div style="padding-top:22px">${k.row({ lead: k.avatar('nermin', { size: 44 }), title: k.name('nermin'), sub: t('13:00 alındı, sıradaki 21:00', '13:00 taken, next at 21:00') })}</div>${noDoctor(k)}`,
  });
};

const medsEmpty = (k) => {
  const { t } = k;
  return k.page({
    title: t('İlaçlar', 'Medicines'),
    body: empty(k, 'meds', t('Hangi ilaçları alıyorsun?', 'Which medicines do you take?'), t('Saati gelince telefonun hatırlatır, unutursan yakınların.', 'Your phone reminds you on time, and if you forget, your close contacts do.')),
    bottom: k.button(t('İlaç ekle', 'Add a medicine')),
  });
};

/** Somebody else's medicines: a dose was missed. */
const medsMissed = (k) => {
  const { t } = k;
  return k.page({
    title: k.name('nermin'), sub: t('21:00 ilacı alınmamış görünüyor', 'The 21:00 dose may have been missed'), time: '21:34', actions: k.iconButton('plus'),
    body: `<div style="display:flex;gap:12px;padding:0 20px 20px">${k.button(t('Ara', 'Call'), { glyph: 'phone', style: 'flex:1' })}${k.button(t('Aldı', 'Taken'), { kind: 'outline', style: 'flex:1' })}</div>
      ${medicine(k, { name: t('Tansiyon ilacı', 'Blood pressure tablet'), day: [['09:00', 'taken'], ['21:00', 'missed']], lasts: t('4 gün yeter', 'Lasts 4 days'), low: true })}${k.hair(20)}
      ${medicine(k, { name: t('Kalsiyum', 'Calcium'), day: [['13:00', 'taken']], lasts: t('18 gün yeter', 'Lasts 18 days') })}${k.hair(20)}
      ${k.row({ title: t('Son 7 günde 2 doz alınmadı', '2 doses missed in the last 7 days'), go: true })}${noDoctor(k)}`,
  });
};

/** Name and one time are enough; dose and days have a value from the start, the box is optional. */
const add = (k) => {
  const { t } = k;
  return k.page({
    body: `<div class="titlefield"><h1 class="title">${t('Kolesterol ilacı', 'Cholesterol tablet')}<span class="caret"></span></h1><p class="body soft" style="margin-top:4px">${t('Nermin için', 'For Nermin')}</p></div>
      <div class="chips" style="padding:4px 20px 0">${k.chip(t('Sabah 09:00', 'Morning 09:00'))}${k.chip(t('Öğle 13:00', 'Noon 13:00'))}${k.chip(t('Akşam 21:00', 'Evening 21:00'), { on: true })}${k.chip(t('Başka saat', 'Another time'))}</div>
      <div style="padding-top:24px">
        ${k.row({ glyph: 'pill', title: t('1 tablet', '1 tablet') })}${k.hair(60)}
        ${k.row({ glyph: 'calendarBlank', title: t('Her gün', 'Every day') })}${k.hair(60)}
        ${k.row({ glyph: 'package', title: t('Kutuda 30 tablet', '30 tablets in the box'), sub: t('30 gün yeter', 'Lasts 30 days') })}
      </div>`,
    bottom: k.button(t('İlacı ekle', 'Add this medicine')),
  });
};

/** The sheets behind the rows of a medicine. A small number is tapped, a large one is typed. */
const stepper = (k, number) => `<div class="stepper">${k.iconButton('minus', { size: 20 })}<span class="title num">${number}</span>${k.iconButton('plus', { size: 20 })}</div>`;
const oneRow = (k, words, on) => `<div class="onerow">${words.map((w, i) => k.chip(w, { on: i === on })).join('')}</div>`;

const amount = (k) => {
  const { t } = k;
  return k.over(add(k), {
    title: t('Her seferinde ne kadar?', 'How much each time?'),
    body: `<div style="padding-top:20px">${stepper(k, 1)}</div><div style="padding-top:16px">${oneRow(k, t('tablet kapsül damla ml ölçek puf', 'tablet capsule drops ml spoon puffs').split(' '), 0)}</div>
      <div style="padding-top:24px">${oneRow(k, [t('Aç karnına', 'Before food'), t('Tok karnına', 'After food')], 1)}</div>`,
    actions: k.button(t('Tamam', 'Done')),
  });
};

const days = (k) => {
  const { t } = k;
  return k.over(add(k), {
    title: t('Hangi günler?', 'Which days?'),
    body: `<div style="padding-top:12px">${k.choice(t('Her gün', 'Every day'))}${k.choice(t('Belirli günler', 'Certain days'), { on: true })}
      <div class="weekdays" style="padding-block:8px 12px">${t('Pzt Sal Çar Per Cum Cmt Paz', 'Mon Tue Wed Thu Fri Sat Sun').split(' ').map((d, i) => `<a data-tap class="${[0, 2, 4].includes(i) ? 'on' : ''}">${d}</a>`).join('')}</div>
      ${k.choice(t('Birkaç günde bir', 'Every few days'))}</div>
      <div style="padding-top:12px">${k.row({ title: t('İlk gün', 'First day'), value: t('Bugün', 'Today') })}${k.hair(20)}${k.row({ title: t('Son gün', 'Last day'), value: t('Süresiz', 'No end') })}</div>`,
    actions: k.button(t('Tamam', 'Done')),
  });
};

const box = (k) => {
  const { t } = k;
  return k.over(add(k), {
    title: t('Kutuda kaç tane var?', 'How many are in the box?'), sub: t('Bitmeden 5 gün önce hatırlatırız.', 'We remind you 5 days before it runs out.'),
    body: `<div style="padding:20px 20px 0"><div class="field focus"><span class="body grow num">30<span class="caret"></span></span><span class="body soft">${t('tablet', 'tablets')}</span></div></div>`,
    actions: `${k.button(t('Tamam', 'Done'))}<div style="margin:4px -20px -34px">${keyboard(k, { numbers: true })}</div>`,
  });
};

/** Seven days up to today. Every sign that stands out is explained below, in words, by what really happened. */
const week = (k) => {
  const { t } = k;
  const names = t('Per Cum Cmt Paz Pzt Sal Çar', 'Thu Fri Sat Sun Mon Tue Wed').split(' ');
  const soft = { size: 18, style: 'color:var(--ink-soft)' };
  const cell = { t: k.icon('check', soft), l: k.icon('clock', soft), m: '<span class="missed"></span>', s: '<span class="skipped"></span>', '.': '<span class="ahead"></span>', ' ': '' };
  const line = (when, days) => `<div class="line"><span class="body soft num when">${when}</span><span class="days">${days.map((d) => `<span>${cell[d]}</span>`).join('')}</span></div>`;
  const lead = (s) => `<span style="display:grid;height:calc(24px*var(--s));align-items:center;justify-items:start">${s}</span>`;
  return k.page({
    title: k.name('nermin'), sub: t('Son 7 günde 1 doz alınmadı', '1 dose missed in the last 7 days'),
    body: `<div class="week"><div class="line" style="padding-bottom:8px"><span class="when"></span><span class="days">${names.map((n, i) => `<span class="caption num" style="${i === 6 ? 'font-weight:600' : 'color:var(--ink-soft)'}">${n}<br>${24 + i}</span>`).join('')}</span></div>
        <h2 class="body" style="padding-top:8px">${t('Tansiyon ilacı', 'Blood pressure tablet')}</h2>
        ${line('09:00', ['t', 't', 'l', 't', 't', 't', 't'])}${line('21:00', ['t', 't', 't', 's', 't', 'm', '.'])}
        <h2 class="body" style="padding-top:16px">${t('Kalsiyum', 'Calcium')}</h2>
        ${line('13:00', [' ', 't', ' ', ' ', 't', ' ', 't'])}
      </div>
      <ol style="padding-top:22px">
        ${timeRow(k, { when: lead(cell.m), what: t('Alınmadı', 'Missed'), sub: t('Salı 21:00, Tansiyon ilacı', 'Tuesday 21:00, blood pressure tablet') })}
        ${timeRow(k, { when: lead(cell.s), what: t('Atlandı', 'Skipped'), sub: t('Pazar 21:00, Tansiyon ilacı', 'Sunday 21:00, blood pressure tablet') })}
        ${timeRow(k, { when: lead(cell.l), what: t('Geç alındı', 'Taken late'), sub: t('Cumartesi 10:20, Tansiyon ilacı', 'Saturday 10:20, blood pressure tablet') })}
      </ol>`,
  });
};

/** Above my choice, below on the white sheet exactly what a stranger reads. */
const card = (k) => {
  const { t } = k;
  const fact = (value, label) => `<div class="fact" data-tap><span class="caption soft">${label}</span><span class="heading">${value}</span></div>`;
  return k.page({
    title: t('Sağlık kartın', 'Your health card'), actions: k.iconButton('shareNetwork'),
    body: `<div style="margin-top:-8px">${k.row({ title: t('Kilit ekranında okunsun', 'Readable on the lock screen'), sub: t('Yardıma gelen biri şifre olmadan görür', 'Whoever helps you sees it without a code'), trail: k.toggle(true) })}</div>
    <section class="sheet" style="min-height:100%;margin-top:12px;padding-top:16px;box-shadow:0 0 0 1px var(--line)">
      <div style="display:flex;gap:12px;align-items:center;padding:0 20px 12px">${k.avatar('ayse', { size: 44 })}<span style="flex:1"><span class="heading" style="display:block">${k.name('ayse')}</span><span class="caption soft num" style="display:block">${t('41 yaşında', '41 years old')}</span></span><span class="title">A Rh+</span></div>
      ${k.hair(20)}${[
        fact(t('Arı sokması', 'Bee stings'), t('Alerji', 'Allergy')),
        fact(t('Astım', 'Asthma'), t('Hastalık', 'Condition')),
        fact(t('Antibiyotik, Magnezyum', 'Antibiotic, Magnesium'), t('İlaçlar', 'Medicines')),
        fact(t('Spreyim çantamın ön cebinde', 'My inhaler is in my bag, front pocket'), t('Not', 'Note')),
      ].join(k.hair(20))}${k.hair(20)}
      ${[
        k.row({ lead: k.avatar('mehmet', { size: 44 }), title: k.name('mehmet'), sub: t('Eşi', 'Husband') }),
        k.row({ lead: k.avatar('Selin', { size: 44 }), title: 'Selin', sub: t('Kardeşi', 'Sister') }),
        k.row({ lead: `<span style="width:44px;display:grid;place-items:center;color:var(--ink-soft)">${k.icon('plus')}</span>`, title: t('Kişi ekle', 'Add a person'), colour: 'var(--ink-soft)', style: 'padding-block:6px' }),
      ].join(k.hair(76))}${noDoctor(k, 8)}
    </section>`,
  });
};

export default {
  consent: { looks: ['tr', 'big', 'dark'], render: (k) => consent(k) },
  'consent-given': { looks: ['tr'], render: (k) => consent(k, { given: true }) },
  'consent-asked': { looks: ['tr', 'big'], render: (k) => consent(k, { from: 'ayse' }) },
  meds: { render: meds },
  'meds-empty': { render: medsEmpty },
  'meds-missed': { render: medsMissed },
  add: { render: add },
  amount: { looks: ['tr', 'dark', 'big', 'de'], render: amount },
  days: { looks: ['tr', 'dark', 'big', 'de'], render: days },
  box: { looks: ['tr', 'big'], render: box },
  week: { render: week },
  card: { render: card },
};
