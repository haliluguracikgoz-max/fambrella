// Slice f-family: the first minutes, from the first screen to home.
import { ALL } from '../lib/looks.mjs';
import { keyboard, umbrella } from '../lib/umbrella.mjs';

export const slice = 'family';
export const css = `
.foot { padding: 12px 20px 32px; display: flex; flex-direction: column; gap: 8px; }
.above-keys { padding: 12px 20px; }
.link { color: var(--rain); font-weight: 600; }
.codes { display: flex; gap: 8px; padding: 0 20px; direction: ltr; } .codes > :nth-child(3) { margin-right: 8px; }
.say { padding: 0 20px; display: flex; flex-direction: column; gap: 12px; }
.answers-row { display: grid; grid-template-columns: 1fr 1.4fr; gap: 8px; padding: 12px 20px 32px; }
`;

const back = (k, trail = '') => `<div class="bar" style="padding-inline-end:20px">${k.iconButton('arrowLeft')}<span style="flex:1"></span>${trail}</div>`;
const head = (title, sub = '') => `<header style="padding:4px 20px 0"><h1 class="title">${title}</h1>${sub ? `<p class="body soft" style="margin-top:4px">${sub}</p>` : ''}</header>`;
const screen = (k, inner, { time = '19:02', light = false } = {}) => `${k.statusbar(time, { light })}<div class="page" style="position:relative;z-index:6">${inner}</div>${k.gesture()}`;

const welcome = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 2, edge: 392 })}${screen(k, `<div style="display:flex;padding:12px 20px 0"><a style="display:flex;align-items:center;gap:8px;min-height:48px;color:var(--on-canopy)" class="label" data-tap>${k.icon('globe', { size: 20 })}${t('Türkçe', 'English', 'العربية')}</a></div>
    <div style="flex:1"></div>
    <div style="padding:0 20px 20px">${k.logo('wordmark', 88)}</div><h1 class="display" style="padding:0 20px">${t('Bütün aile tek şemsiyenin altında', 'The whole family under one umbrella', 'العائلة كلها تحت مظلّة واحدة')}</h1>
    <div class="foot" style="padding-top:28px;gap:12px">${k.button(t('Başla', 'Start', 'البدء'))}
    <p class="caption soft">${t('Başlayarak <a class="link">Kullanım Koşulları</a> ve <a class="link">Gizlilik Politikası</a> metinlerini kabul edersin.', 'By starting you accept the <a class="link">Terms of Use</a> and the <a class="link">Privacy Policy</a>.', 'بالبدء أنت توافق على <a class="link">شروط الاستخدام</a> و<a class="link">سياسة الخصوصية</a>.')}</p></div>`, { light: true })}`;
};

const address = (k, { again = false } = {}) => {
  const { t } = k;
  return screen(k, `${again ? `<div class="bar" style="justify-content:flex-end;padding-inline-end:14px"><a class="label" data-tap style="width:48px;height:48px;border-radius:50%;display:grid;place-items:center;color:var(--sos-text);box-shadow:inset 0 0 0 1.5px var(--sos)">SOS</a></div>` : back(k)}
    ${head(again ? t('Tekrar hoş geldin', 'Welcome back') : t('E-postan nedir?', 'What is your e-mail?'), t('Sana 6 haneli bir kod göndeririz. Şifre yok.', 'We’ll send you a 6-digit code. There is no password.'))}
    <div style="padding:24px 20px 0"><div class="field focus"><span class="body grow">ayse@exmaple.com<span class="caret"></span></span></div>
    ${again ? '' : `<p class="body" style="padding:8px 0 0;min-height:48px;display:flex;align-items:center" data-tap><span>${t('Bu muydu: <a class="link">ayse@example.com</a>', 'Did you mean <a class="link">ayse@example.com</a>?')}</span></p>`}</div>
    <div style="flex:1"></div><div class="above-keys">${k.button(t('Kod gönder', 'Send code'))}</div>${keyboard(k)}`.replace('exmaple', again ? 'example' : 'exmaple'));
};

const code = (k) => {
  const { t } = k;
  return screen(k, `${back(k)}${head(t('Kod e-postanda', 'The code is in your e-mail'), `<span class="ltr">ayse@example.com</span> · <a class="link">${t('Değiştir', 'Change')}</a>`)}
    <div class="codes" style="margin-top:28px">${['4', '8', '1', null, '', ''].map((d) => `<span class="codebox title${d === null ? ' on' : ''}">${d ?? '<span class="caret" style="height:28px"></span>'}</span>`).join('')}</div>
    <p class="body soft num" style="padding:20px 20px 0">${t('Yeni kod 0:42 sonra', 'New code in 0:42')}</p>
    <div style="flex:1"></div>${keyboard(k, { numbers: true })}`);
};

const nameIt = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 196, lean: 0.3, faces: [null, 'ayse', null], size: 80 })}${screen(k, `<div style="height:188px;position:relative"><div style="position:absolute;top:4px;inset-inline-start:4px;color:var(--on-canopy)">${k.iconButton('arrowLeft')}</div>
      <span style="position:absolute;left:198px;top:92px;width:30px;height:30px;border-radius:50%;background:var(--on-sun);color:var(--sun);display:grid;place-items:center">${k.icon('camera', { size: 18 })}</span></div>
    <h1 class="title" style="padding:0 20px">${t('Ailen sana ne diyor?', 'What does your family call you?')}</h1>
    <div style="padding:16px 20px 0"><div class="field focus"><span class="body grow">Ayşe<span class="caret"></span></span></div></div>
    <div style="flex:1"></div><div class="above-keys">${k.button(t('Devam et', 'Continue'))}</div>${keyboard(k)}`, { light: true })}`;
};

