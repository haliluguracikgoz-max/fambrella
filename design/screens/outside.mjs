// Everything a person sees of Fambrella without opening it: widgets, notifications, the health card on the locked phone.
import { css as emergency } from '../lib/emergency.mjs';
import { words } from '../lib/licence-words.mjs';

export const css = `${emergency}
.wall { position: absolute; inset: 0; background: var(--wall); }
.phone { --wall: #D9CFC2; --glass: #E7DFD5; --glyph: #5C5146; --calm: var(--card); --edge: var(--line); }
[data-theme=dark] .phone { --wall: #3B342D; --glass: #4B433B; --glyph: #D5CABD; --calm: var(--canopy); --edge: transparent; }
.wide { position: absolute; left: 16px; width: 328px; }
.wide > svg { position: absolute; left: 0; top: 0; overflow: visible; }
.wide .at { position: absolute; transform: translateX(-50%); text-align: center; }
.pill { display: flex; align-items: center; justify-content: center; gap: 8px; height: 56px; border-radius: 28px; font: 600 15px/20px Figtree, Plex; }
.calm { background: var(--calm); color: var(--ink); box-shadow: inset 0 0 0 1px var(--edge); }
.app { width: 56px; height: 56px; border-radius: 50%; background: var(--glass); color: var(--glyph); display: grid; place-items: center; }
.apps { position: absolute; left: 26px; right: 26px; display: flex; justify-content: space-between; }
.notices { position: relative; list-style: none; margin: 0 12px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; }
.notice { background: var(--card); border-radius: 6px; padding: 14px 16px 14px 12px; display: flex; gap: 12px; align-items: flex-start; }
.notice:first-child { border-start-start-radius: 28px; border-start-end-radius: 28px; } .notice:last-child { border-end-start-radius: 28px; border-end-end-radius: 28px; }
.notice .say { flex: 1; min-width: 0; padding-top: 1px; } .notice .say > * { display: block; }
.notice .head { display: flex !important; gap: 8px; align-items: baseline; } .notice .head b { font: 600 15px/20px Figtree, Plex; } .notice .head i { font: 500 13px/18px Figtree, Plex; color: var(--ink-soft); white-space: nowrap; }
.notice .text { font: 400 15px/20px Figtree, Plex; }
.notice .acts { display: flex !important; gap: 28px; padding-top: 14px; font: 600 15px/20px Figtree, Plex; }
.notice.single { align-items: center; } .notice.single .say { padding-top: 0; } .notice.silent { padding-block: 10px; } .notice.silent b { font-weight: 500 !important; font-size: 13px !important; color: var(--ink-soft); }

.wrow { display: flex; gap: 16px; padding: 20px; background: #CDD4E0; height: 100%; }
.wface { position: relative; width: 192px; height: 192px; border-radius: 50%; overflow: hidden; background: #000; color: #fff; text-align: center; font-family: Figtree, Plex; }
.wface > p { position: absolute; inset-inline: 0; } .wtime { top: 9px; font: 500 13px/18px Figtree; color: #D5DAE5; } .wtitle { top: 36px; font: 600 16px/22px Figtree, Plex; padding: 0 14px; } .wtext { font: 400 14px/20px Figtree, Plex; color: #A3ADC4; padding: 0 28px; }
.wpill { position: absolute; left: 10px; width: 172px; border-radius: 40px; background: #F2F4F9; color: #141E33; display: grid; place-content: center; font: 600 15px/18px Figtree, Plex; }
.wpill.red { background: #FF5C6C; } .wpill.red b { font: 600 18px/22px Figtree; } .wpill.red span { font: 500 13px/16px Figtree, Plex; } .wpill.dark { background: #1B2740; color: #F2F4F9; }

.card-night { position: absolute; inset: 0; background: #0B1220; color: #fff; display: flex; flex-direction: column; }
.fact { padding-top: 20px; } .fact .lab { font: 500 16px/22px Figtree, Plex; color: #A3ADC4; } .fact .big { font: 600 34px/40px Figtree, Plex; letter-spacing: -.8px; } .fact .val { font: 600 19px/26px Figtree, Plex; }
.note { font: 500 22px/28px Figtree, Plex; padding-bottom: 12px; }
.callrow { padding-inline: 20px; gap: 14px; background: none; color: #fff; box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .3); }
.discw { position: absolute; border-radius: 50%; display: grid; place-items: center; align-content: center; gap: 4px; text-align: center; }
`;

