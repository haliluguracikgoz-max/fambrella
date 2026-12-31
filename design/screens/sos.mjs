// Slice f-sos: SOS, silent SOS, siren, crash. The full-screen alerts are drawn by n-alert.
import { ALL } from '../lib/looks.mjs';
import { css as emergency, panel, shelter } from '../lib/emergency.mjs';
import { adding, basket, item, lines } from './plan.mjs';

export const views = {
  danger: { center: [29.03817, 40.9813], zoom: 14.9, padding: { top: 138, bottom: 440, left: 0, right: 0 }, themes: ['light', 'dark'], spots: { zeynep: [29.03796, 40.98107] } },
};

export const css = `${emergency}
.faces { display: flex; gap: 8px; }
.two { padding: 0 20px; }
.quickrow { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; align-self: stretch; }
.legend { display: grid; grid-template-columns: 76px 1fr; gap: 6px 12px; padding: 10px 20px 0; align-items: center; }
.legend > span { display: flex; gap: 4px; justify-content: flex-end; color: var(--ink-soft); }
`;

const others = ['mehmet', 'zeynep', 'can', 'nermin', 'kemal'];

/** `first`: until somebody has practised once, a quiet row offers it. The button is the real one from the first moment. */
const rest = (k, { first = false } = {}) => {
  const { t } = k;
  return `${k.statusbar('14:05')}<div class="page"><div class="stage">
      <h1 class="title">${t('2 saniye basılı tut', 'Hold for 2 seconds', 'ضغطة مطوّلة لثانيتين')}</h1>
      <p class="body soft" style="margin-top:4px">${t('Konumun ailene gider, 112 aranmaz', 'Alerts your family, not 112', 'يصل موقعك إلى عائلتك')}</p>
      <div style="flex:5"></div>${shelter(k, others, '<div class="disc216 red"><span class="sosword">SOS</span></div>')}<div style="flex:3"></div>
    </div><div style="padding-bottom:8px">
      ${first ? k.row({ glyph: 'handTap', title: t('Alıştırma yap', 'Practise', 'تدريب'), value: t('Kimseye haber gitmez', 'Nobody is told', 'لا يُبلَّغ أحد') }) + k.hair(60) : ''}
      ${k.row({ glyph: 'speakerSimpleSlash', title: t('Sessiz SOS', 'Silent SOS', 'استغاثة صامتة') })}${k.hair(60)}
      ${k.row({ glyph: 'phone', title: t('Acil çağrı', 'Emergency call', 'مكالمة طوارئ'), trail: '<span class="label num">112</span>' })}
    </div>${k.tabs('sos')}</div>${k.gesture()}`;
};

/** The same press, but nobody hears of it. The empty disc and the title say so; it opens only when somebody asks for it. */
const practice = (k) => {
  const { t } = k;
  return `${k.statusbar('10:12')}<div class="page"><div class="bar">${k.iconButton('arrowLeft')}</div><div class="stage" style="padding-top:0">
      <h1 class="title">${t('Alıştırma', 'Practice')}</h1><p class="body soft" style="margin-top:4px">${t('Kimseye haber gitmez', 'Nobody is told')}</p>
      <div style="flex:5"></div>${shelter(k, others, `<div class="disc216 empty"><span class="sosword">SOS</span></div>`)}
      <p class="body" style="margin-top:28px;max-width:280px">${t('Butonu 2 saniye basılı tut', 'Hold the button for 2 seconds')}</p><div style="flex:4"></div>
    </div></div>${k.gesture()}`;
};

/** Zeynep's phone. The same picture as at rest, only now it answers: does somebody know? */
const running = (k, { title, line, people, time, note, disc = 'live' }) => `${k.statusbar('21:42')}<div class="page"><div class="stage">
      <h1 class="title">${title}</h1><p class="body soft num" style="margin-top:4px">${line}</p>
      <div style="flex:5"></div>${shelter(k, people, `<div class="disc216 ${disc}"><span class="hero">${time}</span><span class="label">${k.t('SOS açık', 'SOS is on', 'النداء مفعّل')}</span></div>`)}
      <p class="body" style="margin-top:28px;max-width:280px">${note}</p><div style="flex:3"></div>
    </div><div class="answers">
      ${k.button(k.t('Acil çağrı 112', 'Emergency call 112', 'مكالمة طوارئ 112'), { kind: 'emergency', glyph: 'phone' })}
      ${k.button(k.t('Güvendeyim', 'I’m safe', 'أنا بأمان'), { kind: 'outline' })}
    </div></div>${k.gesture()}`;

