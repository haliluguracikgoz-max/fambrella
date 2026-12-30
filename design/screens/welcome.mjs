// Slice f-family: the first minutes, from the first screen to home.
import { words } from '../lib/licence-words.mjs';
import { ALL } from '../lib/looks.mjs';
import { keyboard, umbrella } from '../lib/umbrella.mjs';

export const slice = 'family';
export const css = `
.foot { padding: 12px 20px 32px; display: flex; flex-direction: column; gap: 8px; }
.above-keys { padding: 12px 20px; }
.link { color: var(--rain); font-weight: 600; }
.codes { display: flex; gap: 8px; padding: 0 20px; direction: ltr; } .codes > :nth-child(3) { margin-right: 8px; }
.say { padding: 0 20px; display: flex; flex-direction: column; gap: 12px; }
`;

const back = (k, trail = '') => `<div class="bar" style="padding-inline-end:20px">${k.iconButton('arrowLeft')}<span style="flex:1"></span>${trail}</div>`;
const head = (title, sub = '') => `<header style="padding:4px 20px 0"><h1 class="title" style="text-wrap:balance">${title}</h1>${sub ? `<p class="body soft" style="margin-top:4px;text-wrap:balance">${sub}</p>` : ''}</header>`;
const screen = (k, inner, { time = '19:02', light = false } = {}) => `${k.statusbar(time, { light })}<div class="page" style="position:relative;z-index:6">${inner}</div>${k.gesture()}`;

// `out`: the session of this phone was closed from another device. Whoever starts here now may be somebody else, so it is this page and not the next one.
const welcome = (k, { out = false } = {}) => {
  const { t } = k, huge = k.scale > 1.6;
  const legal = `<p class="caption soft"${huge ? ' style="padding:16px 20px 24px"' : ''}>${t('Başlayarak <a class="link">Kullanım Koşulları</a>’nı kabul edersin. Verilerini nasıl koruduğumuzu <a class="link">Gizlilik Politikası</a> anlatır.', 'By starting you accept the <a class="link">Terms of Use</a>. The <a class="link">Privacy Policy</a> explains how we protect your data.', 'بالبدء أنت توافق على <a class="link">شروط الاستخدام</a>. وتشرح <a class="link">سياسة الخصوصية</a> كيف نحمي بياناتك.')}</p>`;
  const says = `<div style="padding:0 20px ${k.scale > 1.15 ? 12 : 20}px">${k.logo('wordmark', 88)}</div>${out ? `<h1 class="title" style="padding:0 20px;text-wrap:balance">${t('Bu telefondaki oturum başka bir cihazdan kapatıldı', 'This phone was signed out from another device')}</h1>`
    : `<h1 class="${huge ? 'title' : 'display'}" style="padding:0 20px">${t('Bütün aile tek şemsiyenin altında', 'The whole family under one umbrella', 'العائلة كلها تحت مظلّة واحدة')}</h1><p class="body soft" style="padding:8px 20px 0">${words(k.lang)('welcomeLine')}</p>`}`;
  return `${umbrella(k, { count: 3, lit: 2, edge: huge ? 132 : k.scale > 1.15 ? 256 : 392 })}${screen(k, `<div style="display:flex;padding:12px 20px 0"><a style="display:flex;align-items:center;gap:8px;min-height:48px;color:var(--on-canopy)" class="label" data-tap>${k.icon('globe', { size: 20 })}${t('Türkçe', 'English', 'العربية')}</a></div>
    ${huge ? `<div class="scroll" style="margin-top:56px">${says}${legal}</div><div class="foot">${k.button(t('Başla', 'Start', 'البدء'))}</div>`
    : `<div style="flex:1"></div>${says}<div class="foot" style="padding-top:28px;gap:12px">${k.button(t('Başla', 'Start', 'البدء'))}${legal}</div>`}`, { light: true })}`;
};

