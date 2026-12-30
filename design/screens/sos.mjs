// Slice f-sos: SOS, silent SOS, siren, crash. The full-screen alerts are drawn by n-alert.
import { ALL } from '../lib/looks.mjs';
import { css as emergency, panel, shelter } from '../lib/emergency.mjs';

export const views = {
  danger: { center: [29.03817, 40.9813], zoom: 14.9, padding: { top: 138, bottom: 440, left: 0, right: 0 }, themes: ['light', 'dark'], spots: { zeynep: [29.03796, 40.98107] } },
};

export const css = `${emergency}
.faces { display: flex; gap: 8px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 0 20px; }
.quickrow { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; align-self: stretch; }
.legend { display: flex; flex-direction: column; gap: 12px; padding: 0 20px; }
.legend > div { display: flex; align-items: center; gap: 14px; }
`;

const others = ['mehmet', 'zeynep', 'can', 'nermin', 'kemal'];

const rest = (k) => {
  const { t } = k;
  return `${k.statusbar('14:05')}<div class="page"><div class="stage">
      <h1 class="title">${t('2 saniye basılı tut', 'Hold for 2 seconds', 'ضغطة مطوّلة لثانيتين')}</h1>
      <p class="body soft" style="margin-top:4px">${t('Konumun ailene gider', 'Your family gets your location', 'يصل موقعك إلى عائلتك')}</p>
      <div style="flex:5"></div>${shelter(k, others, '<div class="disc216 red"><span class="sosword">SOS</span></div>')}<div style="flex:3"></div>
    </div><div style="padding-bottom:8px">
      ${k.row({ glyph: 'speakerSimpleSlash', title: t('Sessiz SOS', 'Silent SOS', 'نداء صامت'), go: true })}${k.hair(60)}
      ${k.row({ glyph: 'phone', title: t('Acil çağrı', 'Emergency call', 'مكالمة طوارئ'), trail: '<span class="label num">112</span>' })}
    </div>${k.tabs('sos')}</div>${k.gesture()}`;
};

/** The first visit: the same press, but nobody hears of it. */
const practice = (k) => {
  const { t } = k;
  return `${k.statusbar('10:12')}<div class="page"><div class="stage">
      <h1 class="title">${t('Önce bir dene', 'Try it first')}</h1><p class="body soft" style="margin-top:4px">${t('Alıştırmada kimseye haber gitmez', 'Nobody is told while you practise')}</p>
      <div style="flex:5"></div>${shelter(k, others, `<div class="disc216 empty"><span class="sosword">SOS</span></div>`)}
      <p class="body" style="margin-top:28px;max-width:280px">${t('Düğmeye 2 saniye basılı tut', 'Hold the button for 2 seconds')}</p><div style="flex:3"></div>
    </div><div style="padding:0 20px 20px">${k.button(t('Alıştırmayı atla', 'Skip practice'), { kind: 'quiet' })}</div>${k.tabs('sos')}</div>${k.gesture()}`;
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

const alarm = (k) => `${k.statusbar('21:41', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `${k.avatar('zeynep', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Zeynep yardım istiyor', 'Zeynep needs help', 'زينب تحتاج إلى مساعدة')}</h1><p class="heading num" style="margin-top:8px;font-weight:500">${k.t('Evden 1,2 km · Şimdi', '1.2 km from home · Now', '1.2 كم من البيت · الآن')}</p>`)}
  <div class="answers">${k.button(k.t('Geliyorum', 'I’m coming', 'أنا قادم إليك'), { kind: 'tall' })}${k.button(k.t('Ara', 'Call', 'اتصال'), { kind: 'outline tall', glyph: 'phone' })}
  ${k.button(k.t('Acil çağrı 112', 'Emergency call 112', 'مكالمة طوارئ 112'), { kind: 'quiet' })}</div>${k.gesture()}`;

const received = (k) => {
  const { t } = k;
  return `${k.map('danger', [{ who: 'zeynep', lit: true, state: 'sos', at: [180, 261] }], { track: [[272, 410], [265, 392], [250, 364], [234, 338], [215, 310], [202, 291], [190, 274], [180, 261]] })}
  ${k.canopy(['ayse', 'zeynep', 'can', 'nermin', 'kemal', 'mehmet'].map((who) => ({ who, state: { ayse: 'coming', zeynep: 'sos', nermin: 'seen' }[who] })), { lit: 'zeynep' })}${k.statusbar('21:42', { light: true })}<div style="flex:1"></div>
  <section class="sheet on-map" style="height:358px;position:relative;z-index:10;overflow:hidden"><div class="handle"></div>
    <header style="padding:4px 20px 0"><h1 class="title">${t('Zeynep yardım istiyor', 'Zeynep needs help')}</h1><p class="body soft num">${t('Evden 1,2 km, 1 dakikadır · Pil %41', '1.2 km from home, for 1 min · Battery 41%')}</p></header>
    <div class="two" style="margin-top:20px">${k.button(t('Geliyorum', 'I’m coming'))}${k.button(t('Ara', 'Call'), { kind: 'outline', glyph: 'phone' })}</div>
    <div style="padding-top:12px">${k.row({ lead: k.avatar('ayse', { size: 44, state: 'coming' }), title: t('Ayşe geliyor', 'Ayşe is coming'), value: t('4 dk', '4 min') })}${k.hair(76)}
    ${k.row({ lead: `<span style="width:44px;display:grid;place-items:center">${k.icon('phone')}</span>`, title: t('Acil çağrı', 'Emergency call'), sub: t('Konum: 40.97890, 29.03500', 'Location: 40.97890, 29.03500'), trail: '<span class="label num">112</span>' })}</div>
  </section>${k.tabs('family')}${k.gesture()}`;
};

// Silent SOS ---------------------------------------------------------------
const silentStart = (k) => {
  const { t } = k;
  const line = (n, words) => `<div>${Array.from({ length: 3 }, (_, i) => k.check(i < n)).join('')}<span class="body" style="margin-inline-start:4px">${words}</span></div>`;
  return k.page({
    title: t('Sessiz SOS', 'Silent SOS'), time: '14:05', sub: t('Telefonun ses çıkarmaz, titremez. Ailen aramaz, yazmaz.', 'Your phone makes no sound and does not vibrate. Your family will not call or write.'),
    body: `<p class="body" style="padding:12px 20px 16px">${t('Başlayınca bir alışveriş listesi görürsün. İşaretler yalnızca sana konuşur:', 'Once it runs you see a shopping list. Its ticks speak only to you:')}</p>
      <div class="legend">${line(1, t('Gönderildi', 'Sent'))}${line(2, t('Görüldü', 'Seen'))}${line(3, t('Biri geliyor', 'Someone is coming'))}</div>
      <div style="display:grid;place-items:center;padding-top:44px"><div class="disc216 dark" style="width:168px;height:168px"><span class="heading">${t('Basılı tut', 'Hold')}</span></div></div>`,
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
      ${k.group([k.row({ lead: k.avatar('Selin', { size: 44 }), title: 'Selin', sub: t('SMS ile', 'By text message'), trail: k.check(true) })], { title: t('Acil durum kişileri', 'Emergency contacts'), from: 76 })}`,
  });
};