const onTheWay = (k) => running(k, {
  title: k.t('Ayşe geliyor', 'Ayşe is coming', 'عائشة في الطريق إليك'), line: k.t('4 dakika uzakta', '4 minutes away', 'على بعد 4 دقائق'), time: '1:24',
  people: [{ who: 'ayse', state: 'coming' }, { who: 'mehmet', state: 'seen' }, { who: 'can' }, { who: 'nermin', state: 'seen' }, { who: 'kemal', state: 'sms' }],
  note: k.t('Kemal: telefon kapalı, SMS gönderildi', 'Kemal: phone off, text message sent', 'كمال: الهاتف مغلق، أُرسلت رسالة نصية'),
});
const noInternet = (k) => running(k, {
  title: k.t('SMS gönderiliyor', 'Sending text messages', 'جارٍ إرسال رسائل نصية'), line: k.t('İnternet yok, denemeye devam ediyoruz', 'No internet, we keep trying', 'لا يوجد إنترنت، نواصل المحاولة'), time: '0:19',
  people: [{ who: 'ayse', state: 'sms' }, { who: 'mehmet', state: 'sms' }, { who: 'can', state: 'waiting' }, { who: 'nermin', state: 'waiting' }, { who: 'kemal', state: 'waiting' }],
  note: k.t('2 kişiye gitti, 3 kişi sırada', 'Sent to 2, 3 more in line', 'وصلت إلى 2، والباقي 3'),
});