const start = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 392, faces: [null, 'ayse', null], size: 96 })}${screen(k, `<div style="flex:1"></div>
    <h1 class="display" style="padding:0 20px">${t('Merhaba Ayşe', 'Hello Ayşe')}</h1><p class="body soft" style="padding:4px 20px 0">${t('Şimdi yanına aileni al.', 'Now bring your family in.')}</p>
    <div class="foot" style="padding-top:40px;gap:12px">${k.button(t('Aile kur', 'Start a family'))}${k.button(t('Davetim var', 'I have an invitation'), { kind: 'outline' })}</div>`, { light: true })}`;
};

// Before joining the server tells the names of the inviter and of the family, the role and the name prepared for me, nothing else.
const invited = (k, { child = false } = {}) => {
  const { t } = k;
  const line = (glyph, words) => `<div style="display:flex;gap:16px">${k.icon(glyph)}<span class="body">${words}</span></div>`;
  return `${umbrella(k, { count: 3, lit: 1, edge: 196, lean: 0.3, faces: [null, 'ayse', { who: child ? 'can' : 'nermin', place: true }], size: 72 })}${screen(k, `<div class="scroll"><div style="height:188px"></div>
    ${head(t('Ayşe seni çağırıyor', 'Ayşe invites you'), t(`Bizimkiler ailesine, ${child ? '13–17 yaş' : 'aile büyüğü'} olarak`, `To the family Bizimkiler, ${child ? 'aged 13–17' : 'as an elder'}`))}
    <p class="label" style="padding:24px 20px 12px">${t('Ailenin yöneticileri', 'The admins of the family')}</p>
    <div class="say">${line('slidersHorizontal', t('Güvenlik ayarlarını, yakınlarını ve telefon numaranı değiştirebilir', 'can change your safety settings, contacts and phone number'))}
      ${line('siren', t('SOS’unu bitirebilir, sessiz SOS’u bitiremez', 'can end your SOS, but never a silent one'))}
      ${child ? line('gpsSlash', t('Konumunu onlara kapatırsan haber alır', 'are told when you switch off your location for them')) : ''}</div>
    <p class="body soft" style="padding:16px 20px 0">${child ? t('Yaptıkları her değişikliği sana söyleriz.', 'We tell you about every change they make.') : t('Her değişikliği sana söyleriz. İstediğin zaman kendin “yetişkin” olabilirsin.', 'We tell you about every change. You can make yourself an adult at any time.')}</p></div>
    <div class="foot">${k.button(t('Kabul et', 'Accept'))}${k.button(t('Katılmak istemiyorum', 'I don’t want to join'), { kind: 'quiet' })}</div>`, { light: true, time: '19:20' })}`;
};

const share = (k) => {
  const { t } = k;
  const row = (who, on = true) => k.row({ lead: k.avatar(who, { size: 44 }), title: k.name(who), sub: on ? t('Tam konum', 'Exact location') : t('Kapalı', 'Off'), trail: k.toggle(on) });
  return screen(k, `${back(k)}${head(t('Konumunu kim görsün?', 'Who may see your location?'), t('Paylaştığın kişiyi sen de görürsün.', 'You also see the people you share with.'))}
    <div style="padding-top:16px">${['ayse', 'mehmet', 'zeynep'].map((w) => row(w)).join(k.hair(76))}${k.hair(76)}${row('can', false)}</div>
    <div style="flex:1"></div><div class="foot">${k.button(t('3 kişiyle paylaş', 'Share with 3 people'))}</div>`, { time: '19:21' });
};

const MAIN = ['Fambrella, uygulama kapalıyken veya kullanılmıyorken de konum verilerini toplar. Bunu şu özellikler için yapar: canlı konum, varış ve ayrılış bildirimleri, yolculuk, güvenlik sayacı, SOS, kaza algılama ve konum geçmişi.',
  'Fambrella collects location data to enable live location, arrival and departure alerts, trips, the safety timer, SOS, crash detection and location history, even when the app is closed or not in use.'];
const disclosure = (k, step) => {
  const { t } = k;
  const line = (ask, answer) => `<p class="body soft"><span class="label" style="color:var(--ink)">${ask}</span> ${answer}</p>`;
  return screen(k, `<div class="scroll"><h1 class="title" style="padding:16px 20px 0;text-wrap:balance">${t('Konumun, uygulama kapalıyken de', 'Your location, even when the app is closed')}</h1>
    <p class="heading" style="padding:12px 20px 0;font-weight:500">${t(...MAIN)}</p>
    ${step === 1 ? `<div class="say" style="padding-top:20px">${line(t('Kim görür?', 'Who sees it?'), t('Yalnızca konumunu paylaştığın aile üyeleri. Her biri için tam, yaklaşık veya kapalı seçersin.', 'Only the family members you share with. For each of them you choose exact, approximate or off.'))}
      ${line(t('Acil durumda?', 'In an emergency?'), t('SOS sırasında tüm ailen yerini görür, acil durum kişilerine SMS ile gidebilir. Yolculukta seni takip edenler, güvenlik sayacın dolarsa haber verdiğimiz kişiler görür.', 'During an SOS your whole family sees where you are, and your emergency contacts may get it by text message. On a trip your followers see it, and when your safety timer runs out, the people we alert.'))}
      ${line(t('Ne kadar saklanır?', 'How long is it kept?'), t('Şifreli olarak sunucumuza gider ve 48 saat sonra silinir, Fambrella Plus ile 30 gün sonra. Satmayız, reklam için kullanmayız.', 'It travels encrypted to our server and is deleted after 48 hours, with Fambrella Plus after 30 days. We don’t sell it or use it for ads.'))}</div>
      <p class="caption soft" style="padding:16px 20px 0">${t('İstediğin zaman Koruma durumu sayfasından durdurabilirsin.', 'You can stop this at any time under Protection status.')}</p>`
    : `<p class="heading" style="padding:40px 20px 0;font-weight:500">${t('Son adım: Açılan sayfada <span class="lit-pill" style="padding:0 8px;margin:0 -2px">Her zaman izin ver</span> seçeneğini işaretle. Böylece telefon cebindeyken de çalışır.', 'One last step: on the next page choose <span class="lit-pill" style="padding:0 8px;margin:0 -2px">Allow all the time</span>, so it also works while the phone is in your pocket.')}</p>`}</div>
    <div class="answers-row">${k.button(t('Şimdi değil', 'Not now'), { kind: 'quiet' })}${k.button(step === 1 ? t('Devam et', 'Continue') : t('Ayarı aç', 'Open settings'))}</div>`, { time: '19:22' });
};

const permission = (k, picture, title, words, action, step) => screen(k, `${back(k, `<span class="caption soft num">${step}</span>`)}
    <div style="flex:1;display:grid;place-items:center">${k.picture(picture, 232)}</div>
    <h1 class="title" style="padding:0 20px;text-wrap:balance">${title}</h1><p class="body soft" style="padding:8px 20px 0">${words}</p>
    <div class="foot" style="padding-top:32px">${k.button(action)}${k.button(k.t('Şimdi değil', 'Not now'), { kind: 'quiet' })}</div>`, { time: '19:23' });

const protectedNow = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 392, faces: ['mehmet', 'ayse', 'zeynep'], size: 72 })}${screen(k, `<div style="flex:1"></div>
    <h1 class="display" style="padding:0 20px">${t('Şemsiyen açık', 'Your umbrella is open')}</h1><p class="body soft" style="padding:4px 20px 24px">${t('SOS, siren ve konum bu telefonda çalışıyor.', 'SOS, siren and location work on this phone.')}</p>
    ${k.row({ glyph: 'chatText', title: t('İnternetsiz SOS için SMS', 'Text messages for SOS without internet'), sub: t('İzin verilmedi', 'Not allowed yet'), trail: `<a class="btn outline dense" data-tap style="flex:none">${t('İzin ver', 'Allow')}</a>` })}
    <div class="foot" style="padding-top:20px">${k.button(t('Aileme git', 'Go to my family'))}</div>`, { light: true, time: '19:26' })}`;
};