/** What the phone of the person in danger shows: an ordinary list. Three ticks mean that someone is coming. */
const silent = (k) => {
  const { t } = k;
  const item = (words, amount, on) => `<div class="row" style="gap:14px">${k.check(on)}<span class="body texts${on ? ' soft' : ''}">${words}</span><span class="caption num soft">${amount}</span></div>`;
  return k.page({
    title: t('Market', 'Groceries'), time: '21:43', actions: k.iconButton('dotsThree'),
    body: [item(t('Süt', 'Milk'), '2 L', true), item(t('Ekmek', 'Bread'), '2', true), item(t('Yumurta', 'Eggs'), '10', true), item(t('Domates', 'Tomatoes'), '1 kg'), item(t('Beyaz peynir', 'White cheese'), '500 g'), item(t('Çay', 'Tea'), '1'), item(t('Bulaşık deterjanı', 'Dish soap'), '1')].join(k.hair(60)),
    bottom: `<div class="field"><span class="body soft">${t('Ekle', 'Add')}</span></div>`,
  });
};

const silentAlarm = (k) => `${k.statusbar('21:41', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `${k.avatar('zeynep', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Arama, mesaj atma', 'Don’t call, don’t write')}</h1><p class="heading" style="margin-top:8px;font-weight:500">${k.t('Zeynep sessizce yardım istiyor', 'Zeynep is asking for help in silence')}</p>`)}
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

const sirenAlarm = (k) => `${k.statusbar('14:08', { colour: 'var(--on-sun)' })}${panel(k, 'sun', `${k.avatar('ayse', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('Ayşe sana sesleniyor', 'Ayşe is calling you')}</h1><p class="heading" style="margin-top:8px;font-weight:500">${k.t('Beni ara', 'Call me')}</p>`, { crest: 520 })}
  <div class="answers">${k.button(k.t('Buradayım', 'I’m here'), { kind: 'tall' })}</div>${k.gesture()}`;

const crash = (k) => {
  const c = 2 * Math.PI * 95;
  return `${k.statusbar('18:12', { colour: 'var(--on-sos)' })}${panel(k, 'sos', `<div style="position:relative;width:200px;height:200px;display:grid;place-items:center"><svg width="200" height="200" style="position:absolute;transform:rotate(-90deg)" fill="none" stroke="currentColor" stroke-width="10"><circle cx="100" cy="100" r="95" opacity=".25"/><circle cx="100" cy="100" r="95" stroke-linecap="round" stroke-dasharray="${c * 24 / 30} ${c}"/></svg><span class="hero" style="font-size:88px;line-height:88px">24</span></div>
  <h1 class="display" style="margin-top:24px">${k.t('Kaza mı oldu?', 'Did you crash?')}</h1><p class="heading" style="margin-top:4px;font-weight:500">${k.t('Yanıt vermezsen SOS başlar', 'Without an answer, SOS starts')}</p>`)}
  <div class="answers">${k.button(k.t('İyiyim', 'I’m OK'), { kind: 'tall' })}${k.button(k.t('Yardım çağır', 'Get help'), { kind: 'emergency tall' })}</div>${k.gesture()}`;
};

export default {
  rest: { looks: ALL, render: rest },
  practice: { render: practice },
  running: { looks: ['tr', 'dark', 'ar'], render: onTheWay },
  'running-sms': { render: noInternet },
  alarm: { looks: ['tr', 'dark'], render: alarm },
  received: { render: received },
  'silent-start': { render: silentStart },
  'silent-people': { render: silentPeople },
  silent: { render: silent },
  'silent-alarm': { render: silentAlarm },
  siren: { render: siren },
  'siren-running': { render: sirenRunning },
  'siren-alarm': { render: sirenAlarm },
  crash: { render: crash },
};
