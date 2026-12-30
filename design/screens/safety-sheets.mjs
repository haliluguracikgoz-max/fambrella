// Slice f-safety: what lies behind the rows. How long, until when, after a crash, who may sound a siren, the last days, and somebody else's phone.
import safety, { css as safetyCss } from './safety-more.mjs';

export const slice = 'safety';
export const css = `${safetyCss}
.span { display: flex; align-items: center; gap: 8px; padding: 0 20px; }
.span > .grow { flex: 1; min-width: 0; }
`;

const page = (name) => (k) => safety[name].render(k);

/** Behind "Gündüz 4 saat hareketsiz kalırsa". The title is the question, the segments are the answer. */
const inactivity = (k) => {
  const { t } = k;
  return k.over(page('person')(k), {
    title: t('Kaç saat hareketsiz kalırsa soralım?', 'After how many hours without movement should we ask?'),
    body: `<div style="padding:20px 20px 12px">${k.segments([2, 3, 4, 6, 8], 2)}</div>
      <div class="span"><span class="body grow">${t('Her gün', 'Every day')}</span>${k.chip('09:00')}<span class="body soft">–</span>${k.chip('22:00')}</div>
      <p class="caption soft" style="padding:12px 20px 0">${t('İlk soru en erken 13:00 gibi gelir', 'The first question comes at about 13:00 at the earliest')}</p>
      <p class="caption soft" style="padding:8px 20px 0">${t('Telefonunun kilidini açması ya da onunla yürümesi yeter. Başkası kullanırsa anlayamayız.', 'Unlocking their phone or walking with it is enough. We can’t tell if someone else does it.')}</p>`,
    actions: `${k.button(t('Kaydet', 'Save'))}${k.button(t('Bir süre kapat', 'Switch off for a while'), { kind: 'quiet', style: 'margin-bottom:-12px' })}`,
  });
};

/** One tap further. What it means stands above the button, not in small print somewhere else. */
const off = (k) => {
  const { t } = k;
  return k.over(page('person')(k), {
    title: t('Ne zamana kadar kapalı kalsın?', 'Off until when?'),
    body: `<div style="padding-top:12px">${k.choice(t('1 gün', '1 day'), { sub: t('Yarın yeniden başlar', 'Starts again tomorrow') })}${k.choice(t('1 hafta', '1 week'), { on: true, sub: t('6 Ocak Çarşamba yeniden başlar', 'Starts again on Wednesday, January 6') })}${k.choice(t('Ben açana kadar', 'Until I switch it on'), { sub: t('Kendiliğinden başlamaz', 'Does not start by itself') })}</div>
      <p class="caption soft" style="padding:12px 20px 0">${t('O zamana kadar hareketsiz kalırsa kimse öğrenmez', 'Until then, nobody finds out if Kemal stops moving')}</p>`,
    actions: k.button(t('1 hafta kapat', 'Off for 1 week')),
  });
};

const crash = (k) => {
  const { t } = k;
  return k.over(page('mine')(k), {
    title: t('Kaza yaparsan', 'If you have a crash'), sub: t('Her kazayı fark edemez, yanılabilir de.', 'It can miss a crash and can be wrong.'),
    body: `<div style="padding-top:12px">${k.row({ title: t('Telefonun sorsun', 'Your phone asks'), sub: t('30 saniye yanıt vermezsen SOS başlar', 'Without an answer for 30 seconds, an SOS starts'), trail: k.toggle(true) })}</div>
      <div style="padding-top:16px">${k.choice(t('Yalnızca sert çarpmada', 'Only after a hard impact'))}${k.choice(t('Orta çarpmada da', 'Also after a medium impact'), { on: true })}${k.choice(t('Hafif çarpmada da', 'Also after a light impact'), { sub: t('Boş yere sorduğu olur', 'It will sometimes ask when nothing has happened') })}</div>
      <p class="caption soft" style="padding:12px 20px 0">${t('Yalnızca araç giderken açıktır', 'On only while driving')}</p>`,
    actions: k.button(t('Dene', 'Try it'), { kind: 'outline' }),
  });
};

