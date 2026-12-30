// Slice f-family, the pages behind Ayarlar: my own page, my data, about, help, and the two sheets.
import { css as familyCss, settings } from './family.mjs';

export const slice = 'family';
export const css = `${familyCss}
.change { position: absolute; inset-inline-end: -4px; bottom: -2px; width: 24px; height: 24px; border-radius: 50%; background: var(--card); color: var(--ink); display: grid; place-items: center; box-shadow: 0 0 0 1px var(--line); }
.pencil { display: inline-block; vertical-align: -2px; margin-inline-start: 8px; color: var(--ink-soft); }
.mark60 { width: 60px; height: 60px; border-radius: 50%; background: var(--canopy); color: var(--sun); display: grid; place-items: center; flex: none; }
`;

const gap = '<div class="gap"></div>';
const rows = (k, list) => list.filter(Boolean).join(k.hair(60));

/** My own page: what my family sees of me, and the way out of this phone. */
const me = (k) => {
  const { t } = k;
  return k.page({
    title: `${k.name('ayse')}<span class="pencil">${k.icon('pencilSimple', { size: 20 })}</span>`, sub: '<span class="ltr">ayse@example.com</span>',
    end: `<span data-tap style="position:relative">${k.avatar('ayse', { size: 60 })}<span class="change">${k.icon('camera', { size: 14 })}</span></span>`,
    body: `${k.row({ glyph: 'phone', title: '<span class="ltr num">+90 555 000 00 01</span>', sub: t('Ailen seni buradan arar', 'Your family calls you here') })}${gap}
      ${k.row({ glyph: 'signOut', title: t('Bu telefondan çıkış yap', 'Sign out on this phone') })}`,
  });
};

/** What I agreed to, what I can take with me, and the end. */
const mine = (k, { health = true } = {}) => {
  const { t } = k;
  const r = (glyph, title, sub) => k.row({ glyph, title, sub });
  return k.page({
    title: t('Verilerin senin', 'Your data is yours'), sub: t('Satmayız, reklam için kullanmayız.', 'We don’t sell it or use it for ads.'),
    body: `${rows(k, [
      r('lock', t('Gizlilik Politikası', 'Privacy Policy')),
      r('fileText', t('Kullanım Koşulları', 'Terms of Use'), t('30 Aralık 2026’da kabul ettin', 'Accepted on December 30, 2026')),
      health && r('heartbeat', t('Sağlık bilgilerin', 'Your health data'), t('30 Aralık 2026’da izin verdin', 'Allowed on December 30, 2026')),
    ])}${gap}${rows(k, [
      r('downloadSimple', t('Verilerimi indir', 'Download my data'), t('Hepsi tek dosyada', 'Everything in one file')),
      r('trash', t('Hesabımı sil', 'Delete my account')),
    ])}`,
  });
};

const about = (k) => {
  const { t } = k;
  return k.page({
    title: 'Fambrella', sub: t('Sürüm 1.0.0', 'Version 1.0.0'), end: `<span class="mark60">${k.icon('umbrella', { fill: true, size: 32 })}</span>`,
    body: rows(k, [
      k.row({ glyph: 'mapTrifold', title: t('Harita verisi', 'Map data'), sub: t('© OpenStreetMap katkıda bulunanları', '© OpenStreetMap contributors') }),
      k.row({ glyph: 'code', title: t('Açık kaynak lisansları', 'Open source licences') }),
    ]),
  });
};

const help = (k) => {
  const { t } = k;
  return k.page({
    title: t('Nasıl yardımcı olalım?', 'How can we help?'),
    body: `${rows(k, [
      k.row({ glyph: 'bookOpen', title: t('Sık sorulan sorular', 'Common questions') }),
      k.row({ glyph: 'envelopeSimple', title: t('Bize yaz', 'Write to us'), sub: '<span class="ltr">support@fambrella.online</span>' }),
    ])}<p class="caption soft" style="padding:20px 20px 0">${t('Acil bir durumda bize yazma, 112 numarasını ara.', 'In an emergency call 112, don’t write to us.')}</p>`,
  });
};

/** Two sheets with one answer each. The answer applies at once and closes them. */
const language = (k) => k.over(settings(k), {
  title: k.t('Dil', 'Language', 'اللغة'),
  body: `<div style="padding-top:12px">${['Türkçe', 'English', 'Deutsch', '<span lang="ar">العربية</span>'].map((w, i) => k.choice(w, { on: i === { tr: 0, en: 1, de: 2, ar: 3 }[k.lang] })).join('')}</div>`,
});
const appearance = (k) => k.over(settings(k), {
  title: k.t('Görünüm', 'Appearance', 'المظهر'),
  body: `<div style="padding-top:12px">${[k.t('Telefonla aynı', 'Same as the phone', 'مثل الهاتف'), k.t('Açık', 'Light', 'فاتح'), k.t('Koyu', 'Dark', 'داكن')].map((w, i) => k.choice(w, { on: i === 0 })).join('')}</div>`,
});

export default {
  me: { looks: ['tr', 'dark', 'big'], render: me },
  privacy: { looks: ['tr', 'dark', 'big'], render: (k) => mine(k) },
  about: { looks: ['tr', 'dark'], render: about },
  help: { looks: ['tr', 'big'], render: help },
  language: { looks: ['tr', 'dark'], render: language },
  appearance: { looks: ['tr'], render: appearance },
};
