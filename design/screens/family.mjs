// Slice f-family after the first minutes: the menu, the people, inviting, a person's page, settings, devices, plan.
import { qr } from '../lib/qr.mjs';
import { css as firstCss } from './welcome.mjs';

export const slice = 'family';
export const css = `${firstCss}
.gap { height: 24px; }
.ring44 { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; flex: none; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink-soft) 50%, transparent); }
.ring44.lit { background: var(--sun); color: var(--on-sun); box-shadow: none; }
.qrcard { width: 216px; height: 216px; margin: 0 auto; border-radius: 28px; background: #fff; display: grid; place-items: center; box-shadow: 0 6px 24px var(--shadow); }
.spelled { font-weight: 600; font-size: calc(34px*var(--s)); line-height: 40px; letter-spacing: 4px; text-align: center; direction: ltr; font-variant-numeric: tabular-nums; }
.price { font-weight: 600; font-size: calc(15px*var(--s)); }
`;

const gap = '<div class="gap"></div>';
const rows = (k, list, from = 60) => list.filter(Boolean).join(k.hair(from));

const menu = (k, { health = true } = {}) => {
  const { t } = k;
  const row = (glyph, title, value, warn) => k.row({ glyph, title, value: value && warn ? `<span style="color:var(--warn)">${value}</span>` : value });
  return `${k.statusbar('14:05')}<div class="page"><div class="scroll">
    <a data-tap style="display:flex;align-items:center;gap:12px;padding:20px 20px 20px"><span style="flex:1;min-width:0"><h1 class="title">Bizimkiler</h1><span class="body soft">${t(`${k.many ? 12 : 6} kişi`, '6 people')}</span></span>${k.stack(['mehmet', 'zeynep', 'can', 'nermin', 'kemal'], { size: 36 })}</a>
    ${rows(k, [row('mapPin', t('Konum paylaşımı', 'Location sharing'), t(`Seni ${k.many ? 10 : 4} kişi görüyor`, '4 people see you')), row('houseLine', t('Yerler', 'Places')), row('calendarBlank', t('Takvim', 'Calendar')), row('listChecks', t('Listeler', 'Lists')), row('clockCounterClockwise', t('Akış', 'Activity'))])}${gap}
    ${rows(k, [row('shieldCheck', t('Koruma durumu', 'Protection status'), t('2 ayar eksik', '2 settings missing'), true), row('lifebuoy', t('Güvenlik', 'Safety')), health && row('pill', t('İlaçlar', 'Medicines')), health && row('identificationCard', t('Sağlık kartı', 'Health card'))])}${gap}
    ${rows(k, [row('gearSix', t('Ayarlar', 'Settings')), row('sparkle', 'Fambrella Plus'), row('question', t('Yardım', 'Help'))])}
  </div>${k.tabs('menu')}</div>${k.gesture()}`;
};

const people = (k) => {
  const { t } = k;
  const one = (who, sub, trail = '') => k.row({ lead: k.avatar(who, { size: 44 }), title: k.name(who), sub, trail });
  return k.page({
    title: 'Bizimkiler', sub: t('6 kişi, 1 davet bekliyor', '6 people, 1 invitation waiting'), actions: k.iconButton('dotsThree'),
    body: rows(k, [
      one('ayse', t('Sen, aile kurucusu', 'You, owner of the family')), one('mehmet', t('Yönetici', 'Admin')), one('zeynep', t('13–17 yaş', 'Aged 13–17')), one('can', t('13–17 yaş', 'Aged 13–17')),
      one('nermin', t('Aile büyüğü', 'Elder')), one('kemal', t('Aile büyüğü', 'Elder')),
      k.row({ lead: `<span class="ring44 heading soft">S</span>`, title: 'Selin', sub: t('Davet 31 saat daha geçerli', 'Invitation valid for 31 more hours') }),
    ], 76),
    bottom: k.button(t('Birini davet et', 'Invite somebody')),
  });
};

