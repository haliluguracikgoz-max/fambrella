// Slice f-sos: SOS, siren, crash.
import { ALL } from '../lib/looks.mjs';

export const css = `
.sos-stage { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 28px 20px 0; text-align: center; }
/* The family stands above the button like the panels of the umbrella. */
.shelter { position: relative; width: 216px; height: 216px; }
.shelter > .press { width: 216px; height: 216px; border-radius: 50%; background: var(--sos); color: var(--on-sos); display: grid; place-items: center; font: 700 64px/1 Figtree; letter-spacing: -.5px; }
.shelter > .above { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); }
.faces { display: flex; gap: 8px; }
`;

export const others = ['mehmet', 'zeynep', 'can', 'nermin', 'kemal'];

/** People on an arc above a round thing: 30 degrees apart, closer when there are more than five. */
export const shelter = (k, people, inside, { radius = 150, size = 40, step = Math.min(30, 132 / Math.max(1, people.length - 1)), states = {} } = {}) => `<div class="shelter">${inside}${people.map((who, i) => {
  const a = (k.rtl ? -1 : 1) * (i - (people.length - 1) / 2) * step * Math.PI / 180;
  return `<span class="above" style="margin:${(-radius * Math.cos(a)).toFixed(1)}px 0 0 ${(radius * Math.sin(a)).toFixed(1)}px">${k.avatar(who, { size, state: states[who] })}</span>`;
}).join('')}</div>`;

const rows = (k) => `<div style="padding-bottom:8px">
      ${k.row({ glyph: 'speakerSimpleSlash', title: k.t('Sessiz SOS', 'Silent SOS', 'نداء صامت'), go: true })}${k.hair(60)}
      ${k.row({ glyph: 'phone', title: k.t('Acil çağrı', 'Emergency call', 'مكالمة طوارئ'), trail: '<span class="label num">112</span>' })}
    </div>`;

const rest = (k) => {
  const { t } = k;
  return `${k.statusbar('14:05')}<div class="page"><div class="sos-stage">
      <h1 class="title">${t('2 saniye basılı tut', 'Hold for 2 seconds', 'ضغطة مطوّلة لثانيتين')}</h1>
      <p class="body soft" style="margin-top:4px">${t('Konumun ailene gider', 'Your family gets your location', 'يصل موقعك إلى عائلتك')}</p>
      <div style="flex:5"></div>${shelter(k, others, '<div class="press">SOS</div>')}<div style="flex:3"></div>
    </div>${rows(k)}${k.tabs('sos')}</div>${k.gesture()}`;
};

export default { rest: { looks: ALL, render: rest } };