export default {
  welcome: { looks: ['tr', 'dark', 'ar', 'big'], render: welcome },
  address: { render: (k) => address(k) },
  'address-again': { render: (k) => address(k, { again: true }) },
  code: { render: code },
  name: { looks: ['tr', 'dark'], render: nameIt },
  start: { render: start },
  invited: { looks: ['tr', 'big'], render: (k) => invited(k) },
  'invited-child': { render: (k) => invited(k, { child: true }) },
  share: { render: share },
  'location-1': { looks: ['tr', 'en', 'big'], render: (k) => disclosure(k, 1) },
  'location-2': { render: (k) => disclosure(k, 2) },
  'permission-notifications': { render: (k) => permission(k, 'permission-notification', k.t('Ailen sana ulaşabilsin', 'So that your family can reach you'), k.t('Bildirimler kapalıyken SOS, siren ve “Nasılsın?” bu telefona gelmez.', 'With notifications off, SOS, siren and “How are you?” cannot reach this phone.'), k.t('Bildirimlere izin ver', 'Allow notifications'), '2 / 4') },
  'permission-battery': { render: (k) => permission(k, 'permission-battery', k.t('Telefonun uyurken de açık kalsın', 'Open, even while your phone sleeps'), k.t('Pil tasarrufu Fambrella’yı kapatırsa siren çalmaz, konumun ailene gitmez.', 'If battery saving closes Fambrella, no siren rings and your family gets no location.'), k.t('Pil sınırını kaldır', 'Remove the battery limit'), '3 / 4') },
  protected: { render: protectedNow },
};
