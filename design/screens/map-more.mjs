// Slice f-map, second part: the whole family, people who are not to be seen, sharing, a day, the first evening.
import fs from 'node:fs';
import path from 'node:path';
import { family, tints } from '../lib/family.mjs';
import { places } from '../lib/maps.mjs';
import { OUT } from '../lib/paths.mjs';
import { umbrella } from '../lib/umbrella.mjs';
import { everyone } from './map.mjs';

export const slice = 'map';

const middle = [29.0291, 40.9868]; // between school, primary and office
const RADIUS = 1500; // metres, the circle of server/src/core/circle.ts
const Z = { circle: 12.1, mine: 12 };
// The way of a day: by ferry in the morning, back through the tunnel under the sea, where no phone knows where it is.
const way = {
  a0: places.home, a1: [29.0262, 40.9838], a2: [29.0246, 40.9872], a3: [29.0236, 40.9905], a4: [29.0222, 40.9925], a5: [29.0150, 40.9937], a6: [29.0050, 41.0010], a7: [28.9950, 41.0105], a8: [28.9880, 41.0168], a9: [28.9812, 41.0202], b0: [28.9772, 41.0222], b1: places.work,
  c0: [28.9752, 41.0222], c1: [28.9737, 41.0195], c2: [28.9742, 41.0170], c3: [28.9768, 41.0148], d0: [29.0303, 41.0003], d1: [29.0290, 40.9960], d2: [29.0275, 40.9915], d3: [29.0282, 40.9870], d4: [29.0268, 40.9825],
};
export const views = {
  family: { center: [29.004, 41.0088], zoom: 11.04, padding: { top: 207, bottom: 395, left: 0, right: 0 }, themes: ['light', 'dark'], spots: { mehmet: places.work, elders: places.grandparents, kadikoy: middle } },
  circle: { center: [29.0318, 41.0352], zoom: Z.circle, padding: { top: 138, bottom: 270, left: 0, right: 0 }, spots: { nermin: [29.0318, 41.0352] } },
  kemal: { center: places.grove, zoom: 14.2, padding: { top: 170, bottom: 440, left: 0, right: 0 }, spots: { kemal: places.grove } },
  mine: { center: [29.0330, 40.9905], zoom: Z.mine, padding: { top: 60, bottom: 440, left: 0, right: 0 }, spots: { ayse: [29.0330, 40.9905] } },
  day: { center: [28.9945, 41.0030], zoom: 11.5, padding: { top: 100, bottom: 420, left: 0, right: 0 }, spots: way },
  alone: { center: places.home, zoom: 14.35, padding: { top: 200, bottom: 330, left: 0, right: 0 }, spots: { ayse: places.home } },
};

export const css = `
.person-head { display: flex; align-items: flex-start; padding-block: 4px 0; padding-inline: 20px 4px; }
.person-head .words { flex: 1; min-width: 0; padding-bottom: 4px; }
.person-head > .iconbtn { margin-top: -8px; }
.member { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 20px; }
.member .texts { flex: 1; min-width: 0; } .member .texts > * { display: block; }
.time-row { display: flex; gap: 12px; padding: 8px 20px; align-items: baseline; }
.time-row .what { flex: 1; min-width: 0; }
.time-row .lit-pill { margin: -4px -7px; padding: 4px 7px; }
.group-marker { position: absolute; transform: translate(-50%, -100%); filter: drop-shadow(0 4px 8px var(--shadow)); }
.group-marker > svg { display: block; }
.choice { display: flex; gap: 16px; align-items: flex-start; padding: 12px 20px; }
.choice .texts { flex: 1; } .choice .texts > * { display: block; }
.radio { flex: none; width: 24px; height: 24px; margin-top: calc((24px*var(--s) - 24px)/2); border-radius: 50%; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink-soft) 60%, transparent); }
.radio.on { box-shadow: inset 0 0 0 7px var(--rain); }
.durations { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; }
.days { display: flex; gap: 8px; padding: 0 20px; overflow: hidden; align-items: center; }
.days > .label { min-height: 48px; display: flex; align-items: center; padding: 0 8px; }
/* A pale face on the yellow panel is mixed with white, not with the yellow: otherwise it turns to mud. */
.canopy .panel.lit .avatar.dim > .face { opacity: 1; background: color-mix(in srgb, var(--tint) 36%, #fff); color: rgb(20 30 51 / .56); }
.loose-end { position: absolute; transform: translate(-50%, -50%); width: 14px; height: 14px; border-radius: 50%; background: var(--card); border: 3px solid var(--ink); box-shadow: 0 0 0 2px var(--card); }
.spot { position: absolute; transform: translate(-50%, -50%); width: 28px; height: 28px; border-radius: 50%; background: var(--card); color: var(--ink); display: grid; place-items: center; box-shadow: 0 2px 8px var(--shadow); }
`;