const f = (v) => Math.round(v * 100) / 100;

/** The umbrella of the family as on home: seams that lean to the middle, arches with their tips down, one lit panel.
    The seams part the faces and end above the words, so that no word in any language runs into one. */
function umbrella(people, { width = 328, edge, radius = 28, drop = 8, seam = 66 }) {
  const n = people.length, p = width / n, depth = Math.min(18, Math.max(12, p * 0.17)), half = p / 2, r = f((half * half + depth * depth) / (2 * depth));
  const lean = (x, y) => width / 2 + (x - width / 2) * (1 - 0.26 * (Math.max(0, edge - y) / (edge + 24)) ** 2);
  const side = (i, down, to = edge) => Array.from({ length: 13 }, (_, s) => { const y = (down ? s : 12 - s) * to / 12; return `L${f(lean(i * p, y))} ${f(y)}`; }).join('');
  let band = `M0 ${radius}A${radius} ${radius} 0 0 1 ${radius} 0H${width - radius}A${radius} ${radius} 0 0 1 ${width} ${radius}V${edge}`;
  for (let i = n - 1; i >= 0; i--) band += `A${r} ${r} 0 0 0 ${f(i * p)} ${edge}`;
  let seams = '', lit = '';
  people.forEach((one, i) => {
    if (i && !one.lit && !people[i - 1].lit) seams += `<path d="M${f(lean(i * p, 0))} 0${side(i, true, seam)}"/>`;
    if (one.lit) lit += `<path d="M${f(lean(i * p, 0))} 0${side(i, true)}V${edge + drop}A${r} ${r} 0 0 1 ${f((i + 1) * p)} ${edge + drop}V${edge}${side(i + 1, false)}Z" fill="var(--${one.sos ? 'sos' : 'sun'})" stroke="var(--${one.sos ? 'sos' : 'sun'})"/>`;
  });
  return { p, depth, middle: (i, y) => f(lean((i + 0.5) * p, y)), svg: `<svg width="${width}" height="${edge + drop}" stroke-width="2.5" stroke-linejoin="round"><clipPath id="top"><rect x="-2" y="0" width="${width + 4}" height="${edge + 60}" rx="${radius}"/></clipPath>
    <path d="${band}Z" fill="var(--canopy)"/><g clip-path="url(#top)">${lit}</g><g fill="none" stroke="var(--on-canopy)" stroke-opacity=".16" stroke-width="1">${seams}</g></svg>` };
}

/* Two moments of the same day: in the morning everybody is somewhere else, in the evening they are together. */
const moment = (k) => (k.dark
  ? { time: '19:20', people: [{ who: 'mehmet' }, { who: 'zeynep' }, { who: 'can' }, { who: 'nermin' }, { who: 'kemal' }],
      labels: [{ from: 0, count: 5, place: 'Kuzguncuk', since: k.t('Hepiniz birlikte', 'All of you together') }] }
  : { time: '08:32', people: [{ who: 'mehmet' }, { who: 'zeynep' }, { who: 'can', lit: true }, { who: 'nermin', state: 'lowBattery' }, { who: 'kemal' }],
      labels: [{ from: 0, count: 1, place: k.t('Ev', 'Home'), since: k.t('14 sa', '14 hr') }, { from: 1, count: 1, place: k.t('Okul', 'School'), since: k.t('8 dk', '8 min') }, { from: 2, count: 1, place: k.t('Okul', 'School'), since: k.t('az önce', 'just now'), lit: true }, { from: 3, count: 2, place: 'Kuzguncuk', since: k.t('16 sa', '16 hr') }] });

const sosDisc = `<a class="pill" style="flex:none;width:56px;background:var(--sos);color:var(--on-sos);font-weight:700;font-size:14px">SOS</a>`;
const lower = {
  rest: (k) => `<a class="pill calm" style="flex:1">${k.icon('check', { size: 20 })}${k.t('İyiyim', 'I’m OK')}</a>${sosDisc}`,
  // Nobody is signed in: an SOS would reach no one, so the red circle becomes the emergency number.
  out: (k) => `<a class="pill calm" style="flex:1">${k.t('Giriş yap', 'Sign in')}</a><a class="pill" style="flex:none;width:56px;flex-direction:column;gap:1px;background:var(--sos);color:var(--on-sos);font:700 13px/14px Figtree">${k.icon('phone', { size: 20, fill: true })}112</a>`,
  // The app is off on this phone: an SOS still goes out, everything else begins with switching it on.
  off: (k) => `<a class="pill calm" style="flex:1">${words(k.lang)('again')}</a>${sosDisc}`,
  asked: (k) => `<a class="pill" style="flex:1;background:var(--action);color:var(--on-action)">${k.t('İyiyim', 'I’m OK')}</a><a class="pill calm" style="flex:1;color:var(--sos-text)">${k.t('Yardım lazım', 'I need help')}</a>`,
};

