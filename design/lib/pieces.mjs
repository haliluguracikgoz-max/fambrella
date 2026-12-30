// The shared pieces, one for each widget in app/lib/core/ui. Every screen is made of these.
import fs from 'node:fs';
import path from 'node:path';
import { family, more, tints } from './family.mjs';
import { GERMAN, missing } from './german.mjs';
import { icon } from './icons.mjs';
import { BRAND, OUT } from './paths.mjs';

export { icon };
const n = (v) => Math.round(v * 100) / 100;

/** What an avatar has to tell, like `FbPersonState`. */
const STATES = {
  lowBattery: { icon: 'batteryLow', fill: true, warns: true },
  late: { icon: 'clock', fill: true, warns: true },
  noSignal: { icon: 'cellSignalSlash', dim: true },
  phoneOff: { icon: 'power', dim: true },
  hidden: { icon: 'gpsSlash', dim: true },
  paused: { icon: 'pause', fill: true, dim: true },
  sos: { icon: 'siren', fill: true, sos: true },
  // While an emergency or a siren runs: has it reached this person?
  waiting: { dim: true },
  seen: { icon: 'check', safe: true },
  coming: { icon: 'personSimpleRun', fill: true, safe: true },
  sms: { icon: 'chatText', fill: true, dim: true },
  ringing: { icon: 'siren', fill: true, plain: true },
};