// `again`: the session ended by itself, the protection goes on.
const address = (k, state) => {
  const { t } = k;
  const sos = `<div class="bar" style="justify-content:flex-end;padding-inline-end:20px"><a class="label" data-tap style="width:48px;height:48px;border-radius:50%;display:grid;place-items:center;color:var(--sos-text);box-shadow:inset 0 0 0 1.5px var(--sos)">SOS</a></div>`;
  const words = {
    again: [t('Tekrar hoş geldin', 'Welcome back'), t('Sana 6 haneli bir kod göndeririz. Şifre yok.', 'We’ll send you a 6-digit code. There is no password.')],
  }[state] ?? [t('E-postan nedir?', 'What is your e-mail?'), t('Sana 6 haneli bir kod göndeririz. Şifre yok.', 'We’ll send you a 6-digit code. There is no password.')];
  return screen(k, `${state === 'again' ? sos : back(k)}
    ${head(...words)}
    <div style="padding:24px 20px 0"><div class="field focus"><span class="body grow">ayse@${state ? 'example' : 'exmaple'}.com<span class="caret"></span></span></div>
    ${state ? '' : `<p class="body" style="padding:8px 0 0;min-height:48px;display:flex;align-items:center" data-tap><span>${t('Bu muydu: <a class="link">ayse@example.com</a>', 'Did you mean <a class="link">ayse@example.com</a>?')}</span></p>`}</div>
    <div style="flex:1"></div><div class="above-keys">${k.button(t('Kod gönder', 'Send code'))}</div>${keyboard(k)}`);
};