const who = (k, { minor = false } = {}) => {
  const { t } = k;
  return k.page({
    title: t('Kimi çağırıyorsun?', 'Who are you inviting?'),
    body: `<div style="padding:0 20px 16px"><div class="field"><span class="body grow">${minor ? 'Deniz' : 'Selin'}</span></div></div>
      ${k.choice(t('Yetişkin', 'Adult'), { on: !minor, sub: t('Kendi ayarlarına kendisi karar verir', 'Decides about everything of their own') })}
      ${k.choice(t('Aile büyüğü', 'Elder'), { sub: t('Güvenlik ayarlarında yöneticiler yardım eder', 'Admins help with the safety settings') })}
      ${k.choice(t('13–17 yaş', 'Aged 13–17'), { on: minor, sub: t('Güvenlik ayarlarını yöneticilerle birlikte yapar', 'Sets the safety settings together with the admins') })}
      ${k.choice(t('Bakıcı', 'Caregiver'), { sub: t('İlaçlara bakar, konumlar kapalı başlar', 'Looks after medicines, locations start switched off') })}`,
    bottom: (minor ? `<div data-tap style="display:flex;align-items:center;gap:16px;min-height:56px;padding-bottom:12px"><span class="body" style="flex:1">${t('Annesi, babası veya vasisiyim.', 'I am the parent or guardian.')}</span>${k.check(false)}</div>` : '') + k.button(t('Daveti hazırla', 'Prepare the invitation'), { kind: minor ? 'off' : '' }),
  });
};

const invite = (k) => {
  const { t } = k;
  return k.page({
    title: t('Selin için yer hazır', 'A place is ready for Selin'), sub: t('Davet 48 saat geçerli, bir kez kullanılır.', 'Valid for 48 hours, works once.'), actions: k.iconButton('dotsThree'),
    body: `<div style="padding-top:36px"><div class="qrcard">${qr('https://www.fambrella.online/i/K7M4XP', 174)}</div></div>
      <p class="spelled" style="padding-top:32px">K7M 4XP</p>`,
    bottom: k.button(t('Daveti gönder', 'Send the invitation'), { glyph: 'shareNetwork' }),
  });
};

const person = (k) => {
  const { t } = k;
  const r = (glyph, title, value, faces) => k.row({ glyph, title, value, faces });
  return k.page({
    title: k.name('nermin'), sub: t('Aile büyüğü · Büyükanne', 'Elder · Grandma', 'من كبار العائلة · الجدّة'), end: `<span data-tap>${k.avatar('nermin', { size: 60 })}</span>`, actions: k.iconButton('dotsThree'),
    body: `${rows(k, [r('phone', '<span class="ltr num">+90 555 000 00 05</span>'), r('usersThree', t('Yakınları', 'Close contacts', 'الأشخاص المقرّبون'), '', k.stack(['ayse', 'mehmet'], { size: 32 })), r('addressBook', t('Acil durum kişileri', 'Emergency contacts', 'جهات اتصال الطوارئ'), '2')])}${gap}
      ${rows(k, [r('shieldCheck', t('Koruma durumu', 'Protection status', 'حالة الحماية'), t('Tamam', 'All set', 'كل شيء جاهز')), r('lifebuoy', t('Güvenlik', 'Safety', 'السلامة')), r('pill', t('İlaçlar', 'Medicines', 'الأدوية')), r('identificationCard', t('Sağlık kartı', 'Health card', 'البطاقة الصحية'))])}${gap}
      ${k.row({ glyph: 'squaresFour', title: t('Büyük butonlu mod', 'Big-button mode', 'وضع الأزرار الكبيرة'), sub: t('Uygulama birkaç büyük butona iner', 'The app becomes a few large buttons', 'يصبح التطبيق بضعة أزرار كبيرة'), trail: k.toggle(true) })}
      <p class="caption soft" style="padding:20px 20px 0">${t('Değiştirdiklerini Nermin de öğrenir', 'Nermin is told what you change', 'نرمين على علم بكل تغيير تجريه')}</p>`,
  });
};