/* ---------------------------------------------------------------- pieces of this slice */

const spots = (view) => { const file = path.join(OUT, 'maps', `${view}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; };
/** The map with something of ours on it. */
const mapWith = (html, extra) => html.replace(/<\/div>$/, `${extra}</div>`);
const pixels = (m, zoom, lat = 41) => m / (78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** zoom);
/** Somewhere in here: a circle with the face on its rim, where nobody takes it for the place. */
const around = (k, who, [x, y], zoom, size) => { const r = Math.round(pixels(RADIUS, zoom)); return `<div style="position:absolute;left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;border-radius:50%;background:color-mix(in srgb, var(--sun) 20%, transparent);box-shadow:inset 0 0 0 3px var(--sun)"></div>
  <div style="position:absolute;left:${x}px;top:${y - r}px;transform:translate(-50%,-50%);border-radius:50%;padding:4px;background:var(--sun);filter:drop-shadow(0 4px 8px var(--shadow))">${k.avatar(who, { size })}</div>`; };
/** Where somebody was when the phone was last heard: the lit marker with a pale face, mixed with white. */
const pale = (k, who, [x, y]) => `<div class="marker" style="left:${x}px;top:${y}px;--m:56px"><svg viewBox="0 0 44 53" overflow="visible"><path d="M22 52.4a1.6 1.6 0 0 1-1.3-.7L14.6 42h14.8l-6.1 9.7a1.6 1.6 0 0 1-1.3.7z" fill="var(--sun)"/><circle cx="22" cy="22" r="22" fill="var(--sun)"/><circle cx="22" cy="22" r="18.6" fill="#fff"/><circle cx="22" cy="22" r="18.6" fill="${tints[family[who].tint]}" opacity=".36"/><text x="22" y="28" text-anchor="middle" font-family="Figtree, Plex" font-size="17" font-weight="600" fill="#141E33" opacity=".56">${[...k.name(who)][0]}</text></svg></div>`;

/** Several people at one address, or too close to be told apart at this zoom: one marker, faces side by side. */
const together = (k, who, [x, y], { most = 3 } = {}) => {
  const step = 33, shown = who.length > most ? who.slice(0, most - 1) : who, more = who.length - shown.length;
  const count = shown.length + (more ? 1 : 0), w = 44 + (count - 1) * step, ring = 'var(--marker, #fff)';
  const face = (i, tint, words, size = 17) => `<circle cx="${22 + i * step}" cy="22" r="21.5" fill="${ring}"/><circle cx="${22 + i * step}" cy="22" r="19" fill="${tint}"/><text x="${22 + i * step}" y="${k.rtl ? 27.5 : 28}" text-anchor="middle" font-family="Figtree, Plex" font-size="${size}" font-weight="600" fill="#141E33">${words}</text>`;
  return `<div class="group-marker" style="left:${x}px;top:${y}px"><svg width="${w}" height="53" viewBox="0 0 ${w} 53" overflow="visible">
    <path d="M${w / 2} 52.4a1.6 1.6 0 0 1-1.3-.7L${w / 2 - 7.4} 42h14.8l-6.1 9.7a1.6 1.6 0 0 1-1.3.7z" fill="${ring}"/><rect width="${w}" height="44" rx="22" fill="${ring}"/>
    ${shown.map((p, i) => face(i, tints[family[p].tint], [...k.name(p)][0])).join('')}${more ? face(count - 1, '#E3E7EF', `+${more}`, 14) : ''}</svg></div>`;
};

const battery = (k, p) => `${k.t('Pil', 'Battery', 'البطارية')} ${k.lang === 'tr' ? `%${p}` : `${p}%`}`;
const low = (k, p) => `<span style="color:var(--warn)">${battery(k, p)}</span>`;

const sheet = (inside, height) => `<section class="sheet on-map" style="${height ? `height:${height}px;` : ''}position:relative;z-index:10;overflow:hidden"><div class="handle"></div>${inside}</section>`;
const personHead = (k, title, line, { close = true } = {}) => `<header class="person-head"><div class="words"><h1 class="title">${title}</h1>${line ? `<p class="body soft num">${line}</p>` : ''}</div>${close ? k.iconButton('x') : ''}</header>`;
const act = ({ t }) => ({
  ask: ['handWaving', t('Nasılsın?', 'How are you?', 'كيف حالك؟')], write: ['chatCircle', t('Mesaj', 'Message', 'رسالة')], call: ['phone', t('Ara', 'Call', 'اتصال')],
  way: ['navigationArrow', t('Yol tarifi', 'Directions', 'الطريق')], siren: ['siren', t('Siren', 'Siren', 'صفّارة')],
});
const home = (k, { map, canopy, sheetHtml, time = '14:05', unread }) => `${map}${canopy}${k.statusbar(time, { light: true })}<div style="flex:1"></div>${sheetHtml}${k.tabs('family', { unread })}${k.gesture()}`;

/* ---------------------------------------------------------------- everybody */

const member = (k, who, title, line, state) => `<div class="member" data-tap>${k.avatar(who, { size: 44, state })}<span class="texts"><span class="body">${title}</span><span class="caption soft num">${line}</span></span></div>`;
const list = (k, rows) => rows.join(k.hair(76));

const wholeFamily = (k, { without = [], shift = [0, 0] } = {}) => {
  const s = spots('family'), at = (id) => { const [x, y] = s[id] ?? [180, 300]; return [x + shift[0], y + shift[1]]; };
  const near = ['zeynep', 'can', 'ayse'].filter((w) => !without.includes(w)), elders = ['nermin', 'kemal'].filter((w) => !without.includes(w));
  return mapWith(k.map('family', without.includes('mehmet') ? [] : [{ who: 'mehmet' }], { shift }), `${together(k, elders, at('elders'))}${together(k, near, at('kadikoy'))}`);
};

const everybody = (k) => {
  const { t } = k;
  const since = (h) => t(`${h} saattir`, `For ${h} hr`);
  return home(k, {
    map: wholeFamily(k), canopy: k.canopy(everyone({ nermin: 'lowBattery' })), unread: 'messages',
    sheetHtml: sheet(list(k, [
      member(k, 'mehmet', t('Mehmet işte', 'Mehmet is at work'), since(4)),
      member(k, 'zeynep', t('Zeynep okulda', 'Zeynep is at school'), since(5)),
      member(k, 'can', t('Can okulda', 'Can is at school'), since(5)),
      member(k, 'nermin', t('Nermin evde', 'Nermin is at home'), `${t('Dünden beri', 'Since yesterday')} · ${low(k, 12)}`),
      member(k, 'kemal', t('Kemal evde', 'Kemal is at home'), since(2)),
    ]), 288),
  });
};

/* ---------------------------------------------------------------- somebody who is not to be seen */

const hidden = (k) => {
  const { t } = k, a = act(k);
  return home(k, {
    map: wholeFamily(k, { without: ['zeynep'], shift: [0, 44] }), canopy: k.canopy(everyone({ zeynep: 'hidden' }), { lit: 'zeynep' }),
    sheetHtml: sheet(`${personHead(k, k.name('zeynep'), t('Konum kapalı', 'Location off'))}
      <div style="padding:20px 20px 0">${k.rounds(a.ask, a.write, a.call, a.siren)}</div>
      <p class="body soft" style="padding:20px 20px 24px">${t('SOS’a basarsa yerini yine görürsün.', 'In an SOS you still see the place.')}</p>`),
  });
};

const hiddenByMe = (k) => {
  const { t } = k, a = act(k);
  return home(k, {
    map: wholeFamily(k, { without: ['zeynep'] }), canopy: k.canopy(everyone({ zeynep: 'hidden' }), { lit: 'zeynep' }),
    sheetHtml: sheet(`${personHead(k, k.name('zeynep'), t('Konumun ona kapalı', 'Your location is off for them'))}
      <div style="padding:20px 20px 0">${k.rounds(a.ask, a.write, a.call, a.siren)}</div>
      <div style="padding:24px 20px 20px">${k.button(t('Yeniden paylaş', 'Share again'))}<p class="caption soft center" style="padding-top:12px">${t('İkiniz de birbirinizi yeniden görürsünüz', 'You will both see each other again')}</p></div>`),
  });
};

const approximate = (k) => {
  const { t } = k, a = act(k);
  return home(k, {
    map: mapWith(k.map('circle'), around(k, 'nermin', spots('circle').nermin ?? [180, 300], Z.circle, 48)), canopy: k.canopy(everyone(), { lit: 'nermin' }),
    sheetHtml: sheet(`${personHead(k, k.name('nermin'), `${t('Bu dairenin içinde', 'Inside this circle')} · ${battery(k, 80)}`)}
      <div style="padding:20px 20px 0">${k.rounds(a.ask, a.write, a.call, a.siren)}</div>
      <p class="body soft" style="padding:20px 20px 24px">${t('SOS’a basarsa tam yerini görürsün.', 'In an SOS you see the exact place.')}</p>`),
  });
};

/* ---------------------------------------------------------------- protection switched off */

const timeRow = ({ when, what, value, quiet, lit }) => `<div class="time-row${quiet ? ' soft' : ''}"><span class="body num when${lit ? '' : ' soft'}">${lit ? `<span class="lit-pill">${when}</span>` : when}</span><span class="${lit ? 'heading' : 'body'} what">${what}</span>${value ? `<span class="caption num soft">${value}</span>` : ''}</div>`;
/** The canopy knows no sign for "protection off" yet: a pause, in the place of the switched-off phone. */
const paused = (k, html) => html.replaceAll(k.icon('power', { size: 13.71 }), k.icon('pause', { fill: true, size: 13.71 }));

const protectionOff = (k) => {
  const { t } = k;
  return home(k, {
    map: mapWith(k.map('kemal'), pale(k, 'kemal', spots('kemal').kemal ?? [180, 260])), canopy: paused(k, k.canopy(everyone({ kemal: 'phoneOff' }), { lit: 'kemal' })),
    sheetHtml: sheet(`${personHead(k, k.name('kemal'), t('Koruma kapalı, 2 saattir', 'Protection off, for 2 hr'))}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:20px 20px 0">${k.button(t('Ara', 'Call'), { glyph: 'phone' })}${k.button(t('Mesaj', 'Message'), { kind: 'outline', glyph: 'chatCircle' })}</div>
      <p class="body soft" style="padding:16px 20px 0">${t('Siren ve “Nasılsın?” şu an ona ulaşmaz. SOS’u yine çalışır.', 'Siren and “How are you?” do not get through now. Kemal’s SOS still works.')}</p>
      <div style="padding:24px 20px 4px"><h2 class="heading">${t('Bugün', 'Today')}</h2></div>
      ${[{ when: '12:06', what: t('Koruma kapatıldı', 'Protection switched off'), quiet: true }, { when: '11:32', what: 'Fethi Paşa Korusu' }].map(timeRow).join('')}`, 358),
  });
};

/** The umbrella rolled up: only its edge is left below the clock. */
const closedCanopy = (k) => {
  const edge = 40, depth = 12, w = 72, n = 5, r = ((w / 2) ** 2 + depth ** 2) / (2 * depth);
  return `<svg width="360" height="${edge + depth}" style="position:absolute;z-index:30;inset:0 0 auto;overflow:visible;filter:drop-shadow(0 6px 12px var(--shadow))" stroke-width="2.5" stroke-linejoin="round"><path d="M0 -4V${edge + depth}${Array.from({ length: n }, (_, i) => `A${r} ${r} 0 0 1 ${(i + 1) * w} ${edge + depth}`).join('')}V-4Z" fill="var(--canopy)" stroke="var(--canopy)"/></svg>`;
};

const protectionOffMe = (k) => {
  const { t } = k;
  return home(k, {
    map: wholeFamily(k, { without: ['ayse'], shift: [0, -74] }), canopy: closedCanopy(k),
    sheetHtml: sheet(`${personHead(k, t('Koruma kapalı', 'Protection is off'), t('Ailen sana ulaşamaz, SOS yine çalışır', 'Your family cannot reach you, SOS still works'), { close: false })}
      <div style="padding:20px 20px 12px">${k.button(t('Korumayı aç', 'Switch it on'))}</div>
      ${list(k, [member(k, 'mehmet', t('Mehmet işte', 'Mehmet is at work'), t('4 saattir', 'For 4 hr')), member(k, 'zeynep', t('Zeynep okulda', 'Zeynep is at school'), t('5 saattir', 'For 5 hr')), member(k, 'can', t('Can okulda', 'Can is at school'), t('5 saattir', 'For 5 hr')), member(k, 'nermin', t('Nermin evde', 'Nermin is at home'), t('Dünden beri', 'Since yesterday'))])}`, 376),
  });
};

/* ---------------------------------------------------------------- sharing */

const sharing = (k) => {
  const { t } = k;
  const row = (who, sub, on = true, state) => k.row({ lead: k.avatar(who, { size: 44, state }), title: k.name(who), sub, trail: k.toggle(on) });
  return `${k.statusbar()}<div class="page"><div class="bar">${k.iconButton('arrowLeft')}</div><div class="scroll">
    <header style="display:flex;gap:16px;padding:4px 20px 20px"><div style="flex:1"><h1 class="title">${t('Seni 4 kişi görüyor', '4 people see you')}</h1><p class="body soft" style="margin-top:4px">${t('Sen de onları görüyorsun', 'And you see them')}</p></div><span style="padding-top:calc((32px*var(--s) - 30px)/2)">${k.toggle(true)}</span></header>
    ${[row('mehmet', t('Tam konum', 'Exact location')), row('zeynep', t('Tam konum', 'Exact location')), row('can', t('Tam konum', 'Exact location')),
      row('nermin', t('Yaklaşık, akşama kadar', 'Approximate, until tonight'))].join(k.hair(76))}
    <div style="padding-top:24px">${row('kemal', t('Konumunu kapattı', 'Switched off their location'), true, 'hidden')}</div>
    <p class="caption soft" style="padding:20px">${t('SOS’ta hepsi yerini görür, kapalı olanlar da', 'In an SOS they all see you, even those switched off')}</p>
  </div></div>${k.gesture()}`;
};

const modes = ({ t }) => [
  [t('Tam konum', 'Exact'), t('Nerede olduğunu görür', 'Sees where you are')],
  [t('Yaklaşık', 'Approximate'), t('Aşağı yukarı nerede olduğunu görür', 'Sees roughly where you are')],
  [t('Kapalı', 'Off'), t('İkiniz de birbirinizi görmezsiniz', 'Neither of you sees the other')],
];
const choices = (k, on) => modes(k).map(([title, sub], i) => `<div class="choice" data-tap><span class="radio${i === on ? ' on' : ''}"></span><span class="texts"><span class="body">${title}</span><span class="caption soft">${sub}</span></span></div>`).join('');
const durations = (k, on) => `<div class="durations">${[k.t('Süresiz', 'Until changed'), k.t('1 saat', '1 hour'), k.t('Akşama kadar', 'Until tonight'), k.t('Saat seç', 'Pick a time')].map((w, i) => k.chip(w, { on: i === on })).join('')}</div>`;
/** Without the canopy nothing covers the map under the clock: there it fades into the ground. */
const underClock = '<div style="position:absolute;inset:0 0 auto;height:56px;background:linear-gradient(var(--ground) 12px, color-mix(in srgb, var(--ground) 0%, transparent))"></div>';
const over = (k, map, inside, { time = '14:05' } = {}) => `${map}${underClock}${k.statusbar(time)}<div style="position:absolute;z-index:20;top:36px;inset-inline-start:20px">${k.iconButton('arrowLeft', { floating: true })}</div><div style="flex:1"></div>${sheet(inside)}${k.gesture()}`;

const sharingPerson = (k) => {
  const { t } = k;
  return over(k, mapWith(k.map('mine'), around(k, 'ayse', spots('mine').ayse ?? [180, 200], Z.mine, 40)), `<h1 class="title" style="padding:4px 20px 12px">${t('Nermin seni nasıl görsün?', 'How should Nermin see you?')}</h1>
    ${choices(k, 1)}<div style="padding-top:12px">${durations(k, 2)}</div>
    <div style="padding:20px 20px 32px">${k.button(t('Akşama kadar yaklaşık paylaş', 'Share approximately until tonight'))}</div>`);
};

const sharingChild = (k) => {
  const { t } = k;
  return over(k, `${k.map('mine')}<div style="position:absolute;inset:0;background:var(--ground);opacity:.6"></div>`, `<h1 class="title" style="padding:4px 20px 12px">${t('Ayşe seni nasıl görsün?', 'How should Ayşe see you?')}</h1>
    ${choices(k, 2)}<div style="padding-top:12px">${durations(k, 1)}</div>
    <div style="display:flex;align-items:center;gap:12px;padding:20px 20px 0">${k.stack(['ayse', 'mehmet'], { size: 32, behind: 'var(--card)' })}<p class="body" style="flex:1">${t('Yöneticilere haber verilir', 'The admins will be told')}</p></div>
    <div style="padding:20px 20px 32px">${k.button(t('1 saat kapat', 'Switch off for 1 hour'))}</div>`);
};

/* ---------------------------------------------------------------- a day */

const days = (k, on, { plus = false } = {}) => `<div class="days">${[k.t('Bugün', 'Today'), k.t('Dün', 'Yesterday'), ...(plus ? [k.t('Pzt 28', 'Mon 28'), k.t('Paz 27', 'Sun 27'), k.t('Cmt 26', 'Sat 26')] : [])].map((w, i) => k.chip(w, { on: i === on })).join('')}${plus ? '' : `<a class="label soft">${k.t('Plus ile 30 gün', '30 days with Plus')}</a>`}</div>`;
const track = (view, ids, { width = 4 } = {}) => { const s = spots(view), points = ids.map((id) => (s[id] ?? [0, 0]).join(',')).join(' '); return [['var(--card)', width + 4], ['var(--ink)', width]].map(([c, w]) => `<polyline points="${points}" stroke="${c}" stroke-width="${w}"/>`).join(''); };

const history = (k) => {
  const { t } = k, s = spots('day'), at = (id) => s[id] ?? [180, 200];
  const lines = `<svg width="360" height="800" style="position:absolute" fill="none" stroke-linejoin="round" stroke-linecap="round">${track('day', ['b1', 'c0', 'c1', 'c2', 'c3'])}${track('day', ['d0', 'd1', 'd2', 'd3', 'd4', 'a0'])}${track('day', ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'b0', 'b1'])}</svg>
    ${[at('c3'), at('d0')].map(([x, y]) => `<span class="loose-end" style="left:${x}px;top:${y}px"></span>`).join('')}<span class="spot" style="left:${at('a0')[0]}px;top:${at('a0')[1]}px">${k.icon('house', { size: 16 })}</span>${k.marker('mehmet', { x: at('b1')[0], y: at('b1')[1], lit: true })}`;
  return over(k, mapWith(k.map('day'), lines), `
    <div style="padding-top:4px">${days(k, 1)}</div>
    <h1 class="title" style="padding:16px 20px 8px">${t('Mehmet dün 2 yerdeydi', 'Mehmet was at 2 places')}</h1>
    <div style="height:240px;margin-bottom:24px;overflow:hidden">${[
      { when: '18:41', what: t('Ev', 'Home') },
      { when: '18:12', what: t('Araçla 3,4 km', 'By vehicle, 3.4 km'), value: t('29 dk', '29 min'), quiet: true },
      { when: '17:56', what: t('Kayıt yok', 'No record'), value: t('16 dk', '16 min'), quiet: true },
      { when: '17:38', what: t('Yürüyerek 1,2 km', 'On foot, 1.2 km'), value: t('18 dk', '18 min'), quiet: true },
      { when: '09:04', what: t('İş', 'Work'), value: t('8 sa 34 dk', '8 hr 34 min'), lit: true },
      { when: '08:12', what: t('Araçla 6,9 km', 'By vehicle, 6.9 km'), value: t('52 dk', '52 min'), quiet: true },
      { when: t('Gece', 'Night'), what: t('Ev', 'Home') },
    ].map(timeRow).join('')}</div>`);
};

const historyEmpty = (k) => {
  const { t } = k;
  return over(k, k.map('day'), `<div style="padding-top:4px">${days(k, 2, { plus: true })}</div>
    <div style="display:grid;justify-items:center;padding:24px 20px 56px;text-align:center">${k.picture('history', 176)}
      <h1 class="title" style="margin-top:20px">${t('Bu günden kayıt yok', 'Nothing kept from this day')}</h1>
      <p class="body soft" style="margin-top:4px;text-wrap:balance">${t('Telefon kapalıydı ya da konum paylaşılmıyordu.', 'The phone was off, or the location was not shared.')}</p></div>`);
};

/* ---------------------------------------------------------------- the first evening */

const alone = (k) => {
  const { t } = k;
  return `${k.map('alone', [{ who: 'ayse', lit: true }])}${umbrella(k, { count: 3, lit: 1, edge: 160, lean: 0.3, faces: [{ who: '', place: true }, 'ayse', { who: '', place: true }], size: 56 })}${k.statusbar('19:40', { light: true })}<div style="flex:1"></div>
  ${sheet(`${personHead(k, t('Şemsiyenin altında yer var', 'There is room under the umbrella'), t('Aileden biri katılınca burada birbirinizi görürsünüz.', 'Once somebody joins, you see each other here.'), { close: false })}
    <div style="padding:20px">${k.button(t('Aileden birini davet et', 'Invite somebody'))}</div>`)}${k.tabs('family')}${k.gesture()}`;
};

export default {
  everybody: { looks: ['tr', 'dark'], render: everybody },
  hidden: { render: hidden },
  'hidden-by-me': { render: hiddenByMe },
  approximate: { render: approximate },
  'protection-off': { render: protectionOff },
  'protection-off-me': { render: protectionOffMe },
  sharing: { looks: ['tr', 'dark', 'big'], render: sharing },
  'sharing-person': { render: sharingPerson },
  'sharing-child': { render: sharingChild },
  history: { render: history },
  'history-empty': { render: historyEmpty },
  alone: { render: alone },
};