const code = (k) => {
  const { t } = k;
  return screen(k, `${back(k)}${head(t('Kod e-postanda', 'The code is in your email'), `<span class="ltr">ayse@example.com</span> · <a class="link">${t('Değiştir', 'Change')}</a>`)}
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
    <div class="foot" style="padding-top:40px;gap:12px">${k.button(t('Aile kur', 'Set up a family'))}${k.button(t('Davetim var', 'I have an invitation'), { kind: 'outline' })}</div>`, { light: true })}`;
};

const join = (k) => {
  const { t } = k;
  return screen(k, `${back(k)}${head(t('Davet kodun ne?', 'What is your invite code?'), t('Davet mesajında altı karakter olarak yazar.', 'Six characters, written in the invitation.'))}
    <div class="codes" style="margin-top:28px">${['K', '7', null, '', '', ''].map((d) => `<span class="codebox title${d === null ? ' on' : ''}">${d ?? '<span class="caret" style="height:28px"></span>'}</span>`).join('')}</div>
    <p class="body soft" style="padding:20px 20px 0">${t('QR kodun varsa telefonunun kamerasıyla okut, davet kendiliğinden açılır.', 'If you have a QR code, point your phone’s camera at it and the invitation opens by itself.')}</p>
    <div style="flex:1"></div>${keyboard(k)}`);
};

// Whoever is too young learns it where the server would say so as well: below the field. Then the sentence of the server
// takes the place of the line, and the button leads on, because the same one again would only be refused again.
const fresh = (k, { refused = false } = {}) => {
  const { t } = k;
  const line = refused ? t('Aileyi yalnızca 18 yaşını doldurmuş biri kurabilir. Bir yetişkin kursun, sonra seni davet etsin.', 'Only someone aged 18 or over can start a family. Ask an adult to start it and invite you.') : t('18 yaşından küçüksen bir yetişkinden davet iste.', 'Under 18? Ask an adult to invite you.');
  return `${umbrella(k, { count: 3, lit: 1, edge: 220, lean: 0.3, faces: [{ who: 'ayse', place: true, bare: true }, 'ayse', { who: 'ayse', place: true, bare: true }], size: 72 })}${screen(k, `<div style="height:212px;position:relative;flex:none"><div style="position:absolute;top:4px;inset-inline-start:4px;color:var(--on-canopy)">${k.iconButton('arrowLeft')}</div></div>
    <h1 class="title" style="padding:0 20px">${t('Ailenizin adı ne olsun?', 'What do you call your family?')}</h1>
    <div style="padding:16px 20px 0"><div class="field focus"><span class="body grow">Bizimkiler<span class="caret"></span></span></div><p class="caption" style="padding-top:8px;color:var(${refused ? '--sos-text' : '--ink-soft'})">${line}</p></div>
    <div style="flex:1"></div><div class="above-keys">${k.button(refused ? t('Davetim var', 'I have an invitation') : t('Aileyi kur', 'Set up the family'))}</div>${keyboard(k)}`, { light: true })}`;
};

// Before joining the server tells the names of the inviter and of the family, the role and the name prepared for me, nothing else.
const invited = (k, { child = false } = {}) => {
  const { t } = k;
  const line = (glyph, words) => `<div style="display:flex;gap:16px">${k.icon(glyph)}<span class="body">${words}</span></div>`;
  return `${umbrella(k, { count: 3, lit: 1, edge: 196, lean: 0.3, faces: [null, 'ayse', { who: child ? 'can' : 'nermin', place: true }], size: 72 })}${screen(k, `<div class="scroll"><div style="height:188px"></div>
    ${head(t('Ayşe seni davet ediyor', 'Ayşe invites you'), t(`Bizimkiler ailesine, ${child ? '13–17 yaş' : 'aile büyüğü'} olarak`, `To the family Bizimkiler, ${child ? 'aged 13–17' : 'as an elder'}`))}
    <div class="say" style="padding-top:24px">${line('mapPin', `${t('Konumunu kimin göreceğini birazdan sen seçersin.', 'You choose in a moment who sees your location.')}${child ? t(' Yöneticilere kapatırsan haber alırlar.', ' The admins are told if you switch it off for them.') : ''}`)}
      ${line('batteryHigh', t('Aile pilini ve son bağlantını görür.', 'The family sees your battery and when you were last online.'))}
      ${line('slidersHorizontal', t('Yöneticiler güvenlik ayarlarını, yakınlarını ve telefon numaranı değiştirebilir.', 'Admins can change your safety settings, contacts and phone number.'))}
      ${line('siren', t('Yöneticiler SOS’unu bitirebilir, sessiz SOS’u bitiremez.', 'Admins can end your SOS, but never a silent one.'))}</div>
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
// Binding, word for word as in docs/PLAY.md 5.2 to 5.4.
const SMS = ['SOS veya kaza sırasında internet yoksa, birinin telefonu çalmıyorsa ya da kimse yanıt vermiyorsa Fambrella adını, saati ve yerini SMS ile acil durum kişilerine ve ailene gönderir. Başka hiçbir şey için SMS göndermez, mesajlarını okumaz. Operatörün ücret alabilir.',
  'If there is no internet during an SOS or a crash, somebody’s phone does not ring or nobody answers, Fambrella sends your name, the time and your location by text message to your emergency contacts and your family. It sends texts for nothing else and never reads your messages. Your carrier may charge for them.'];
const SOUND = ['SOS, siren ve yardım çağrıları, telefonun sessizde veya Rahatsız Etmeyin açıkken de tam sesle çalar. Ses ayarın hemen sonra eski haline döner. Senin telefonunda kimin siren çalabileceğini sen seçersin.',
  'SOS, sirens and calls for help ring at full volume, even when your phone is silent or on Do Not Disturb. Your volume goes back to what it was right after. You choose who may sound a siren on your phone.'];
const CONNECTED = ['SOS ve siren saniyeler içinde gelsin diye Fambrella sunucumuza bağlı kalır. Bunun için pil kısıtlaması olmadan çalışması gerekir. Bağlıyken bir bildirim görürsün. Koruma durumu sayfasından durdurabilirsin.',
  'Fambrella stays connected to our server, so that an SOS or a siren arrives within seconds. For that it has to run without battery restrictions. You see a notification while it is connected, and you can stop it under Protection status.'];

const disclosure = (k, step) => {
  const { t } = k;
  const line = (ask, answer) => `<p class="body soft"><span class="label" style="color:var(--ink)">${ask}</span> ${answer}</p>`;
  return screen(k, `<div class="scroll"><h1 class="title" style="padding:16px 20px 0;text-wrap:balance">${t('Konumun, uygulama kapalıyken de', 'Your location, even when the app is closed')}</h1>
    <p class="heading" style="padding:12px 20px 0;font-weight:500">${t(...MAIN)}</p>
    ${step === 1 ? `<div class="say" style="padding-top:20px">${line(t('Kim görür?', 'Who sees it?'), t('Yalnızca konumunu paylaştığın aile üyeleri. Her biri için tam, yaklaşık veya kapalı seçersin.', 'Only the family members you share with. For each of them you choose exact, approximate or off.'))}
      ${line(t('Acil durumda?', 'In an emergency?'), t('SOS sırasında tüm ailen yerini görür, sessiz SOS’ta yalnızca seçtiklerin; acil durum kişilerine SMS ile gidebilir. Yolculukta seçtiğin kişiler, güvenlik sayacın dolarsa haber verdiğimiz kişiler görür.', 'During an SOS your whole family sees where you are, during a silent SOS only the people you choose for it, and your emergency contacts may get it by text message. On a trip the people you choose see it, and when your safety timer runs out, the people we alert.'))}
      ${line(t('Ne kadar saklanır?', 'How long is it kept?'), t('Şifreli olarak sunucumuza gider ve 30 gün sonra silinir. Satmayız, reklam için kullanmayız.', 'It travels encrypted to our server and is deleted after 30 days. We don’t sell it or use it for ads.'))}</div>
      <p class="caption soft" style="padding:16px 20px 0">${t('İstediğin zaman Koruma durumu sayfasından durdurabilirsin.', 'You can stop this at any time under Protection status.')}</p>`
    : `<p class="heading" style="padding:40px 20px 0;font-weight:500">${t('Son adım: Açılan sayfada <span class="lit-pill" style="padding:0 8px;margin:0 -2px">Her zaman izin ver</span> seçeneğini işaretle. Böylece telefon cebindeyken de çalışır.', 'One last step: on the next page choose <span class="lit-pill" style="padding:0 8px;margin:0 -2px">Allow all the time</span>, so it also works while the phone is in your pocket.')}</p>`}</div>
    ${k.answers(t('Şimdi değil', 'Not now'), step === 1 ? t('Devam et', 'Continue') : t('Ayarı aç', 'Open settings'))}`, { time: '19:22' });
};

const permission = (k, picture, title, words, action, step = '') => screen(k, `${back(k, step ? `<span class="caption soft num">${step}</span>` : '')}
    <div class="gives-way">${k.picture(picture, 200)}</div>
    <h1 class="title" style="padding:0 20px;text-wrap:balance">${title}</h1><p class="body soft" style="padding:8px 20px 0">${words}</p>
    <div class="foot" style="padding-top:24px">${k.button(action)}${k.button(k.t('Şimdi değil', 'Not now'), { kind: 'quiet' })}</div>`, { time: '19:23' });

const sound = (k) => {
  const { t } = k;
  return screen(k, `${back(k, '<span class="caption soft num">3 / 3</span>')}${head(t('Sessizdeyken de duyulsun', 'Heard even when silent'))}
    <p class="body soft" style="padding:8px 20px 20px">${t(...SOUND)}</p>
    ${k.choice(t('Ailedeki herkes', 'Everyone in the family'), { on: true })}${k.choice(t('Yalnızca yakınlarım', 'Only my close contacts'))}${k.choice(t('Hiç kimse', 'Nobody'), { sub: t('Siren çalmaz, SOS yine çalar', 'No sirens, but an SOS still rings') })}
    <div style="flex:1"></div><div class="foot">${k.button(t('Tam sese izin ver', 'Allow full volume'))}${k.button(t('Şimdi değil', 'Not now'), { kind: 'quiet' })}</div>`, { time: '19:24' });
};

const protectedNow = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 392, faces: ['mehmet', 'ayse', 'zeynep'], size: 72 })}${screen(k, `<div style="flex:1"></div>
    <h1 class="display" style="padding:0 20px">${t('Şemsiyen açık', 'Your umbrella is open')}</h1><p class="body soft" style="padding:4px 20px 24px">${t('SOS, siren ve konum bu telefonda çalışıyor.', 'SOS, siren and location work on this phone.')}</p>
    ${k.row({ glyph: 'chatText', title: t('İnternetsiz SOS için SMS', 'Text messages for SOS without internet'), sub: t('İzin verilmedi', 'Not allowed yet'), trail: `<a class="btn outline dense" data-tap style="flex:none">${t('İzin ver', 'Allow')}</a>` })}
    <div class="foot" style="padding-top:20px">${k.button(t('Aileme git', 'Go to my family'))}</div>`, { light: true, time: '19:26' })}`;
};

// The founder, with one invitation on its way. The places beside me are those of home a second later, and the line claims nobody who is not there.
const protectedAlone = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 392, faces: [{ who: 'mehmet', place: true, kept: true }, 'ayse', { who: '', place: true }], size: 72 })}${screen(k, `<div style="flex:1"></div>
    <h1 class="display" style="padding:0 20px">${t('Şemsiyen açık', 'Your umbrella is open')}</h1><p class="body soft" style="padding:4px 20px 0">${t('Aileden biri katılınca SOS’un ona ulaşır.', 'As soon as somebody joins, your SOS reaches them.')}</p>
    <p class="caption soft" style="padding:20px 20px 0">${t('Ücretsiz, son gün 5 Ocak. Kart gerekmez.', 'Free until 5 January. No card needed.')}</p>
    <div class="foot" style="padding-top:20px">${k.button(t('Aileme git', 'Go to my family'))}</div>`, { light: true, time: '19:26' })}`;
};

// The page with the code is often still open when the other phone reads it: the new face takes the ring next to me.
const joined = (k) => {
  const { t } = k;
  return `${umbrella(k, { count: 3, lit: 1, edge: 392, faces: ['mehmet', 'selin', 'zeynep'], size: 72 })}${screen(k, `<div style="flex:1"></div>
    <h1 class="display" style="padding:0 20px;text-wrap:balance">${t('Selin aileye katıldı', 'Selin joined the family')}</h1><p class="body soft" style="padding:4px 20px 24px">${t('Artık 7 kişisiniz.', 'You are 7 now.')}</p>
    <div class="foot" style="padding-top:20px">${k.button(t('Devam et', 'Continue'))}</div>`, { light: true, time: '14:05' })}`;
};

export default {
  welcome: { looks: ['tr', 'dark', 'ar', 'big'], render: (k) => welcome(k) },
  'signed-out': { render: (k) => welcome(k, { out: true }) },
  address: { render: (k) => address(k) },
  'address-again': { render: (k) => address(k, 'again') },
  code: { render: code },
  name: { looks: ['tr', 'dark'], render: nameIt },
  start: { render: start },
  join: { render: join },
  new: { looks: ['tr', 'dark', 'big'], render: (k) => fresh(k) },
  'new-refused': { render: (k) => fresh(k, { refused: true }) },
  invited: { looks: ['tr', 'big'], render: (k) => invited(k) },
  'invited-child': { render: (k) => invited(k, { child: true }) },
  share: { render: share },
  'location-1': { looks: ['tr', 'en', 'big'], render: (k) => disclosure(k, 1) },
  'location-2': { render: (k) => disclosure(k, 2) },
  'permission-notifications': { render: (k) => permission(k, 'permission-notification', k.t('Ailen sana ulaşabilsin', 'So that your family can reach you'), k.t('Bildirimler kapalıyken SOS, siren ve “Nasılsın?” bu telefona gelmez.', 'With notifications off, SOS, siren and “How are you?” cannot reach this phone.'), k.t('Bildirimlere izin ver', 'Allow notifications'), '1 / 3') },
  'permission-battery': { looks: ['tr', 'en'], render: (k) => permission(k, 'permission-battery', k.t('Telefonu kullanmazken de çalışsın', 'Works even while you’re not using your phone'), k.t(...CONNECTED), k.t('Pil kısıtlamasını kaldır', 'Remove battery restrictions'), '2 / 3') },
  'permission-sound': { looks: ['tr', 'en', 'dark'], render: sound },
  'permission-sms': { render: (k) => permission(k, 'no-signal', k.t('İnternet yoksa SMS gitsin', 'A text message without internet'), k.t(...SMS), k.t('SMS’e izin ver', 'Allow text messages')) },
  'invite-joined': { looks: ['tr', 'dark'], render: joined },
  protected: { render: protectedNow },
  'protected-alone': { looks: ['tr', 'dark'], render: protectedAlone },
};
