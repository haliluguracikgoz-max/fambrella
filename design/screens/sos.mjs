// Slice f-sos: SOS, siren, crash.
import { ALL } from '../lib/looks.mjs';

export const css = `
.sos-stage { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 40px 20px 0; text-align: center; }
.sos-button { width: 232px; height: 232px; border-radius: 50%; background: var(--sos); color: var(--on-sos); display: grid; place-items: center; font: 700 68px/1 Figtree; letter-spacing: -.5px; }
.faces { display: flex; gap: 8px; }
`;

const rest = (k) => {
  const { t } = k;
  return `${k.statusbar('14:05')}<div class="page"><div class="sos-stage">
      <h1 class="title">${t('2 saniye basılı tut', 'Hold for 2 seconds', 'ضغطة مطوّلة لثانيتين')}</h1>
      <p class="body soft" style="margin-top:4px">${t('Konumun ailene gider', 'Your family gets your location', 'يصل موقعك إلى عائلتك')}</p>
      <div style="flex:3"></div><div class="sos-button">SOS</div><div style="flex:2"></div>
      <div class="faces">${['mehmet', 'zeynep', 'can', 'nermin', 'kemal'].map((w) => k.avatar(w, { size: 36 })).join('')}</div>
      <div style="flex:3"></div>
    </div>
    <div style="padding-bottom:8px">
      ${k.row({ glyph: 'speakerSimpleSlash', title: t('Sessiz SOS', 'Silent SOS', 'نداء صامت'), go: true })}${k.hair(60)}
      ${k.row({ glyph: 'phone', title: t('Acil çağrı', 'Emergency call', 'مكالمة طوارئ'), trail: '<span class="label num">112</span>' })}
    </div>${k.tabs('sos')}</div>${k.gesture()}`;
};

export default { rest: { looks: ALL, render: rest } };
