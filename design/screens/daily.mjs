// Slice f-daily: Bugün, big-button mode, mood, feed.
import { ALL } from '../lib/looks.mjs';

export const css = `
.entry { display: flex; gap: 12px; padding: 10px 20px; }
.entry .when { line-height: calc(24px*var(--s)); }
.entry .what { flex: 1; min-width: 0; }
.entry .what > * { display: block; }
.entry.done { color: var(--ink-soft); }
.entry .lit { display: inline-block; background: var(--sun); color: var(--on-sun); border-radius: 12px; margin: -4px -7px; padding: 4px 7px; line-height: calc(24px*var(--s)); }
.entry .do { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; margin-top: 8px; }
.entry.first-task { margin-top: 12px; }
.moods { display: flex; justify-content: space-between; padding: 12px 18px 0; }
.tiles { flex: 1; padding: 8px 20px 36px; display: flex; flex-direction: column; gap: 12px; }
.tile { flex: 1 1 0; min-height: min-content; border-radius: 20px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); display: flex; align-items: center; gap: 20px; padding: 14px 24px; }
.tile.first { background: var(--action); color: var(--on-action); box-shadow: none; }
.tile.sos { background: var(--sos); color: var(--on-sos); box-shadow: none; }
.tile .words { flex: 1; min-width: 0; }
.tile .words > * { display: block; }
`;

const today = (k) => {
  const { t } = k;
  const entry = ({ when, what, sub, trail = '', lit, done, body = '', cls = '' }) => `<li class="entry${done ? ' done' : ''} ${cls}"><span class="${lit ? 'label' : 'body soft'} num when">${lit ? `<span class="lit">${when}</span>` : when}</span>
    <div class="what"><span class="${lit ? 'heading' : 'body'}">${what}</span>${sub ? `<span class="caption num soft">${sub}</span>` : ''}${body}</div>${trail}</li>`;
  return k.root({
    tab: 'today', title: t('30 Aralık Çarşamba', 'Wednesday, December 30', 'الأربعاء، 30 ديسمبر'), actions: k.iconButton('plus'),
    body: `<ol style="padding-top:8px">
      ${entry({ when: '06:00', what: t('Antibiyotik', 'Antibiotic', 'مضاد حيوي'), done: true, trail: k.icon('check', { size: 20 }) })}
      ${entry({ when: '14:00', lit: true, what: t('Antibiyotik', 'Antibiotic', 'مضاد حيوي'), sub: t('1 kapsül, tok karnına', '1 capsule, after food', 'كبسولة واحدة بعد الأكل'),
        body: `<div class="do">${k.button(t('Aldım', 'Taken', 'تم التناول'), { dense: true, style: 'min-width:104px' })}${k.button(t('10 dk ertele', 'In 10 min', 'بعد 10 د'), { kind: 'quiet', dense: true })}</div>` })}
      ${entry({ when: '15:30', what: t('Diş hekimi', 'Dentist', 'طبيب الأسنان'), sub: t('Bahariye', 'Bahariye', 'بهارية'), trail: k.avatar('can', { size: 28 }) })}
      ${entry({ when: '19:30', what: t('Akşam yemeği', 'Dinner', 'العشاء'), sub: t('Kuzguncuk', 'Kuzguncuk', 'كوزغونجوك'), trail: k.stack(['nermin', 'kemal', 'mehmet', 'zeynep']) })}
      ${entry({ cls: 'first-task', when: k.check(false), what: t('Kombi servisini ara', 'Call the boiler service', 'الاتصال بصيانة السخّان') })}
      ${entry({ when: k.check(false), what: t('Mandalina ve kestane al', 'Buy tangerines and chestnuts', 'شراء اليوسفي والكستناء') })}
    </ol>
    <section style="padding-top:32px"><h2 class="heading" style="padding:0 20px">${t('Bugün nasılsın?', 'How are you today?', 'كيف حالك اليوم؟')}</h2>
      <div class="moods">${[1, 2, 3, 4, 5].map((l) => k.mood(l, { size: 48 })).join('')}</div></section>`,
    time: '14:05', unread: 'messages',
  });
};

const simple = (k) => {
  const { t } = k;
  const roomy = k.scale < 1.2; // larger text: what stood at the end goes below the word
  const tile = (glyph, words, { sub = '', cls = '', trail = '' } = {}) => `<a class="tile ${cls}" data-tap>${k.icon(glyph, { size: 40 })}<span class="words"><span class="title">${words}</span>${sub || !roomy ? `<span class="heading num" style="font-weight:500">${sub || trail}</span>` : ''}</span>${roomy ? trail : ''}</a>`;
  return `${k.statusbar('14:05')}<div class="page"><div class="rootbar has-actions"><h1 class="title grow">${t('30 Aralık Çarşamba', 'Wednesday, December 30', 'الأربعاء، 30 ديسمبر')}</h1>${k.iconButton('gearSix', { colour: 'var(--ink-soft)' })}</div>
  <div class="tiles">
    ${tile('check', t('İyiyim', 'I’m OK', 'أنا بخير'), { cls: 'first' })}
    ${tile('phone', t('Ara', 'Call', 'اتصال'), { trail: roomy ? k.stack(['ayse', 'mehmet', 'zeynep'], { size: 44, behind: 'var(--card)' }) : '' })}
    ${tile('chatCircle', t('Mesajlar', 'Messages', 'الرسائل'), { trail: `<span class="lit-pill heading num" style="padding:${roomy ? '6px 12px' : '0 10px'}">${t('2 yeni', '2 new', '2 جديدة')}</span>` })}
    ${tile('pill', t('İlaçlarım', 'My medicines', 'أدويتي'), { trail: '<span class="heading num" style="font-weight:500">21:00</span>' })}
    ${tile('siren', t('Yardım iste', 'Get help', 'طلب المساعدة'), { cls: 'sos', sub: t('Basılı tut', 'Hold', 'ضغطة مطوّلة') })}
  </div></div>${k.gesture()}`;
};

export default {
  today: { looks: ALL, render: today },
  simple: { looks: ALL, render: simple },
};