/** The umbrella hangs on the wallpaper, the words are in it. People at the same place share one word.
    The words grow to 1.15 at most; after that the widget shows fewer people. */
const wide = (k, { top = 0, left = 16, width = 328, people, labels, row = 'rest', since }) => {
  const u = umbrella(people, { edge: 134, width }), s = Math.min(k.scale, 1.15), tone = (l) => (l.colour === 'sos' ? 'on-sos' : l.lit ? 'on-sun' : 'on-canopy');
  return `<div class="wide" style="top:${top}px;left:${left}px;width:${width}px;height:208px;--s:${s}">${u.svg}
    ${people.map((one, i) => `<span class="at" style="left:${u.middle(i, 58)}px;top:${14 + (one.lit ? 4 : 0)}px">${one.who ? k.avatar(one.who, { size: 48, state: one.state, canopy: true }) : '<span style="display:block;width:48px;height:48px;border-radius:50%;box-shadow:inset 0 0 0 1.5px color-mix(in srgb, var(--on-canopy) 40%, transparent)"></span>'}</span>`).join('')}
    ${labels.map((l) => `<span class="at" style="color:var(--${tone(l)});left:${u.middle(l.from + l.count / 2 - 0.5, 58)}px;top:${70 + (l.lit ? 4 : 0)}px;width:${l.count * u.p}px"><span class="label" style="display:block${l.small ? ';font-size:13px' : ''}">${l.place}</span>${l.since ? `<span class="caption num" style="display:block;${l.warn ? 'color:#FFB964' : `opacity:${l.lit ? 1 : 0.72}`}">${l.since}</span>` : ''}</span>`).join('')}
    ${since ? `<span class="at caption num" style="color:var(--on-canopy);opacity:.72;left:${width / 2}px;top:${f(70 + 20 * s)}px;width:${width}px">${since}</span>` : ''}
    <div style="position:absolute;inset-inline:0;top:152px;display:flex;gap:8px">${lower[row](k)}</div></div>`;
};

const widgets = (k) => {
  const { t } = k, { time, ...now } = moment(k), app = (glyph) => `<span class="app">${k.icon(glyph, { size: 26 })}</span>`;
  return `<div class="wall"></div>${k.statusbar(time)}
    ${wide(k, { top: 72, ...now })}
    <a class="discw" style="left:16px;top:316px;width:152px;height:152px;background:var(--sos);color:var(--on-sos)"><span style="font:700 40px/1 Figtree">SOS</span></a>
    <a class="discw calm" style="left:192px;top:316px;width:152px;height:152px">${k.icon('check', { size: 40 })}<span class="heading">${t('İyiyim', 'I’m OK')}</span></a>
    <div class="apps" style="top:688px">${['phone', 'chatCircle', 'globe', 'camera'].map(app).join('')}</div>${k.gesture()}`;
};

const signedOut = (k) => {
  const { t } = k, app = (glyph) => `<span class="app">${k.icon(glyph, { size: 26 })}</span>`;
  return `<div class="wall"></div>${k.statusbar('08:32')}
    ${wide(k, { top: 72, row: 'out', people: [{}, {}, {}, {}], labels: [{ from: 0, count: 4, place: t('Ailen burada görünür', 'Your family appears here') }] })}
    <a class="discw" style="left:16px;top:316px;width:152px;height:152px;background:var(--sos);color:var(--on-sos)">${k.icon('phone', { size: 44, fill: true })}<span style="font:700 26px/30px Figtree" class="num">112</span></a>
    <a class="discw calm" style="left:192px;top:316px;width:152px;height:152px">${k.icon('signIn', { size: 40 })}<span class="heading">${t('Giriş yap', 'Sign in')}</span></a>
    <div class="apps" style="top:688px">${['phone', 'chatCircle', 'globe', 'camera'].map(app).join('')}</div>${k.gesture()}`;
};

