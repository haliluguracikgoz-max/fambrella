// Slice f-health: medicines, the week of doses, the health card.
import { css as daily } from './daily.mjs';

export const css = `${daily}
/* What you add is the title of the page: its name is typed where the title will stand. */
.titlefield { padding: 4px 20px 20px; }
.titlefield .caret { width: 2px; height: calc(28px*var(--s)); vertical-align: -5px; margin-inline-start: 2px; }

/* A medicine: name and how long it lasts, below them its day. */
.med { display: block; padding: 12px 20px; }
.med > .top { display: flex; align-items: center; gap: 12px; }
.med > .top > .body { flex: 1; min-width: 0; }
.med > .top > .ph { margin-inline: -6px -4px; color: var(--ink-soft); }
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

/* The health card: what a stranger may read, large. */
.fact { padding: 12px 20px; }
.fact > * { display: block; }
`;

/** An entry with a time, like FbTimeRow: 20 for the time, 76 for the words. */
export const timeRow = (k, { when, what, sub, trail = '', lit, body = '' }) => `<li class="entry"><span class="${lit ? 'label' : 'body soft'} num when">${lit ? `<span class="lit">${when}</span>` : when}</span>
    <div class="what"><span class="${lit ? 'heading' : 'body'}">${what}</span>${sub ? `<span class="caption num soft">${sub}</span>` : ''}${body}</div>${trail}</li>`;

/** An empty feature: picture, one line, one sentence, in the middle of what is left. FbEmpty. */
export const empty = (k, file, title, body) => `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 32px 72px;text-align:center;text-wrap:balance">${k.picture(file, 148)}
  <h2 class="heading" style="margin-top:24px">${title}</h2><p class="body soft" style="margin-top:6px">${body}</p></div>`;

/** One medicine with its day: a list of [time, taken | missed | skipped | now | (still ahead)]. What went wrong is said in words. */
const medicine = (k, { name, day, lasts, low }) => {
  const after = { taken: k.icon('check', { size: 16 }), missed: ` ${k.t('alınmadı', 'missed')}`, skipped: ` ${k.t('atlandı', 'skipped')}` };
  return `<div class="med" data-tap><div class="top"><span class="body">${name}</span><span class="caption num" style="color:var(--${low ? 'warn' : 'ink-soft'})">${lasts}</span>${k.icon('caretRight', { size: 16 })}</div>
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
    <div style="padding-top:22px">${k.row({ lead: k.avatar('nermin', { size: 44 }), title: k.name('nermin'), sub: t('13:00 alındı, sıradaki 21:00', '13:00 taken, next at 21:00'), go: true })}</div>`,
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
    title: k.name('nermin'), sub: t('21:00 ilacı alınmadı', 'The 21:00 dose was missed'), time: '21:34', actions: k.iconButton('plus'),
    body: `<div style="display:flex;gap:12px;padding:0 20px 20px">${k.button(t('Ara', 'Call'), { glyph: 'phone', style: 'flex:1' })}${k.button(t('Aldı', 'Taken'), { kind: 'outline', style: 'flex:1' })}</div>
      ${medicine(k, { name: t('Tansiyon ilacı', 'Blood pressure tablet'), day: [['09:00', 'taken'], ['21:00', 'missed']], lasts: t('4 gün yeter', 'Lasts 4 days'), low: true })}${k.hair(20)}
      ${medicine(k, { name: t('Kalsiyum', 'Calcium'), day: [['13:00', 'taken']], lasts: t('18 gün yeter', 'Lasts 18 days') })}${k.hair(20)}
      ${k.row({ title: t('Son 7 günde 2 doz alınmadı', '2 doses missed in the last 7 days'), go: true })}`,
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
  const fact = (value, label) => `<div class="fact" data-tap><span class="heading">${value}</span><span class="caption soft">${label}</span></div>`;
  return k.page({
    title: t('Sağlık kartın', 'Your health card'), actions: k.iconButton('shareNetwork'),
    body: `<div style="margin-top:-8px">${k.row({ title: t('Kilit ekranında okunsun', 'Readable on the lock screen'), sub: t('Yardıma gelen biri şifre olmadan görür', 'Whoever helps you sees it without a code'), trail: k.toggle(true) })}</div>
    <section class="sheet" style="min-height:100%;margin-top:20px;padding-top:20px;box-shadow:0 0 0 1px var(--line)">
      <div style="display:flex;gap:12px;align-items:center;padding:0 20px 16px">${k.avatar('ayse', { size: 44 })}<span style="flex:1"><span class="heading" style="display:block">${k.name('ayse')}</span><span class="caption soft num" style="display:block">${t('41 yaşında', '41 years old')}</span></span><span class="title">A Rh+</span></div>
      ${k.hair(20)}${[
        fact(t('Arı sokması', 'Bee stings'), t('Alerji', 'Allergy')),
        fact(t('Astım', 'Asthma'), t('Hastalık', 'Condition')),
        fact(t('Antibiyotik, Magnezyum', 'Antibiotic, Magnesium'), t('İlaçlar', 'Medicines')),
        fact(t('Spreyim çantamın ön cebinde', 'My inhaler is in my bag, front pocket'), t('Not', 'Note')),
      ].join(k.hair(20))}${k.hair(20)}
      ${[
        k.row({ lead: k.avatar('mehmet', { size: 44 }), title: k.name('mehmet'), sub: t('Eşi', 'Husband') }),
        k.row({ lead: k.avatar('Selin', { size: 44 }), title: 'Selin', sub: t('Kardeşi', 'Sister') }),
        k.row({ lead: `<span style="width:44px;display:grid;place-items:center;color:var(--ink-soft)">${k.icon('plus')}</span>`, title: t('Kişi ekle', 'Add a person'), colour: 'var(--ink-soft)' }),
      ].join(k.hair(76))}
    </section>`,
  });
};

export default {
  meds: { render: meds },
  'meds-empty': { render: medsEmpty },
  'meds-missed': { render: medsMissed },
  add: { render: add },
  week: { render: week },
  card: { render: card },
};