export const settings = (k) => {
  const { t } = k;
  const r = (glyph, title, value) => k.row({ glyph, title, value });
  return k.page({
    title: t('Ayarlar', 'Settings', 'الإعدادات'),
    body: `${k.row({ lead: k.avatar('ayse', { size: 44 }), title: k.name('ayse'), sub: '<span class="ltr">ayse@example.com</span>' })}${gap}
      ${rows(k, [r('bell', t('Bildirimler', 'Notifications', 'الإشعارات')), r('globe', t('Dil', 'Language', 'اللغة'), t('Türkçe', 'English', 'العربية')), r('moon', t('Görünüm', 'Appearance', 'المظهر'), t('Telefonla aynı', 'Same as the phone', 'مثل الهاتف')), r('deviceMobile', t('Cihazlar', 'Devices', 'الأجهزة'), '2')])}${gap}
      ${rows(k, [r('lock', t('Gizlilik ve verilerim', 'Privacy and my data', 'الخصوصية وبياناتي')), r('info', t('Hakkında', 'About', 'حول التطبيق'), '1.0.0')])}`,
  });
};

const devices = (k) => {
  const { t } = k;
  return k.page({
    title: t('Oturumun 2 cihazda açık', 'Signed in on 2 devices'),
    body: `<div style="display:flex;gap:12px;padding:8px 20px 20px"><span class="ring44 lit">${k.icon('deviceMobile')}</span><span style="flex:1;min-width:0"><p class="heading">${t('Yeni giriş: Pixel 9', 'New sign-in: Pixel 9')}</p><p class="body soft num">${t('14:02, ana cihazın oldu', '14:02, now your main device')}</p>
        <span style="display:flex;gap:8px;margin-top:8px">${k.button(t('Çıkış yaptır', 'Sign it out'), { dense: true })}${k.button(t('Bendim', 'It was me'), { kind: 'outline', dense: true })}</span></span></div>
      ${k.hair(76)}
      ${k.row({ lead: `<span class="ring44">${k.icon('deviceMobile')}</span>`, title: 'Galaxy S24', sub: t('Bu telefon', 'This phone') })}
      <p class="caption soft" style="padding:20px 20px 0">${t('Konum ve pil ana cihazdan gelir.<br>Alarmlar hepsinde çalar.', 'Location and battery come from the main device.<br>Alerts ring on all of them.')}</p>`,
  });
};

const notifications = (k, { health = true } = {}) => {
  const { t } = k;
  const r = (title, on = true, sub) => k.row({ title, sub, trail: k.toggle(on) });
  return k.page({
    title: t('Neyi duymak istersin?', 'What do you want to hear about?'), sub: t('SOS, siren, “Nasılsın?”, sayaç ve yeni girişler her zaman gelir.', 'SOS, sirens, “How are you?”, timers and new sign-ins always come.'),
    body: rows(k, [r(t('Varış, ayrılış, yolculuk', 'Arrivals, departures, trips')), r(t('Pil ve bağlantı', 'Battery and connection')), r(t('Mesajlar', 'Messages')), health && r(t('İlaçlar', 'Medicines')), r(t('Takvim', 'Calendar')), r(t('Listeler', 'Lists'), false), health && r(t('Ruh hali', 'Mood')), r(t('Aileden haberler', 'Family news'), true, t('Katılan, ayrılan, “İyiyim” diyen', 'Joining, leaving, “I’m OK”'))], 20),
  });
};