/** Everything a screen needs, for one look: { lang, dark, scale }. */
export function kit({ lang = 'tr', dark = false, scale = 1, names = {}, many = false } = {}) {
  const rtl = lang === 'ar';
  /** A text in Turkish, English and Arabic. A missing Arabic one falls back to English, as in the app. */
  const t = (tr, en, ar) => (lang === 'ar' ? ar ?? en : lang === 'de' ? GERMAN[en] ?? en ?? tr : lang === 'tr' ? tr : en ?? tr);
  const name = (who) => { const own = family[who] ? family[who][lang === 'ar' ? 'ar' : 'tr'] : who; return names[own] ?? own; };
  /** A name for a narrow place: all of it, or its first word if that fits, or dots. So it always begins with the letter in the face. */
  const shortName = (who, width) => { const all = name(who), first = all.split(/[ -]/)[0], fits = (s) => [...s].length * 6.9 * scale <= width; return !fits(all) && first.length > 2 && fits(first) ? first : all; };
  const words = (kind, w) => { if (lang === 'de') missing(kind, w); return w; };

  function avatar(who, { size = 44, state, canopy = false } = {}) {
    const p = family[who]; // somebody from outside the family has no colour
    const s = STATES[state];
    const letter = [...name(who)][0].toLocaleUpperCase('tr');
    const b = Math.min(28, Math.max(18, size * 0.42));
    const bx = size + b * 0.22 - b / 2, by = size + b * 0.12 - b / 2;
    const cls = ['avatar', !p && 'nobody', canopy && 'on-canopy', s?.dim && 'dim', s?.icon && 'has-badge'].filter(Boolean).join(' ');
    const badge = s?.icon ? `<span class="badge${s.warns ? ' warns' : ''}${s.sos ? ' sos' : ''}${s.safe ? ' safe' : ''}${s.plain ? ' plain' : ''}">${icon(s.icon, { fill: s.fill, size: n(b * 0.68) })}</span>` : '';
    return `<span class="${cls}" style="--a:${size}px;--b:${n(b)}px;--bx:${n(rtl ? size - bx : bx)}px;--by:${n(by)}px;--tint:${p ? tints[p.tint] : 'var(--plus)'}"><span class="face">${letter}</span>${badge}</span>`;
  }
  /** In the look `many` a list that names the whole family gets six more people, before me. */
  const whole = (list, make = (who) => who) => {
    const has = (who) => list.some((p) => (p.who ?? p) === who);
    if (!many || !['mehmet', 'zeynep', 'can', 'nermin', 'kemal'].every(has)) return list;
    const at = list.findIndex((p) => (p.who ?? p) === 'ayse'), end = at > 0 ? at : list.length;
    return [...list.slice(0, end), ...Object.keys(more).map(make), ...list.slice(end)];
  };
  /** The last circle when there are more people than room: it counts everybody who is not shown. */
  const plus = (count, size) => `<span class="avatar" style="--a:${size}px"><span class="face plus-more num">+${count}</span></span>`;
  const atMost = (list, most) => (list.length > most ? [list.slice(0, most - 1), list.length - most + 1] : [list, 0]);
  const stack = (who, { size = 28, behind, most = 5 } = {}) => {
    const [shown, rest] = atMost(whole(who), most);
    return `<span class="stack" style="--a:${size}px;${behind ? `--behind:${behind}` : ''}">${shown.map((w) => `<span>${avatar(w, { size })}</span>`).join('')}${rest ? `<span>${plus(rest, size)}</span>` : ''}</span>`;
  };

  /** The umbrella over the map, with the geometry of `FbCanopy`. */
  function canopy(those, { lit, scroll: turned, invite = true, shape = 'arch', view = 360, clock = 28 } = {}) {
    const people = whole(those, (who) => ({ who }));
    const count = people.length + (invite ? 1 : 0);
    const least = 76;
    const panel = count * least <= view ? view / count : view / Math.max(1.5, Math.floor(view / least - 0.5) + 0.5);
    // The umbrella turns until the lit panel hangs in the middle: above its person on the map, never under the clock.
    const scroll = turned ?? (lit ? (people.findIndex((p) => p.who === lit) + 0.5) * panel - view / 2 : 0);
    const arch = shape === 'arch';
    const depth = Math.min(18, Math.max(12, panel * 0.17));
    const text = 20 * scale;
    const edge = clock + 8 + 48 + 6 + text + (arch ? 5 + depth : 4);
    const drop = 8;
    const seam = (i) => (rtl ? view - i * panel + scroll : i * panel - scroll);
    const at = (x, y) => view / 2 + (x - view / 2) * (1 - 0.26 * Math.max(0, 1 - y / edge) ** 2);
    const side = (i, down) => {
      const pts = [];
      for (let k = 0; k <= 12; k++) { const y = (down ? k : 12 - k) * edge / 12; pts.push(`L${n(at(seam(i), y))} ${n(y)}`); }
      return pts.join('');
    };
    const shapeOf = (i, low) => {
      const [a, b] = rtl ? [i + 1, i] : [i, i + 1];
      const l = at(seam(a), edge), r = at(seam(b), edge), half = (r - l) / 2, radius = (half * half + depth * depth) / (2 * depth);
      return `M${n(at(seam(a), 0))} -2${side(a, true)}L${n(l)} ${edge + low}A${n(radius)} ${n(radius)} 0 0 ${arch ? 1 : 0} ${n(r)} ${edge + low}L${n(r)} ${edge}${side(b, false)}Z`;
    };
    const first = Math.floor(scroll / panel) - 1, last = first + Math.ceil(view / panel) + 3;
    const coloured = (i) => people[i] && (people[i].who === lit || people[i].state === 'sos');
    const lowOf = (i) => (people[i]?.who === lit && lit ? drop : 0);
    let band = '', colour = '', lines = '';
    for (let i = first; i <= last; i++) {
      band += shapeOf(i, lowOf(i));
      if (people[i]?.state === 'sos') colour += `<path d="${shapeOf(i, lowOf(i))}" fill="var(--sos)" stroke="var(--sos)"/>`;
      else if (people[i] && people[i].who === lit) colour += `<path d="${shapeOf(i, drop)}" fill="var(--sun)" stroke="var(--sun)"/>`;
      if (!coloured(i) && !coloured(i - 1)) lines += `<path d="M${n(at(seam(i), 0))} 0${side(i, true)}"/>`;
    }
    const middle = clock + 8 + 36 + 6;
    const panels = [...people.map((p) => ({ ...p })), ...(invite ? [{ invite: true }] : [])].map((p, i) => {
      const mid = (seam(i) + seam(i + 1)) / 2;
      if (mid < -panel || mid > view + panel) return '';
      const x = at(mid, middle) - panel / 2;
      const cls = `panel${p.who && p.who === lit ? ' lit' : ''}${p.state === 'sos' ? ' sos' : ''}${p.invite ? ' invite' : ''}`;
      return `<div class="${cls}" style="left:${n(x)}px;width:${n(panel)}px;top:${clock + 8 + lowOf(i)}px">${
        p.invite ? `<span class="plus">${icon('plus', { size: 20 })}</span>` : avatar(p.who, { size: 48, state: p.state, canopy: true })
      }<span class="name one">${p.invite ? t('Davet et', 'Invite', 'دعوة') : p.label ?? shortName(p.who, panel - 8)}</span></div>`;
    }).join('');
    const height = edge + depth + drop;
    return `<div class="canopy" style="height:${n(height)}px"><svg width="${view}" height="${n(height)}" viewBox="0 0 ${view} ${n(height)}" stroke-width="2.5" stroke-linejoin="round">
      <path d="${band}" fill="var(--canopy)" stroke="var(--canopy)"/>${colour}
      <g fill="none" stroke="var(--on-canopy)" stroke-opacity=".16" stroke-width="1">${lines}</g></svg>${panels}</div>`;
  }

  /** A person on the map. The lit one is larger and has the yellow ring. */
  function marker(who, { x, y, lit = false, state, size = lit ? 56 : 44 } = {}) {
    const p = family[who], dim = STATES[state]?.dim;
    const ring = state === 'sos' ? 'var(--sos)' : lit ? 'var(--sun)' : 'var(--marker, #fff)';
    return `<div class="marker" style="left:${x}px;top:${y}px;--m:${size}px"><svg viewBox="0 0 44 53" overflow="visible">
      <path d="M22 52.4a1.6 1.6 0 0 1-1.3-.7L14.6 42h14.8l-6.1 9.7a1.6 1.6 0 0 1-1.3.7z" fill="${ring}"/><circle cx="22" cy="22" r="22" fill="${ring}"/>
      <circle cx="22" cy="22" r="${lit ? 18.6 : 19}" fill="${tints[p.tint]}" ${dim ? 'opacity=".5"' : ''}/>
      <text x="22" y="${rtl ? 27.5 : 28}" text-anchor="middle" font-family="Figtree, Plex" font-size="17" font-weight="600" fill="#141E33">${[...name(who)][0]}</text></svg></div>`;
  }

  const statusbar = (time = '14:05', { light = false, colour } = {}) =>
    `<div class="statusbar" style="color:${colour ?? (light ? '#fff' : 'var(--ink)')}"><span class="num">${time}</span><span>${icon('wifiHigh', { fill: true, size: 16 })}${icon('batteryHigh', { fill: true, size: 18 })}</span></div>`;
  const gesture = ({ colour = 'var(--ink)' } = {}) => `<div class="gesture" style="color:${colour}"></div>`;

  const TABS = [
    ['family', 'umbrella', t('Aile', 'Family', 'العائلة')], ['messages', 'chatCircle', t('Mesajlar', 'Messages', 'الرسائل')],
    ['sos'], ['today', 'sun', t('Bugün', 'Today', 'اليوم')], ['menu', 'list', t('Menü', 'Menu', 'القائمة')],
  ];
  const tabs = (on, { unread } = {}) => `<nav class="tabs">${TABS.map(([id, glyph, words]) => id === 'sos'
    ? `<a class="tab sos" data-tap><span class="sosdot${on === 'sos' ? ' on' : ''}">SOS</span></a>`
    : `<a class="tab${on === id ? ' on' : ''}" data-tap><span class="${unread === id ? 'new' : ''}" style="display:grid">${icon(glyph, { fill: on === id })}</span><span class="caption one">${words}</span></a>`).join('')}</nav>`;

  const iconButton = (glyph, { floating = false, colour, size } = {}) =>
    `<a class="iconbtn${floating ? ' floating' : ''}" data-tap${colour ? ` style="color:${colour}"` : ''}>${icon(glyph, { size })}</a>`;
  const round = (glyph, label) => `<a class="round" data-tap><span class="disc">${icon(glyph)}</span><span class="caption">${words('round', label)}</span></a>`;
  const rounds = (...items) => `<div class="rounds${scale > 1.15 ? ` three${items.length === 4 ? ' two' : ''}` : items.length < 4 ? ' few' : ''}">${items.map(([g, w]) => round(g, w)).join('')}</div>`;

  const button = (label, { kind = '', glyph, dense = false, style = '' } = {}) =>
    `<a class="btn ${kind}${dense ? ' dense' : ''}" data-tap style="${style}">${glyph ? icon(glyph, { size: dense ? 20 : 24 }) : ''}<span>${words('button', label)}</span></a>`;
  const chip = (label, { on = false, glyph, who } = {}) =>
    `<a class="chip${on ? ' on' : ''}${who ? ' person' : ''}">${who ? avatar(who, { size: 24 }) : ''}${glyph ? icon(glyph, { size: 20 }) : ''}${words('chip', label)}</a>`;
  const segments = (items, on) => `<div class="segments">${items.map((w, i) => `<a class="${i === on ? 'on' : ''}">${words('segment', w)}</a>`).join('')}</div>`;

  /** `value` and `faces` go below the words when one line is too short, `trail` (a switch, a tick) never does. */
  function row({ title, sub, lead, glyph, value, faces, trail, go, strong = false, colour, subColour, style = '' }) {
    return `<div class="row${glyph ? ' icon-row' : ''}" style="${style}" data-tap>${glyph ? icon(glyph, { style: colour ? `color:${colour}` : '' }) : lead ?? ''}<span class="fits"><span class="texts"><span class="${strong ? 'label' : 'body'}"${colour ? ` style="color:${colour}"` : ''}>${title}</span>${
      sub ? `<span class="caption num" style="color:${subColour ?? 'var(--ink-soft)'}">${sub}</span>` : ''}</span>${value ? `<span class="caption num value">${value}</span>` : ''}${faces ?? ''}</span>${trail ?? ''}${go ? icon('caretRight', { size: 16, cls: 'go' }) : ''}</div>`;
  }
  const hair = (from = 0) => `<div class="hair" style="--from:${from}px"></div>`;
  const group = (rows, { title, footer, from = 60 } = {}) =>
    `<section class="group">${title ? `<h2 class="caption group-title">${title}</h2>` : ''}${rows.join(hair(from))}${footer ? `<p class="caption footer">${footer}</p>` : ''}</section>`;
  const toggle = (on, { locked } = {}) => `<span class="switch${on ? ' on' : ''}${locked ? ' locked' : ''}"></span>`;
  const check = (on) => `<span class="check${on ? ' on' : ''}">${on ? icon('check', { size: 16 }) : ''}</span>`;

  /** What something means, point by point: icon at 20, words at 60. */
  const points = (list) => `<div class="points">${list.map(([glyph, words]) => `<div>${icon(glyph)}<span class="body">${words}</span></div>`).join('')}</div>`;

  /** Two answers of the same weight side by side, "no" first. With large text below each other, then "yes" first. */
  const answers = (no, yes) => `<div class="answers-row${scale > 1.15 ? ' stacked' : ''}">${button(no, { kind: 'quiet' })}${button(yes)}</div>`;

  /** Faces to choose from: up to six from margin to margin, more run off the edge, 12 apart, the chosen ones first. */
  const people = (list, { size = 44 } = {}) => { const all = whole(list, (who) => ({ who, state: 'waiting' })); return `<div class="people${all.length > 6 ? ' run' : ''}">${all.map(({ who, state }) => avatar(who, { size, state })).join('')}</div>`; };

  /** One of several, exactly one is on. */
  const choice = (title, { on = false, sub = '' } = {}) => `<div class="choice" data-tap><span class="radio${on ? ' on' : ''}"></span><span class="texts"><span class="body">${title}</span>${sub ? `<span class="caption soft">${sub}</span>` : ''}</span></div>`;

  /** On a map without the canopy: it fades into the ground under the clock, round buttons float on the line at 20. */
  const mapBar = (trail = '') => `<div class="veil"></div><div class="float" style="inset-inline-start:20px">${iconButton('arrowLeft', { floating: true })}</div>${trail ? `<div class="float" style="inset-inline-end:20px">${trail}</div>` : ''}`;

  /** A page with a back arrow and a large title below it. `end` stands next to the title: the face the page is about. */
  const page = ({ title, sub, end = '', actions = '', body = '', bottom = '', time, lined }) => `${statusbar(time)}<div class="page">
    <div class="bar">${iconButton('arrowLeft')}<span style="flex:1"></span>${actions}</div>
    <div class="scroll">${title ? `<header style="padding:4px 20px 20px${end ? ';display:flex;gap:16px;align-items:center' : ''}"><div style="flex:1;min-width:0"><h1 class="title">${title}</h1>${sub ? `<p class="body soft" style="margin-top:4px">${sub}</p>` : ''}</div>${end}</header>` : ''}${body}</div>
    ${bottom ? `<div class="bottom${lined ? ' lined' : ''}">${bottom}</div>` : ''}</div>${gesture()}`;
  /** A sheet over the page it belongs to, like `FbSheet`: question, content, buttons. */
  const over = (behind, { title, sub, end = '', body = '', actions = '' } = {}) => `${behind}<div class="scrim"></div><section class="sheet modal"><div class="handle"></div>${title ? `<header style="padding:4px 20px 0${end ? ';display:flex;gap:16px;align-items:center' : ''}"><div style="flex:1;min-width:0"><h1 class="title" style="text-wrap:balance">${title}</h1>${sub ? `<p class="body soft" style="margin-top:4px">${sub}</p>` : ''}</div>${end}</header>` : ''}${body}${actions ? `<div class="actions">${actions}</div>` : ''}${gesture()}</section>`;
  /** The first page of a tab. */
  const root = ({ title, actions = '', body = '', tab, time, unread, toast }) => `${statusbar(time)}<div class="page">
    <div class="rootbar${actions ? ' has-actions' : ''}"><h1 class="title grow">${title}</h1>${actions}</div>
    <div class="scroll">${body}</div>${toast ? `<div class="toast-spot"><div class="toast label"><span class="grow" style="font-weight:400">${toast.text}</span>${toast.action ? `<a data-tap>${toast.action}</a>` : ''}</div></div>` : ''}${tabs(tab, { unread })}</div>${gesture()}`;

  const picture = (file, size) => `<img src="/brand/illustrations/${file}${dark ? '-dark' : ''}.svg" width="${size}" height="${size}" alt="">`;
  const mood = (level, { size = 44, lit = false } = {}) => `<img src="/brand/mood/mood-${level}${lit ? '-lit' : dark ? '-dark' : ''}.svg" width="${size}" height="${size}" alt="">`;
  const logo = (file, width) => `<img src="/brand/logo/${file}${dark ? '-dark' : ''}.svg" width="${width}" alt="">`;

  /** A saved view of the map, with people at their real places. See lib/maps.mjs. */
  function map(view, people = [], { shift = [0, 0], track, line = 'var(--sos)' } = {}) {
    const key = `${view}-${dark ? 'dark' : 'light'}-${lang === 'ar' ? 'ar' : 'tr'}`;
    const file = path.join(OUT, 'maps', `${view}.json`);
    const spots = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const [dx, dy] = shift;
    return `<div class="map" style="background-image:url(/out/maps/${key}.png);background-position:${dx}px ${dy}px">${track ? `<svg width="360" height="800" style="position:absolute" fill="none" stroke-linejoin="round" stroke-linecap="round">${[['var(--card)', 8], [line, 4]].map(([c, w]) => `<polyline points="${track.map((id) => (Array.isArray(id) ? id : spots[id] ?? [0, 0]).join(',')).join(' ')}" stroke="${c}" stroke-width="${w}"/>`).join('')}</svg>` : ''}${people.map((p) => {
      const [x, y] = p.at ?? spots[p.spot ?? p.who] ?? [180, 300];
      return marker(p.who, { ...p, x: x + dx, y: y + dy });
    }).join('')}</div>`;
  }

  return { lang, dark, scale, rtl, many, t, name, whole, plus, atMost, icon, avatar, stack, canopy, marker, map, statusbar, gesture, tabs, iconButton, round, rounds, button, chip, segments, row, hair, group, toggle, check, choice, people, points, answers, mapBar, page, over, root, picture, mood, logo, BRAND };
}
