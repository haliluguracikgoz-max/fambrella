// Slice f-daily: Bugün, big-button mode, mood, feed.
import { ALL } from '../lib/looks.mjs';

export const css = `
.entry { display: flex; gap: 12px; padding: 10px 20px; }
.entry .when { line-height: calc(24px*var(--s)); }
.entry .when:has(> .check) { display: flex; align-items: center; height: calc(24px*var(--s)); }
.entry .what { flex: 1; min-width: 0; }
.entry .what > * { display: block; }
.entry.done { color: var(--ink-soft); }
.entry .lit { display: inline-block; background: var(--sun); color: var(--on-sun); border-radius: 12px; margin: -4px -7px; padding: 4px 7px; line-height: calc(24px*var(--s)); }
.entry .do { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; margin-top: 8px; }
.entry.first-task { margin-top: 12px; }
.entry > .end { flex: none; display: flex; align-items: center; height: calc(24px*var(--s)); }
.entry .sign { display: grid; place-items: center; width: 20px; height: calc(24px*var(--s)); position: relative; }
.entry .sign.lit { color: var(--on-sun); background: none; margin: 0; padding: 0; }
.entry .sign.lit::before { content: ''; position: absolute; width: 34px; height: 32px; border-radius: 12px; background: var(--sun); z-index: -1; }
.entry { position: relative; z-index: 0; }
.btn.week { display: inline-flex; min-height: 48px; margin: 0; }
.moods { display: flex; justify-content: space-between; padding: 12px 18px 0; }
.tiles { flex: 1; padding: 8px 20px 36px; display: flex; flex-direction: column; gap: 12px; }
.tile { flex: 1 1 0; min-height: min-content; border-radius: 20px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); display: flex; align-items: center; gap: 20px; padding: 14px 24px; }
.tile.first { background: var(--action); color: var(--on-action); box-shadow: none; }
.tile.sos { background: var(--sos); color: var(--on-sos); box-shadow: none; }
.tile .words { flex: 1; min-width: 0; }
.tile .words > * { display: block; }
.tile.person { gap: 16px; padding: 12px 20px; }
.back-in-words { display: inline-flex; align-items: center; gap: 8px; min-height: 56px; padding: 0 20px; align-self: flex-start; }
`;

const entryOf = (k) => ({ when, sign, face, what, sub, trail = '', lit, done, missed, body = '', cls = '' }) => {
  const start = sign ? `<span class="sign${lit ? ' lit' : ''}">${k.icon(sign, { size: 20 })}</span>` : face ? `<span style="display:block;height:calc(24px*var(--s));display:flex;align-items:center">${k.avatar(face, { size: 28 })}</span>` : lit ? `<span class="lit">${when}</span>` : when;
  return `<li class="entry${done ? ' done' : ''} ${cls}"><span class="${lit && !sign ? 'label' : 'body soft'} num when"${missed ? ' style="color:var(--warn)"' : ''}>${start}</span>
    <div class="what"><span class="${lit ? 'heading' : 'body'}">${what}</span>${sub ? `<span class="caption num soft">${sub}</span>` : ''}${body}</div>${trail ? `<span class="end">${trail}</span>` : ''}</li>`;
};
/** The way to the week: a line of its own, with the title of the page it opens. */
const week = (k, above) => `<div style="padding:${above}px 6px 0">${k.button(k.t('Bu hafta nasıldık?', 'How was our week?', 'كيف كان أسبوعنا؟'), { kind: 'quiet', dense: true })}</div>`.replace('class="btn', 'class="btn week');
const moods = (k, chosen) => {
  const { t } = k, question = t('Keyfin nasıl?', 'How’s your mood?', 'كيف مزاجك؟');
  return chosen
    ? `<section style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:32px 6px 0 20px"><h2 class="heading">${question}</h2><span style="display:flex;align-items:center">${k.mood(chosen, { size: 40 })}${k.button(t('Değiştir', 'Change'), { kind: 'quiet', dense: true })}</span></section>${week(k, 12)}`
    : `<section style="padding-top:32px"><h2 class="heading" style="padding:0 20px">${question}</h2><div class="moods">${[1, 2, 3, 4, 5].map((l) => k.mood(l, { size: 48 })).join('')}</div></section>${week(k, 12)}`;
};
const taken = (k, kind) => k.button(k.t('Aldım', 'Taken', 'تم التناول'), { kind, dense: true, style: 'min-width:104px' });

const day = (k, { entries, chosen, toast }) => k.root({
  tab: 'today', title: k.t('30 Aralık Çarşamba', 'Wednesday, December 30', 'الأربعاء، 30 ديسمبر'), actions: k.iconButton('plus'),
  body: `<ol style="padding-top:8px">${entries.map(entryOf(k)).join('')}</ol>${moods(k, chosen)}`,
  toast, time: '14:05', unread: 'messages',
});