const siren = (k) => {
  const { t } = k;
  return k.over(page('mine')(k), {
    title: t('Telefonunda kim siren çalabilsin?', 'Who may sound a siren on your phone?'),
    body: `<div style="padding-top:12px">${k.choice(t('Ailedeki herkes', 'Everybody in the family'), { on: true })}${k.choice(t('Yakınların', 'Your close contacts'), { sub: t('Mehmet ve Nermin', 'Mehmet and Nermin') })}${k.choice(t('Hiç kimse', 'Nobody'), { sub: t('Ailenden gelen SOS yine çalar', 'An SOS from your family still rings') })}</div>`,
    actions: k.button(t('Sireni dene', 'Try the siren'), { kind: 'outline' }),
  });
};

/** Behind "Şu an ailene bağlı". Words, not a chart: most days have nothing to say. */
const days = (k) => {
  const { t } = k;
  const day = (when, words, warns) => `<div class="fine" style="min-height:44px;padding-block:6px"><span class="fits"><span class="body" style="color:var(--ink)">${when}</span><span class="body num"${warns ? ' style="color:var(--warn)"' : ''}>${words}</span></span></div>`;
  const well = t('Hep bağlı', 'Always connected');
  return k.over(page('protection')(k), {
    title: t('Son 7 günde 4 kez koptu', 'Dropped 4 times in 7 days'), sub: t('En uzun 25 dakika', '25 minutes at the longest'),
    body: `<div style="padding-top:16px">${[
      day(t('Bugün', 'Today'), well), day(t('Dün', 'Yesterday'), t('3 kez, 25 dakika', '3 times, 25 minutes'), true), day(t('Pazartesi', 'Monday'), well), day(t('Pazar', 'Sunday'), t('1 kez, 4 dakika', 'Once, 4 minutes')),
      day(t('Cumartesi', 'Saturday'), well), day(t('Cuma', 'Friday'), well), day(t('Perşembe', 'Thursday'), well),
    ].join('')}</div>`,
  });
};

/** What Ayşe sees of Kemal's phone. She cannot fix it from here, she can only call. */
const theirs = (k) => {
  const { t } = k;
  const line = (glyph, words, sub, warns) => `<div class="${warns ? 'wrong now' : 'fine'}">${k.icon(glyph, { size: warns ? 24 : 20 })}<span class="${warns ? 'texts' : 'grow'}"><span class="${warns ? 'heading' : 'body'}">${words}</span>${sub ? `<span class="body soft num">${sub}</span>` : ''}</span></div>`;
  return k.page({
    title: t('Kemal: 1 ayar eksik', 'Kemal: 1 setting missing'), sub: t('Böyle kalırsa ona her zaman ulaşamazsınız', 'Until then, you cannot always reach him'), end: k.avatar('kemal', { size: 60 }),
    body: `${line('warningCircle', t('Bağlantı sık sık kopuyor', 'The connection keeps dropping'), t('Pil kısıtlaması yüzünden, dün 3 kez', 'Because of battery restrictions, 3 times yesterday'), true)}
      <div style="padding-top:24px">${line('check', t('Şu an bağlı', 'Connected now'))}${line('check', t('Diğer 7 ayar tamam', 'The other 7 are fine'))}</div>
      <p class="caption soft" style="padding:20px 20px 0">${t('Bunu yalnızca kendi telefonunda düzeltebilir: Menü, Koruma durumu', 'It can only be fixed on the phone itself: Menu, Protection status')}</p>`,
    bottom: k.button(t('Ara', 'Call'), { glyph: 'phone' }),
  });
};

export default {
  inactivity: { looks: ['tr', 'dark', 'big'], render: inactivity },
  'inactivity-off': { looks: ['tr', 'big'], render: off },
  crash: { looks: ['tr', 'dark', 'big'], render: crash },
  'siren-who': { looks: ['tr', 'big'], render: siren },
  days: { looks: ['tr', 'dark', 'big'], render: days },
  'protection-person': { looks: ['tr', 'big'], render: theirs },
};