/** The licence is over. The cloth stays, the family is gone from it: nobody may read "all is well" here. */
const off = (k) => {
  const w = words(k.lang), app = (glyph) => `<span class="app">${k.icon(glyph, { size: 26 })}</span>`;
  const cloth = wide(k, { top: 72, row: 'off', people: [{}, {}, {}], labels: [] }).replace(/<span class="at" style="left:[^"]*;top:14px">.*?<\/span><\/span>/g, '')
    .replace('<div style="position:absolute;inset-inline:0;top:152px', `<div style="position:absolute;inset:24px 16px auto;display:grid;justify-items:center;gap:4px;text-align:center;color:var(--on-canopy)">${k.icon('umbrella', { size: 28, style: 'opacity:.72' })}<span class="heading" style="font-size:17px">${w('off')}</span><span class="caption" style="opacity:.72">${w('unseen')}</span></div><div style="position:absolute;inset-inline:0;top:152px`);
  return `<div class="wall"></div>${k.statusbar('08:32')}${cloth}
    <a class="discw" style="left:16px;top:316px;width:152px;height:152px;background:var(--sos);color:var(--on-sos)"><span style="font:700 40px/1 Figtree">SOS</span></a>
    <a class="discw calm" style="left:192px;top:316px;width:152px;height:152px;color:var(--ink-soft)">${k.icon('umbrella', { size: 40 })}<span class="heading">${w('offShort')}</span></a>
    <div class="apps" style="top:688px">${['phone', 'chatCircle', 'globe', 'camera'].map(app).join('')}</div>${k.gesture()}`;
};

/* ---------------------------------------------------------------- notifications on the lock screen */

const badge = (k, size) => `<span style="width:${size}px;height:${size}px;border-radius:50%;background:var(--ink);display:grid;place-items:center;flex:none"><svg width="${size * 0.62}" height="${size * 0.62}" viewBox="0 0 96 96" fill="var(--card)"><path d="M46.2 9V11.5A4 4 0 0 1 44.9 14.5A48 48 0 0 0 29.3 46.3A1.6 1.6 0 0 1 26.8 47.4A18.4 18.4 0 0 0 8.7 45.6A1.6 1.6 0 0 1 6.4 43.9A42 42 0 0 1 45.2 8.1A.9.9 0 0 1 46.2 9ZM48.7 17.2A44.4 44.4 0 0 1 63.1 46.8A1.6 1.6 0 0 1 60.7 48.3A24.7 24.7 0 0 0 35.3 48.3A1.6 1.6 0 0 1 32.9 46.8A44.4 44.4 0 0 1 47.3 17.2A1.1 1.1 0 0 1 48.7 17.2ZM50.8 8.1A42 42 0 0 1 89.6 43.9A1.6 1.6 0 0 1 87.3 45.6A18.4 18.4 0 0 0 69.2 47.4A1.6 1.6 0 0 1 66.7 46.3A48 48 0 0 0 51.1 14.5A4 4 0 0 1 49.8 11.5V9A.9.9 0 0 1 50.8 8.1ZM44.3 48.7A21 21 0 0 1 51.7 48.7A1 1 0 0 1 52.5 49.7V72.5A16.5 16.5 0 0 1 19.5 72.5A4.5 4.5 0 0 1 28.5 72.5A7.5 7.5 0 0 0 43.5 72.5V49.7A1 1 0 0 1 44.3 48.7Z"/></svg></span>`;

const notice = (k, { title, when, text, face, from, actions = [], silent }) => `<li class="notice${silent ? ' silent' : ''}${text ? '' : ' single'}">
  ${from ? `<span style="position:relative;flex:none">${k.avatar(from, { size: 40 })}<span style="position:absolute;right:-4px;bottom:-4px;border-radius:50%;box-shadow:0 0 0 2px var(--card)">${badge(k, 18)}</span></span>` : `<span style="width:40px;display:grid;justify-items:center">${badge(k, silent ? 20 : 28)}</span>`}
  <span class="say"><span class="head"><b class="one">${title}</b>${when ? `<i class="num">${when}</i>` : ''}</span>${text ? `<span class="text">${text}</span>` : ''}${actions.length ? `<span class="acts">${actions.map((a) => `<a>${a}</a>`).join('')}</span>` : ''}</span>
  ${face ? k.avatar(face, { size: 40 }) : ''}</li>`;