const plan = (k) => {
  const { t } = k;
  const offer = (title, price, on, sub) => `<div class="choice" data-tap><span class="radio${on ? ' on' : ''}"></span><span class="texts"><span class="body">${title}</span>${sub ? `<span class="caption soft num">${sub}</span>` : ''}</span><span class="price num">${price}</span></div>`;
  return `${k.statusbar('14:05')}<div class="page"><div class="bar" style="justify-content:flex-end">${k.iconButton('x')}</div>
    <div style="flex:1;min-height:0;display:grid;place-items:center">${k.picture('history', 184)}</div>
    <h1 class="title" style="padding:0 20px">${t('Bir ay geriye bak', 'Look back a whole month')}</h1>
    <p class="body soft" style="padding:4px 20px 16px">${t('Bugün ve dün ücretsiz. Fambrella Plus ile bütün aile son 30 günü görür.', 'Today and yesterday are free. With Fambrella Plus the whole family sees the last 30 days.')}</p>
    ${offer(t('Yıllık', 'Yearly'), t('₺399,99', '₺399.99'), true, t('Ayda ₺33,33', '₺33.33 a month'))}${offer(t('Aylık', 'Monthly'), t('₺49,99', '₺49.99'))}
    <div class="foot" style="padding-top:12px;gap:12px">${k.button(t('Plus’a geç', 'Get Plus'))}<p class="caption soft center">${t('Google Play’de kendiliğinden yenilenir, orada iptal edilir. SOS, siren, konum ve “Nasılsın?” hep ücretsizdir.', 'Renews by itself on Google Play, where you can cancel. SOS, sirens, location and “How are you?” are always free.')}</p></div></div>${k.gesture()}`;
};

/** Before the founder can go, or from the dots on the page of people. */
const handover = (k) => {
  const { t } = k;
  const one = (who, sub, on) => k.row({ lead: k.avatar(who, { size: 44 }), title: k.name(who), sub, trail: `<span class="radio${on ? ' on' : ''}"></span>` });
  return k.page({
    title: t('Bizimkiler kime kalsın?', 'Who shall take over Bizimkiler?'), sub: t('Ailenin kurucusu sensin. Hesabını silmeden önce birine devret.', 'You founded the family. Hand it over before you delete your account.'),
    body: rows(k, [one('mehmet', t('Yönetici', 'Admin'), true), one('nermin', t('Aile büyüğü', 'Elder')), one('kemal', t('Aile büyüğü', 'Elder'))], 76),
    bottom: `${k.button(t('Mehmet’e devret', 'Hand over to Mehmet'))}${k.button(t('Aileyi de sil', 'Delete the family too'), { kind: 'destructive', style: 'margin-top:4px;margin-bottom:-12px' })}`,
  });
};

const remove = (k) => {
  const { t } = k;
  return k.page({
    title: t('Hesabın silinsin mi?', 'Delete your account?'), sub: t('Hemen ve geri dönüşü olmadan.', 'At once, and for good.'),
    body: `<div style="padding-top:8px">${k.points([['mapPin', t('Konumların ve geçmişin silinir', 'Your locations and history go')], ['chatCircle', t('Mesajların herkesten silinir', 'Your messages go, for everybody')], ['pill', t('İlaçların ve sağlık kartın silinir', 'Your medicines and health card go')], ['umbrella', t('Ailen SOS’unu artık alamaz', 'Your family no longer gets your SOS')]])}</div>
      <p class="body soft" style="padding:16px 20px 0">${t('Eklediğin yerler ve listeler adın olmadan kalır.', 'Places and lists you added stay, without your name.')}</p>
      <p class="body" style="padding:32px 20px 8px">${t('Emin olmak için SİL yaz', 'Type DELETE to be sure')}</p><div style="padding:0 20px"><div class="field focus"><span class="body grow"><span class="caret"></span></span></div></div>`,
    bottom: k.button(t('Hesabımı sil', 'Delete my account'), { kind: 'off' }),
  });
};

export default {
  menu: { looks: ['tr', 'dark', 'big'], render: (k) => menu(k) },
  'menu-without-health': { render: (k) => menu(k, { health: false }) },
  people: { render: people },
  'invite-who': { render: (k) => who(k) },
  'invite-who-minor': { render: (k) => who(k, { minor: true }) },
  invite: { looks: ['tr', 'dark'], render: invite },
  person: { render: person },
  settings: { render: settings },
  devices: { render: devices },
  notifications: { render: (k) => notifications(k) },
  plan: { render: plan },
  handover: { render: handover },
  delete: { render: remove },
};