const alarm = (k) => `${k.statusbar('21:41', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `${k.avatar('zeynep', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Zeynep yardım istiyor', 'Zeynep needs help', 'زينب تحتاج إلى مساعدة')}</h1><p class="heading num" style="margin-top:8px;font-weight:500">${k.t('Evden 1,2 km · Şimdi', '1.2 km from home · Now', '1.2 كم من البيت · الآن')}</p>`, { own: true })}
  <div class="answers">${k.button(k.t('Geliyorum', 'I’m coming', 'أنا قادم إليك'), { kind: 'tall' })}${k.button(k.t('Ara', 'Call', 'اتصال'), { kind: 'outline tall', glyph: 'phone' })}
  ${k.button(k.t('Acil çağrı 112', 'Emergency call 112', 'مكالمة طوارئ 112'), { kind: 'quiet' })}</div>${k.gesture()}`;

/**
 * `waiting`: "Geliyorum" without internet. The clock says that she has not heard of it, so the call is the filled button.
 * The last row is the way to one's own SOS while somebody else's fills the screen. It opens the page of the red button, which has to be held.
 */
const received = (k, { waiting = false } = {}) => {
  const { t } = k;
  const phone = `<span style="width:44px;display:grid;place-items:center">${k.icon('phone')}</span>`;
  const own = `<span style="width:44px;display:grid;place-items:center">${k.icon('siren')}</span>`;
  return `${k.map('danger', [{ who: 'zeynep', lit: true, state: 'sos', at: [180, 261] }], { track: [[272, 410], [265, 392], [250, 364], [234, 338], [215, 310], [202, 291], [190, 274], [180, 261]] })}
  ${k.canopy(['ayse', 'zeynep', 'can', 'nermin', 'kemal', 'mehmet'].map((who) => ({ who, state: { ayse: 'coming', zeynep: 'sos', nermin: 'seen' }[who] })), { lit: 'zeynep' })}${k.statusbar('21:42', { light: true })}<div style="flex:1"></div>
  <section class="sheet on-map" style="min-height:432px;padding-bottom:32px;position:relative;z-index:10;clip-path:inset(-40px 0 0)"><div class="handle"></div>
    <header style="display:flex;align-items:flex-start;padding-block:4px 0;padding-inline:20px 4px"><div style="flex:1"><h1 class="title">${t('Zeynep yardım istiyor', 'Zeynep needs help')}</h1><p class="body soft num">${t('Evden 1,2 km, 1 dakikadır · Pil %41', '1.2 km from home, for 1 min · Battery 41%')}</p></div>${k.iconButton('x')}</header>
    ${waiting ? `<div style="display:flex;gap:8px;padding:12px 20px 0">${k.icon('clock', { size: 20 })}<div><p class="label">${t('Zeynep henüz haber almadı', 'We haven’t told Zeynep yet')}</p><p class="caption soft">${t('İnternet gelince haber verilecek', 'They’ll know when the internet is back')}</p></div></div>` : ''}
    <div class="two" style="margin-top:${waiting ? 16 : 20}px">${waiting ? k.button(t('Ara', 'Call'), { glyph: 'phone' }) + k.button(t('Yol tarifi', 'Directions'), { kind: 'outline', glyph: 'navigationArrow' }) : k.button(t('Geliyorum', 'I’m coming')) + k.button(t('Ara', 'Call'), { kind: 'outline', glyph: 'phone' })}</div>
    <div style="padding-top:12px">${waiting ? '' : k.row({ lead: k.avatar('ayse', { size: 44, state: 'coming' }), title: t('Ayşe geliyor', 'Ayşe is coming'), value: t('4 dk', '4 min') }) + k.hair(76)}
    ${k.row({ lead: phone, title: t('Acil çağrı', 'Emergency call'), sub: t('Konum: 40.97890, 29.03500', 'Location: 40.97890, 29.03500'), trail: '<span class="label num">112</span>' })}${k.hair(76)}
    ${k.row({ lead: own, title: t('Bana da yardım lazım', 'I need help too') })}</div>
  </section>${k.gesture()}`;
};

// Silent SOS ---------------------------------------------------------------
/** The words of PLAY.md 5.6, sentence by sentence. The third one is laid out as a list. */
export const SILENT = [
  ['Sessiz SOS sürerken telefonun ses çıkarmaz.', 'While a silent SOS runs, your phone makes no sound.'],
  ['Uygulamadan başlatırsan ekranda sıradan bir alışveriş listesi görünür.', 'If you start it in the app, the screen shows what looks like an ordinary shopping list.'],
  ['İlk üç işaret sana şunu söyler:', 'The first three ticks tell you:'],
  ['gönderildi', 'sent'], ['görüldü', 'seen'], ['biri geliyor', 'someone is coming'],
  ['Karodan, kısayoldan veya saatten başlatırsan ekranda hiçbir şey açılmaz.', 'If you start it from the tile, the shortcut or the watch, nothing opens on the screen.'],
];

/** The button first, for whoever has no time to read. Below it what will happen, for whoever looks at it in peace. */
const silentStart = (k) => {
  const { t } = k;
  const tick = (n, words) => `<span>${Array.from({ length: n }, () => k.icon('check', { size: 20 })).join('')}</span><b class="body" style="font-weight:400">${words}</b>`;
  return k.page({
    title: t('Sessiz SOS', 'Silent SOS'), time: '14:05',
    body: `<div style="display:grid;place-items:center;padding:4px 0 28px"><div class="disc216 dark" style="width:168px;height:168px"><span class="heading">${t('Basılı tut', 'Hold')}</span></div></div>
      <p class="body" style="padding:0 20px">${t(...SILENT[0])} ${t(...SILENT[1])}</p>
      <p class="body" style="padding:12px 20px 0">${t(...SILENT[2])}</p>
      <div class="legend">${tick(1, t(...SILENT[3]))}${tick(2, t(...SILENT[4]))}${tick(3, t(...SILENT[5]))}</div>
      <p class="body" style="padding:12px 20px 0">${t('Bitirmek için listenin adını basılı tut.', 'To end it, hold the name of the list.')}</p>
      <p class="caption soft" style="padding:12px 20px 0">${t(...SILENT[6])}</p>`,
    bottom: `<div style="margin:0 -20px -8px">${k.row({ title: t('Kime gider', 'Who gets it'), go: true })}</div>`,
  });
};

const silentPeople = (k) => {
  const { t } = k;
  const person = (who, on) => k.row({ lead: k.avatar(who, { size: 44 }), title: k.name(who), trail: k.check(on) });
  return k.page({
    title: t('Sessiz SOS kime gider?', 'Who gets your silent SOS?'), time: '14:06', sub: t('Bu seçimi yalnızca sen görürsün.', 'Only you can see this choice.'),
    body: `<div style="padding:0 20px 8px">${k.segments([t('Bütün aile', 'Whole family'), t('Seçtiklerim', 'People I choose')], 1)}</div>
      ${person('mehmet', false)}${k.hair(76)}${person('zeynep', true)}${k.hair(76)}${person('nermin', true)}${k.hair(76)}${person('kemal', true)}${k.hair(76)}${person('can', false)}
      ${k.group([k.row({ lead: k.avatar('Selin', { size: 44 }), title: 'Selin', sub: t('SMS ile', 'By text message'), trail: k.check(true) })], { title: t('Acil durum kişileri', 'Emergency contacts'), from: 76 })}
      <p class="caption soft" style="padding:16px 20px 0">${t('Seçmediklerin hiçbir şey öğrenmez. SOS bitince yerini yeniden görürler, bitirirken bunu kapatabilirsin.', 'Those you leave out learn nothing. Once it is over they see where you are again, unless you turn that off when you end it.')}</p>`,
  });
};

/** What the phone of the person in danger shows: the page of plan/shopping, piece by piece. Three in the basket mean that someone is coming. */
const silent = (k) => {
  const { t } = k;
  const sunk = (words, amount) => item(k, words, { amount, sunk: true });
  return k.page({
    title: t('Market', 'Groceries'), time: '21:43', actions: k.iconButton('dotsThree'),
    body: `${lines(k, [item(k, t('Domates', 'Tomatoes'), { amount: '1 kg' }), item(k, t('Beyaz peynir', 'White cheese'), { amount: '500 g' }), item(k, t('Çay', 'Tea')), item(k, t('Bulaşık deterjanı', 'Dish soap'))])}
      ${basket(k, [sunk(t('Yumurta', 'Eggs'), '10'), sunk(t('Ekmek', 'Bread'), '2'), sunk(t('Süt', 'Milk'), '2 L')])}`,
    bottom: adding(k),
  });
};

/** Before it ends, and before the phone asks for its lock: who knows, and who will see her again. In the words of a list. */
const silentEnd = (k) => {
  const { t } = k;
  const again = (who) => k.row({ lead: k.avatar(who, { size: 44 }), title: k.name(who), trail: k.toggle(true) });
  return k.page({
    title: t('Liste bitti mi?', 'Is the list done?'), time: '22:18', sub: t('Nermin geliyor, Kemal ve Zeynep gördü', 'Nermin is coming, Kemal and Zeynep have seen it'),
    body: `<h2 class="caption soft" style="padding:12px 20px 4px">${t('Bundan sonra kimler görsün?', 'Who may see it from now on?')}</h2>${again('mehmet')}${k.hair(76)}${again('can')}`,
    bottom: k.button(t('Bitir', 'Done')),
  });
};

const silentAlarm = (k) => `${k.statusbar('21:41', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `${k.avatar('zeynep', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Arama, mesaj atma', 'Don’t call, don’t write')}</h1><p class="heading" style="margin-top:8px;font-weight:500">${k.t('Zeynep sessizce yardım istiyor', 'Zeynep is asking for help in silence')}</p>`, { own: true })}
  <div class="answers">${k.button(k.t('Konumu göster', 'Show the location'), { kind: 'tall' })}${k.button(k.t('Acil çağrı 112', 'Emergency call 112'), { kind: 'quiet' })}</div>${k.gesture()}`;

// Siren --------------------------------------------------------------------
const siren = (k) => {
  const { t } = k;
  return `${k.statusbar('14:07')}<div class="page"><div class="bar">${k.iconButton('arrowLeft')}</div><div class="stage" style="padding-top:0">
      <h1 class="title">${t('Zeynep duysun', 'Make Zeynep hear it')}</h1><p class="body soft" style="margin-top:4px">${t('Telefon sessizde olsa da çalar', 'Rings even when the phone is on silent')}</p>
      <div style="flex:5"></div>${shelter(k, [{ who: 'mehmet', state: 'waiting' }, { who: 'zeynep', state: 'seen' }, { who: 'can', state: 'waiting' }, { who: 'nermin', state: 'waiting' }, { who: 'kemal', state: 'waiting' }], `<div class="disc216 dark">${k.icon('siren', { fill: true, size: 56 })}<span class="heading">${t('Basılı tut', 'Hold')}</span></div>`)}<div style="flex:4"></div>
    </div>
    <div class="quickrow">${[t('Beni ara', 'Call me'), t('Eve gel', 'Come home'), t('Neredesin?', 'Where are you?'), t('Aşağı in', 'Come down')].map((w, i) => k.chip(w, { on: i === 0 })).join('')}</div>
    <div style="padding:8px 20px 32px"><div class="field"><span class="body soft">${t('Başka bir mesaj', 'Another message')}</span></div></div></div>${k.gesture()}`;
};

const sirenRunning = (k) => {
  const { t } = k;
  return `${k.statusbar('14:08')}<div class="page"><div class="bar"></div><div class="stage" style="padding-top:0">
      <h1 class="title">${t('Telefon çalıyor', 'The phone is ringing')}</h1><p class="body soft num" style="margin-top:4px">${t('0:24 · “Beni ara”', '0:24 · “Call me”')}</p>
      <div style="flex:5"></div>${shelter(k, [{ who: 'zeynep', state: 'ringing' }, { who: 'can', state: 'seen' }, { who: 'kemal', state: 'noSignal' }], `<div class="disc216 dark">${k.icon('stop', { fill: true, size: 48 })}<span class="heading">${t('Durdur', 'Stop')}</span></div>`)}<div style="flex:3"></div>
    </div>
    <div style="padding-bottom:28px">${k.row({ lead: k.avatar('can', { size: 44 }), title: k.name('can'), sub: t('Buradayım dedi', 'Answered “I’m here”') })}${k.hair(76)}
    ${k.row({ lead: k.avatar('kemal', { size: 44 }), title: k.name('kemal'), sub: t('Ulaşılamadı', 'Not reached'), trail: `<span style="display:flex;margin-inline-end:-12px">${k.iconButton('chatText')}${k.iconButton('phone')}</span>` })}</div></div>${k.gesture()}`;
};

const sirenAlarm = (k) => `${k.statusbar('14:08', { colour: 'var(--on-sun)' })}${panel(k, 'sun', `${k.avatar('ayse', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Ayşe sana sesleniyor', 'Ayşe is calling you')}</h1><p class="heading" style="margin-top:8px;font-weight:500">${k.t('Beni ara', 'Call me')}</p>`, { crest: 520, own: true })}
  <div class="answers">${k.button(k.t('Buradayım', 'I’m here'), { kind: 'tall' })}</div>${k.gesture()}`;

const crash = (k) => {
  const c = 2 * Math.PI * 95;
  return `${k.statusbar('18:12', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `<div style="position:relative;width:200px;height:200px;display:grid;place-items:center"><svg width="200" height="200" style="position:absolute;transform:rotate(-90deg)" fill="none" stroke="currentColor" stroke-width="10"><circle cx="100" cy="100" r="95" opacity=".25"/><circle cx="100" cy="100" r="95" stroke-linecap="round" stroke-dasharray="${c * 24 / 30} ${c}"/></svg><span class="hero" style="font-size:88px;line-height:88px">24</span></div>
  <h1 class="display" style="margin-top:24px">${k.t('Kaza mı oldu?', 'Did you crash?')}</h1><p class="heading" style="margin-top:4px;font-weight:500">${k.t('Yanıt vermezsen SOS başlar', 'Without an answer, SOS starts')}</p>`)}
  <div class="answers">${k.button(k.t('İyiyim', 'I’m OK'), { kind: 'tall' })}${k.button(k.t('Yardım iste', 'Get help'), { kind: 'emergency tall' })}</div>${k.gesture()}`;
};

export default {
  rest: { looks: ALL, render: rest },
  'rest-first': { looks: ['tr', 'dark', 'en', 'big'], render: (k) => rest(k, { first: true }) },
  practice: { render: practice },
  running: { looks: ['tr', 'dark', 'ar'], render: onTheWay },
  'running-sms': { render: noInternet },
  alarm: { looks: ['tr', 'dark'], render: alarm },
  received: { render: received },
  'received-waiting': { render: (k) => received(k, { waiting: true }) },
  'silent-start': { render: silentStart },
  'silent-end': { render: silentEnd },
  'silent-people': { render: silentPeople },
  silent: { render: silent },
  'silent-alarm': { render: silentAlarm },
  siren: { render: siren },
  'siren-running': { render: sirenRunning },
  'siren-alarm': { render: sirenAlarm },
  crash: { render: crash },
};