const notifications = (k) => {
  const { t } = k;
  return `<div class="wall"></div>${k.statusbar('')}
    <div style="position:relative;padding:56px 28px 24px"><p style="font:500 72px/76px Figtree;letter-spacing:-2px;margin-inline-start:-3px" class="num">09:00</p><p class="body" style="font-weight:500">${t('30 Aralık Çarşamba', 'Wednesday, December 30')}</p></div>
    <ul class="notices">
      ${notice(k, { title: t('Tansiyon ilacı', 'Blood pressure tablet'), when: t('şimdi', 'now'), text: t('1 tablet', '1 tablet'), actions: [t('Aldım', 'Taken'), t('10 dk ertele', 'In 10 min'), t('Atla', 'Skip')] })}
      ${notice(k, { title: t('Nasılsın?', 'How are you?'), when: t('2 dk', '2 min'), text: t('Ayşe soruyor', 'Ayşe is asking'), face: 'ayse', actions: [t('İyiyim', 'I’m OK'), t('Yardım lazım', 'I need help')] })}
      ${notice(k, { title: t('Can okulda', 'Can is at school'), when: t('28 dk', '28 min'), face: 'can' })}
      ${notice(k, { title: 'Bizimkiler', when: t('40 dk', '40 min'), text: t('Zeynep: Anneanne, mantı var mı?', 'Zeynep: Grandma, is there mantı?'), from: 'zeynep' })}
      ${notice(k, { title: t('Konumunu 5 kişi görebilir', '5 people can see where you are'), silent: true })}
    </ul>${k.gesture()}`;
};

/** Said in time: two days before, and once more on the last day. The family is told about somebody else once. */
const night = (k, clock, day, list) => `<div class="wall"></div>${k.statusbar('')}
    <div style="position:relative;padding:56px 28px 24px"><p style="font:500 72px/76px Figtree;letter-spacing:-2px;margin-inline-start:-3px" class="num"><bdi>${clock}</bdi></p><p class="body" style="font-weight:500">${day}</p></div>
    <ul class="notices">${list.map((n) => notice(k, n)).join('')}</ul>${k.gesture()}`;
const soon = (k) => { const w = words(k.lang); return night(k, '10:00', w.day('soonDay'), [{ title: w('soonTitle', { date: 'end' }), when: w.day('now'), text: w('soonText'), actions: [w('look')] }]); };
const last = (k) => {
  const w = words(k.lang);
  return night(k, '10:00', w.day('lastDay'), [{ title: w('lastTitle'), when: w.day('now'), text: w('lastText'), actions: [w('look')] }, { title: k.name('kemal'), when: '09:12', text: w('theirs'), from: 'kemal' }]);
};

/* ---------------------------------------------------------------- the health card on the locked phone */

const healthCard = (k) => {
  const { t } = k;
  const fact = (label, value, cls) => `<div class="fact"><p class="lab">${label}</p><p class="${cls}">${value}</p></div>`;
  const call = (name, relation) => `<a class="btn tall callrow">${k.icon('phone', { size: 28 })}<span style="flex:1;text-align:start">${name}</span><span class="body">${relation}</span></a>`;
  return `<div class="card-night">${k.statusbar('18:20', { colour: '#fff' })}
    <div style="padding:52px 20px 0">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><h1 class="display">${t('Ayşe, 41', 'Ayşe, 41', 'عائشة، 41')}</h1><p class="display ltr">A Rh+</p></div>
      ${fact(t('Alerji', 'Allergy', 'الحساسية'), t('Arı sokması', 'Bee stings', 'لسع النحل'), 'big')}
      ${fact(t('Hastalık', 'Condition', 'المرض'), t('Astım', 'Asthma', 'الربو'), 'big')}
      ${fact(t('İlaçlar', 'Medicines', 'الأدوية'), t('Antibiyotik, Magnezyum', 'Antibiotic, Magnesium', 'مضاد حيوي، مغنيسيوم'), 'val')}
    </div>
    <div class="answers"><p class="note">${t('Spreyim çantamın ön cebinde', 'My inhaler is in my bag, front pocket', 'بخّاخي في الجيب الأمامي لحقيبتي')}</p>${call(k.name('mehmet'), t('Eşi', 'Husband', 'الزوج'))}${call(k.name('selin'), t('Kardeşi', 'Sister', 'الأخت'))}<a class="btn emergency tall">${k.icon('phone', { size: 28 })}${t('Acil çağrı 112', 'Emergency call 112', 'مكالمة طوارئ 112')}</a></div>${k.gesture({ colour: '#fff' })}</div>`;
};

