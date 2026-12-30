// The licence: seven free days, then a year at a time, for one account. One page in three forms, and everything that tells the state.
// The umbrella says it before the words do: open with my face in it, or rolled up.
import { words } from '../lib/licence-words.mjs';
import { rolledUp, umbrella } from '../lib/umbrella.mjs';
import { css as daily } from './daily.mjs';

export const css = `${daily}
.offer { padding: 12px 20px 32px; display: flex; flex-direction: column; }
.offer .thing { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 16px; }
.offer .price { white-space: nowrap; }
.links { display: flex; flex-wrap: wrap; justify-content: center; }
.printed { padding: 24px 20px; } .printed > .center { text-align: start; padding-top: 8px !important; } .printed .links { justify-content: flex-start; margin-inline-start: -14px; }
.links > a { min-height: 48px; padding: 0 14px; display: flex; align-items: center; color: var(--ink-soft); font-weight: 600; }
a.ring-sos { font-size: 15px; line-height: 20px; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; color: var(--sos-text); box-shadow: inset 0 0 0 1.5px var(--sos); }
.on-cloth { position: absolute; z-index: 32; inset-inline-end: 4px; top: 32px; color: var(--on-canopy); }
`;
const LOOKS = ['tr', 'dark', 'en', 'fr', 'de', 'es', 'pt', 'ar', 'huge', 'ar-huge'];
/** The small print stands below the button as long as everything fits, otherwise it scrolls with the page (the app measures it). */
const roomy = (k, most = 1.6) => k.scale < most;

/** What is sold, the same in every form. Price and renewal are above and below the button, where the store wants them.
    Thing and price always stay with the button. */
const offer = (k, w, { today = false, minor = false, fits = roomy(k) } = {}) => `<div class="offer">
  <div class="thing"><h2 class="heading">${w('yearly')}</h2><span class="heading num price">${w.price}</span></div>
  ${fits ? `<p class="caption soft">${w('forMail')}</p>` : ''}
  ${k.button(w('subscribe'), { style: 'margin-top:16px' })}
  ${fits ? small(k, w, { today, minor }) : ''}</div>`;
const small = (k, w, { today, minor }) => `<p class="caption soft center" style="padding-top:12px;text-wrap:balance">${[today && w('startsToday'), w('renews'), minor ? w('minor') : w('eachOwn')].filter(Boolean).join(' ')}</p>
  <div class="links caption" style="margin-bottom:-12px">${['restore', 'terms', 'privacy'].map((key) => `<a data-tap>${w(key)}</a>`).join('')}</div>`;
const printed = (k, w, more, fits = roomy(k)) => (fits ? '' : `<div class="printed"><p class="caption soft">${w('forMail')}</p>${small(k, w, more)}</div>`);
const head = (title, line) => `<header style="padding:0 20px"><h1 class="title" style="text-wrap:balance">${title}</h1><p class="body soft" style="margin-top:4px;text-wrap:pretty">${line}</p></header>`;

/** A slow payment is given up in silence, and a server can miss one: the only button, quiet, because nothing has to be done. */
const wayOut = (k, w, waits) => `<div class="bottom" style="padding-bottom:20px">${k.button(w(waits === 'paid' ? 'retry' : 'pendingOther'), { kind: 'quiet' })}</div>`;

/** During the free days. It opens only when somebody asks for it. */
const trial = (k, { minor = false, waits = false } = {}) => {
  const w = words(k.lang), fits = roomy(k, minor ? 1.2 : 1.6), high = roomy(k) ? (k.scale > 1.15 ? 220 : 260) : 148;
  return `${umbrella(k, { count: 3, lit: 1, edge: high, lean: 0.4, faces: ['', { who: 'ayse', bare: !roomy(k) }, ''], size: roomy(k) ? 72 : 48 })}${k.statusbar('14:05', { light: true })}
    <div class="on-cloth">${k.iconButton('x')}</div>
    <div class="page"><div class="scroll" style="padding-top:${high + 8}px">${waits ? head(w('pendingTitle'), w('pendingTrial')) : `${head(w('trialTitle', { date: 'end' }), w('trialLine'))}${printed(k, w, { today: true, minor }, fits)}`}</div>${waits ? wayOut(k, w) : offer(k, w, { today: true, minor, fits })}</div>${k.gesture()}`;
};

