// Slice f-chat: conversations and messages.
import { ALL } from '../lib/looks.mjs';

export const css = `
.talk { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; padding: 0 20px 12px; gap: 16px; }
.turn { display: flex; gap: 8px; align-items: flex-start; }
.said { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; max-width: 264px; }
.turn.mine { justify-content: flex-end; } .turn.mine .said { align-items: flex-end; }
.said > .caption { padding-inline: 16px; }
.said > .who { display: flex; gap: 8px; max-width: 100%; }
.bubble { background: var(--card); border-radius: 20px; padding: 10px 16px; }
.mine .bubble { background: var(--canopy); color: var(--on-canopy); }
.quick { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; }
.composer { padding: 8px 20px 32px; display: flex; gap: 12px; align-items: center; }
.composer .speak { width: 52px; height: 52px; border-radius: 50%; background: var(--action); color: var(--on-action); display: grid; place-items: center; flex: none; }
.voice { display: flex; align-items: center; gap: 12px; margin: -4px -8px; }
.voice .play { width: 36px; height: 36px; border-radius: 50%; background: var(--sun); color: var(--on-sun); display: grid; place-items: center; }
.wave { display: flex; align-items: center; gap: 2px; height: 28px; }
.wave i { width: 3px; border-radius: 1.5px; background: currentColor; }
`;

export const wave = (heights, played = heights.length) => `<span class="wave">${heights.map((h, i) => `<i style="height:${h}px;opacity:${i < played ? 1 : 0.35}"></i>`).join('')}</span>`;
const bubbles = (items) => items.map((m) => `<div class="bubble body">${m}</div>`).join('');
/** What one person said in a row. In a private talk nobody has to be named. */
export const turn = (k, who, when, ...items) => who
  ? `<div class="turn">${k.avatar(who, { size: 32 })}<div class="said"><span class="caption num who"><span class="one">${k.name(who)}</span><span class="soft">${when}</span></span>${bubbles(items)}</div></div>`
  : `<div class="turn"><div class="said">${bubbles(items)}<span class="caption soft num" style="padding:0">${when}</span></div></div>`;
export const mine = (foot, ...items) => `<div class="turn mine"><div class="said">${bubbles(items)}<span class="caption soft num" style="padding:0">${foot}</span></div></div>`;
export const talkBar = (k, face, title, line, trail) => `<div class="bar" style="border-bottom:1px solid var(--line);padding-inline-end:${trail.includes('iconbtn') ? 4 : 20}px">${k.iconButton('arrowLeft')}${face}<span style="flex:1;min-width:0;padding:0 ${face ? 10 : 4}px"><h1 class="heading">${title}</h1>${line ? `<p class="caption soft" style="margin-top:-2px">${line}</p>` : ''}</span>${trail}</div>`;
const quick = (k) => { const { t } = k; return `<div class="quick">${[t('Yoldayım', 'On my way', 'أنا في الطريق'), t('Geldim', 'I’m here', 'وصلت'), t('5 dakikaya oradayım', 'There in 5 minutes', 'أصل بعد 5 دقائق'), t('Tamam', 'OK', 'حسنًا')].map((w) => k.chip(w)).join('')}</div>`; };
export const composer = (k, { typed, quick: chips = false } = {}) => `${chips ? quick(k) : ''}<div class="composer"><div class="field${typed ? ' focus' : ''}" style="flex:1"><span class="body${typed ? '' : ' soft'}">${typed ? `${typed}<span class="caret"></span>` : k.t('Mesaj yaz', 'Write a message', 'كتابة رسالة')}</span></div><span class="speak">${k.icon(typed ? 'paperPlaneTilt' : 'microphone', { fill: Boolean(typed) })}</span></div>`;

const family = (k) => {
  const { t } = k;
  const voice = `<span class="voice ltr"><span class="play">${k.icon('play', { fill: true, size: 18, style: 'margin-inline-start:2px' })}</span>${wave([8, 14, 20, 12, 24, 18, 10, 16, 26, 20, 12, 8, 14, 22, 16, 10, 18, 24, 14, 8, 12, 18, 10, 6])}<span class="caption num soft">0:18</span></span>`;
  return `${k.statusbar('14:05')}<div class="page">${talkBar(k, '', t('Bizimkiler', 'Our family', 'عائلتنا'), '', k.stack(['mehmet', 'zeynep', 'can', 'nermin', 'kemal'], { size: 28 }))}
    <div class="talk">
      ${turn(k, 'can', '20:47', t('Şarj aletimi buldum', 'Found my charger', 'وجدت الشاحن'))}
      <p class="caption soft center">${t('Bugün', 'Today', 'اليوم')}</p>
      ${turn(k, 'nermin', '12:40', t('Akşama mantı açıyorum, hepinizi bekliyorum', 'I’m making mantı tonight, I expect all of you', 'أحضّر المانتي للعشاء، أنتظركم جميعًا'))}
      ${turn(k, 'zeynep', '12:52', t('Yaşasın! Bol yoğurtlu olsun', 'Yes! Lots of yoghurt please', 'رائع! مع الكثير من اللبن'))}
      ${turn(k, 'mehmet', '13:12', t('Tatlı benden', 'Dessert is on me', 'الحلوى عليّ'), t('18:30 vapurundayım', 'I’m on the 18:30 ferry', 'سأكون في عبّارة 18:30'))}
      ${mine(t('13:24 · 4 kişi okudu', '13:24 · Read by 4', '13:24 · قرأها 4'), t('Dişçiden çıkınca biz de geliriz', 'We’ll come right after the dentist', 'سنأتي بعد طبيب الأسنان'))}
      ${turn(k, 'kemal', '13:58', voice)}
    </div>
    ${composer(k, { quick: true })}</div>${k.gesture()}`;
};

export default { family: { looks: ALL, render: family } };