const today = (k) => {
  const { t } = k, pills = t('Antibiyotik', 'Antibiotic', 'مضاد حيوي');
  const entries = [
    { when: '06:00', what: pills, done: true, trail: k.icon('check', { size: 20 }) },
    { when: '14:00', lit: true, what: pills, sub: t('1 kapsül, tok karnına', '1 capsule, after food', 'كبسولة واحدة بعد الأكل'),
      body: `<div class="do">${taken(k)}${k.button(t('10 dk ertele', 'In 10 min', 'بعد 10 د'), { kind: 'quiet', dense: true })}</div>` },
    { when: '15:30', what: t('Diş hekimi', 'Dentist', 'طبيب الأسنان'), sub: t('Bahariye', 'Bahariye', 'بهارية'), trail: k.avatar('can', { size: 28 }) },
    { when: '19:30', what: t('Akşam yemeği', 'Dinner', 'العشاء'), sub: t('Kuzguncuk', 'Kuzguncuk', 'كوزغونجوك'), trail: k.stack(['nermin', 'kemal', 'mehmet', 'zeynep']) },
    { cls: 'first-task', when: k.check(false), what: t('Kombi servisini ara', 'Call the boiler service', 'الاتصال بصيانة السخّان') },
    { when: k.check(false), what: t('Mandalina ve kestane al', 'Buy tangerines and chestnuts', 'شراء اليوسفي والكستناء') },
  ];
  return day(k, { entries });
};

/** Everything at once: only the question is lit, so only its button is filled. */
const busy = (k) => {
  const { t } = k, pills = t('Antibiyotik', 'Antibiotic');
  return day(k, { entries: [
    { sign: 'handWaving', lit: true, what: t('Nasılsın?', 'How are you?'), trail: k.avatar('nermin', { size: 28 }),
      body: `<div class="do">${k.button(t('İyiyim', 'I’m OK'), { dense: true, style: 'min-width:104px' })}${k.button(t('Yardım lazım', 'I need help'), { kind: 'quiet', dense: true })}</div>` },
    { sign: 'path', what: t('Eve yolculuk', 'On the way home'), sub: t('12 dk sonra varış', 'There in 12 min') },
    { face: 'nermin', what: t('Nermin 71 yaşında', 'Nermin is 71 today'), trail: `<span class="soft">${k.icon('cake', { size: 20 })}</span>` },
    { sign: 'check', done: true, what: t('2 tamamlandı', '2 done'), trail: k.icon('caretDown', { size: 20 }) },
    { when: '08:30', missed: true, what: pills, sub: t('1 kapsül, tok karnına', '1 capsule, after food'), body: `<div class="do">${taken(k, 'outline')}</div>` },
    { when: '12:00', what: t('Faturayı öde', 'Pay the bill'), trail: k.check(false) },
    { when: '15:30', what: t('Diş hekimi ve ardından veli toplantısı', 'Dentist and then the parents’ evening'), sub: 'Bahariye', trail: k.stack(['can', 'zeynep']) },
    { cls: 'first-task', when: k.check(false), what: t('Kombi servisini ara', 'Call the boiler service') },
  ] });
};

/** The mood is given: one line is left, and the sentence is offered once. */
const answered = (k) => {
  const { t } = k, pills = t('Antibiyotik', 'Antibiotic');
  return day(k, { chosen: 4, toast: { text: t('Ailen görecek', 'Your family will see it'), action: t('Bir cümle ekle', 'Add a sentence') }, entries: [
    { sign: 'check', done: true, what: t('2 tamamlandı', '2 done'), trail: k.icon('caretDown', { size: 20 }) },
    { when: '15:30', what: t('Diş hekimi', 'Dentist'), sub: 'Bahariye', trail: k.avatar('can', { size: 28 }) },
    { when: '19:30', what: t('Akşam yemeği', 'Dinner'), sub: 'Kuzguncuk', trail: k.stack(['nermin', 'kemal', 'mehmet', 'zeynep']) },
    { when: '22:00', what: pills, sub: t('1 kapsül, tok karnına', '1 capsule, after food') },
    { cls: 'first-task', when: k.check(false), what: t('Kombi servisini ara', 'Call the boiler service') },
    { when: k.check(false), what: t('Mandalina ve kestane al', 'Buy tangerines and chestnuts') },
  ] });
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

/** "Ara": who is where, in words, and one tap calls. In this mode the arrow back carries its word. */
const simpleCall = (k) => {
  const { t } = k;
  const place = { office: t('İşte', 'At work', 'في العمل'), school: t('Okulda', 'At school', 'في المدرسة'), home: t('Evde', 'At home', 'في البيت') };
  const one = (who, at) => `<a class="tile person" data-tap>${k.avatar(who, { size: 64 })}<span class="words"><span class="title">${k.name(who)}</span><span class="heading soft" style="font-weight:400">${place[at]}</span></span>${k.icon('phone', { size: 32 })}</a>`;
  return `${k.statusbar('14:05')}<div class="page"><a class="back-in-words heading" data-tap>${k.icon('arrowLeft')}${t('Geri', 'Back', 'رجوع')}</a>
    <h1 class="title" style="padding:4px 20px 12px">${t('Kimi arayalım?', 'Who should we call?', 'بمن نتصل؟')}</h1>
    <div class="tiles" style="padding-top:0">${one('ayse', 'office')}${one('mehmet', 'office')}${one('zeynep', 'school')}${one('can', 'school')}${one('kemal', 'home')}</div></div>${k.gesture()}`;
};

export default {
  today: { looks: ALL, render: today },
  'today-busy': { looks: ['tr', 'dark', 'big'], render: busy },
  'today-answered': { looks: ['tr', 'dark', 'big'], render: answered },
  simple: { looks: ALL, render: simple },
  'simple-call': { looks: ['tr', 'dark', 'big'], render: simpleCall },
};