/** Afterwards. No X: it is where the app begins. SOS and the way to my data, to help and out stay open. */
const ended = (k, { alarms = true, over = 'trialOver', waits = '' } = {}) => {
  const w = words(k.lang), fits = roomy(k, 1.2);
  const emergency = alarms ? '<a class="ring-sos label" data-tap>SOS</a>' : `<a class="ring-sos" data-tap style="align-content:center;gap:0;font:700 13px/14px Figtree">${k.icon('phone', { size: 18, fill: true })}112</a>`;
  return `${rolledUp()}${k.statusbar('14:05', { light: true })}
    <div class="page" style="padding-top:60px"><div class="bar" style="padding-inline-end:20px">${k.iconButton('gearSix')}<span style="flex:1"></span>${emergency}</div>
    <div class="scroll">${head(waits ? w(`${waits}Title`) : w('offTitle'), waits ? w(`${waits}Line`) : w(over, { date: 'end' }))}
      <div style="padding-top:24px">${k.points([['pause', w('stopped')], alarms ? ['siren', w('sosWorks')] : ['siren', w('sosClosed')]])}</div>${waits ? '' : printed(k, w, {}, fits)}</div>
    ${waits ? wayOut(k, w, waits) : offer(k, w, { fits })}</div>${k.gesture()}`;
};

/** With the big buttons: what is, what it needs, one button. Help stays where it always is. */
const simple = (k) => {
  const w = words(k.lang), tall = roomy(k) ? 'min-height:132px' : 'min-height:96px';
  const tile = (glyph, title, sub, cls) => `<a class="tile ${cls}" style="flex:none;${tall}" data-tap>${k.icon(glyph, { size: 40 })}<span class="words"><span class="title">${title}</span><span class="heading num" style="font-weight:500">${sub}</span></span></a>`;
  return `${rolledUp()}${k.statusbar('14:05', { light: true })}<div class="page" style="padding-top:60px">
    <div class="rootbar has-actions" style="flex:none"><h1 class="title grow">${w('off')}</h1>${k.iconButton('gearSix', { colour: 'var(--ink-soft)' })}</div>
    <div class="scroll" style="padding:8px 20px 0"><p class="heading" style="font-weight:500;padding-bottom:20px;text-wrap:balance">${w('bigLine')}</p>
      ${tile('umbrella', w('subscribe'), w('perYear', { price: w.price }), 'first')}
      <p class="body soft" style="padding-top:16px;text-wrap:balance">${w('bigNote')}</p></div>
    <div class="bottom" style="padding-bottom:36px">${tile('siren', w('help'), w('hold'), 'sos')}</div></div>${k.gesture()}`;
};

/** Paid: when it renews, for whom it counts, and the way to end it. */
const active = (k) => {
  const w = words(k.lang);
  return k.page({
    title: w('activeTitle'), sub: `${w('activeLine', { date: 'renewal' })} · ${w.price}`,
    body: [k.row({ glyph: 'envelopeSimple', title: w('mail'), sub: w('allDevices') }), k.row({ glyph: 'creditCard', title: w('manage'), sub: w('atStore') })].join(k.hair(60)),
  });
};

/** The store account already pays for somebody else's e-mail. */
const other = (k) => {
  const w = words(k.lang);
  return k.over(ended(k), { title: w('otherTitle'), sub: w('otherLine'), actions: `${k.button(w('otherSignIn'))}${k.button(w('otherStore'), { kind: 'quiet', style: 'margin-bottom:-12px' })}` });
};

export default {
  trial: { looks: LOOKS, render: (k) => trial(k) },
  'trial-minor': { looks: ['tr', 'de'], render: (k) => trial(k, { minor: true }) },
  ended: { looks: [...LOOKS, 'de-huge'], render: (k) => ended(k) },
  'ended-year': { render: (k) => ended(k, { over: 'yearOver' }) },
  'ended-without-alarms': { looks: ['tr', 'de'], render: (k) => ended(k, { alarms: false }) },
  pending: { looks: ['tr', 'de', 'huge'], render: (k) => ended(k, { waits: 'pending' }) },
  paid: { looks: ['tr', 'en'], render: (k) => ended(k, { waits: 'paid' }) },
  'pending-trial': { looks: ['tr', 'en'], render: (k) => trial(k, { waits: true }) },
  'other-account': { looks: ['tr', 'de'], render: other },
  simple: { looks: LOOKS, render: simple },
  active: { looks: ['tr', 'de', 'ar'], render: active },
};