/* The same umbrella in its difficult hours, in the narrowest width: a flat battery, a question, an SOS, old data. */
const states = (k) => {
  const { t } = k, N = { who: 'nermin', state: 'lowBattery' }, M = { who: 'mehmet' }, Z = { who: 'zeynep' }, C = { who: 'can' };
  const at = (from, count, place, since = '', more = {}) => ({ from, count, place, since, ...more });
  const home = t('Ev', 'Home'), work = t('İş', 'Work'), school = t('Okul', 'School'), hours = (n) => t(`${n} sa`, `${n} hr`), low = [t('Pil %9', '9% left'), { warn: true }];
  return `<div class="wall"></div>${[
    { people: [N, M, Z, C], labels: [at(0, 1, home, ...low), at(1, 1, work, hours(4)), at(2, 2, school, hours(5))] },
    { row: 'asked', people: [{ ...M, lit: true }, N, Z, C], labels: [at(0, 1, t('Nasılsın?', 'All well?'), '', { lit: true, small: true }), at(1, 1, home, ...low), at(2, 2, school, hours(5))] },
    { people: [{ ...Z, lit: true, sos: true, state: 'sos' }, { who: 'nermin', state: 'noSignal' }, M, C], labels: [at(0, 1, 'SOS', '14:02', { lit: true, colour: 'sos' }), at(1, 1, t('Sinyal', 'No'), t('yok', 'signal')), at(2, 1, 'Kuzguncuk', hours(4), { small: true }), at(3, 1, 'Spor<br>salonu')] },
    { since: t('12:45 itibarıyla', 'As of 12:45'), people: [N, M, Z, C], labels: [at(0, 1, home), at(1, 1, work), at(2, 2, school)] },
  ].map((m, i) => wide(k, { top: 40 + i * 236, left: 42, width: 276, ...m })).join('')}`;
};

/* ---------------------------------------------------------------- the watch, when the app on the phone is off */

const watch = (k) => {
  const w = words(k.lang), pill = (cls, inside, style) => `<a class="wpill ${cls}" style="${style}">${inside}</a>`;
  const two = ['fr', 'es', 'pt'].includes(k.lang), face = (inside) => `<div class="wface">${inside}</div>`, sos = (style) => pill('red', `<b>SOS</b><span>${w('hold')}</span>`, style);
  return `<div class="wrow">${face(`<p class="wtime num">11:56</p><p class="wtitle"${two ? ' style="top:30px;font-size:15px;line-height:19px;padding:0 40px"' : ''}>${w('off')}</p>${sos(`top:${two ? 74 : 70}px;height:52px`)}${pill('', w('onPhone'), `top:${two ? 132 : 128}px;height:52px`)}`)}
    ${face(`${sos('top:-14px;height:52px')}${pill('', w('onPhone'), 'top:46px;height:52px')}<p class="wtext" style="top:108px">${w('unseen')}</p>`)}
    ${face(`<p class="wtitle" style="top:26px;font-size:14px;display:flex;align-items:center;justify-content:center;gap:6px">${k.icon('umbrella', { size: 18 })}${w('offShort')}</p>${sos('top:54px;height:78px;left:14px;width:164px')}${pill('dark', w('onPhone'), 'top:138px;height:36px;left:33px;width:126px;font-size:13px')}`)}</div>`;
};

const SEVEN = ['tr', 'dark', 'en', 'fr', 'de', 'es', 'pt', 'ar'];
export default {
  widgets: { render: widgets, looks: ['tr', 'dark'] },
  'widgets-signed-out': { render: signedOut },
  'watch-off': { looks: ['tr', 'en', 'fr', 'de', 'es', 'pt', 'ar'], render: watch, width: 640, height: 232 },
  'widgets-off': { looks: SEVEN, render: off },
  'licence-soon': { looks: SEVEN, render: soon },
  'licence-last': { looks: SEVEN, render: last },
  'widgets-states': { render: states, height: 1000 },
  notifications: { render: notifications },
  'health-card': { render: healthCard },
};
