// Slice f-places: places, who comes and goes there, and trips.
// One idea carries it: a person is a disc, a place is a ring. In the list the ring is small, on the map
// it has its real radius, and whoever is there stands inside it.

const SCHOOL = [29.0288, 40.9831], HOME = [29.0252, 40.9806], GYM = [29.0379, 40.9802], GRANNY = [29.0306, 41.0369];

export const views = {
  'p-pick': { center: SCHOOL, zoom: 14.85, padding: { top: 28, bottom: 268, left: 0, right: 0 }, themes: ['light', 'dark'] },
  'p-place': { center: SCHOOL, zoom: 14.9, padding: { top: 28, bottom: 500, left: 0, right: 0 } },
  'p-follow': { center: [29.0317, 40.9839], zoom: 13.95, padding: { top: 76, bottom: 232, left: 0, right: 0 }, themes: ['light', 'dark'] },
  'p-mine': { center: [29.0262, 41.0088], zoom: 11.75, padding: { top: 76, bottom: 264, left: 0, right: 0 } },
  'p-home': { center: HOME, zoom: 14.2, padding: { top: 205, bottom: 442, left: 0, right: 0 } },
};

/** Where a point lies in a view, the same Mercator as the map's own. */
const spot = (view, [lng, lat]) => {
  const { center, zoom, padding: p } = views[view], world = 512 * 2 ** zoom;
  const x = (l) => (l + 180) / 360, y = (l) => (1 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / Math.PI) / 2;
  return [p.left + (360 - p.left - p.right) / 2 + (x(lng) - x(center[0])) * world, p.top + (800 - p.top - p.bottom) / 2 + (y(lat) - y(center[1])) * world];
};
/** Metres as pixels of a view. */
const metres = (view, m) => m / ((40075016.7 * Math.cos((views[view].center[1] * Math.PI) / 180)) / (512 * 2 ** views[view].zoom));

export const css = `
/* Whatever lies inside the ring of a place gets a little brighter, as if somebody had switched on a light there. */
:root { --inside: rgb(255 255 255 / .6); } [data-theme=dark] { --inside: rgb(242 244 249 / .09); }
.over { position: absolute; left: 0; top: 0; z-index: 1; overflow: visible; }
.marker { z-index: 2; }
.sheet.on-map { position: absolute; z-index: 10; inset: auto 0 0; }
.sheet.on-map.fixed { padding-top: 24px; }

/* A place: the ring, with its sign inside. */
.ring { flex: none; border-radius: 50%; display: grid; place-items: center; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink-soft) 50%, transparent); color: var(--ink); }
.ring.on { background: var(--sun); color: var(--on-sun); box-shadow: none; }
.pin { position: absolute; z-index: 3; transform: translate(-50%, -100%); filter: drop-shadow(0 4px 8px var(--shadow)); }
.pin > .ph { position: absolute; left: 0; right: 0; margin: auto; }
.goal { position: absolute; z-index: 2; width: 36px; height: 36px; transform: translate(-50%, -50%); border-radius: 50%; background: var(--card); box-shadow: inset 0 0 0 1.5px var(--ink); display: grid; place-items: center; }

.placerow { display: flex; align-items: center; gap: 12px; padding: 10px 20px; min-height: 64px; }
.placerow .words { flex: 1; min-width: 0; }
.placerow .words > * { display: block; } .placerow > .chip { margin: -4px 0; }

.rings { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 0 20px; }
.firstring { aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; align-content: center; gap: 8px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); }

/* FbSlider */
.slider { position: relative; height: 48px; }
.slider > i, .slider > b { position: absolute; top: 22px; height: 4px; border-radius: 2px; inset-inline-start: 0; }
.slider > i { width: 100%; background: var(--handle); } .slider > b { width: var(--at); background: var(--ink); }
.slider > u { position: absolute; top: 10px; inset-inline-start: calc(var(--at) - 14px); width: 28px; height: 28px; border-radius: 50%; background: var(--card); box-shadow: inset 0 0 0 2px var(--ink); }

/* Who, when they come, when they leave. Words and circles of a column end on the same line. */
.tell { display: grid; grid-template-columns: 1fr calc(56px*var(--s)) calc(68px*var(--s)); align-items: center; padding-inline: 20px; }
.tell > .cell { display: grid; align-items: center; justify-items: end; min-height: 48px; }
.tell .who { display: flex; align-items: center; gap: 12px; min-height: 56px; min-width: 0; }
.tell .who > .words { min-width: 0; } .tell .who > .words > * { display: block; }

.seen { display: flex; align-items: center; gap: 12px; padding: 0 20px; min-height: 28px; } .seen > .body { flex: 1; min-width: 0; }
.entry { display: flex; gap: 12px; padding: 8px 20px; align-items: baseline; } .entry > .what { flex: 1; min-width: 0; }
`;

const ring = (k, glyph, { size = 44, on = false } = {}) => `<span class="ring${on ? ' on' : ''}" style="width:${size}px;height:${size}px">${k.icon(glyph, { size: size > 60 ? 32 : 24 })}</span>`;
const over = (inner) => `<svg class="over" width="360" height="800" viewBox="0 0 360 800" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const area = ([x, y], r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--inside)" stroke="var(--ink)" stroke-width="1.5"/>`;
/** The pin of a place: like a person's marker, with the sign of the place instead of a face. */
const pin = (k, glyph, [x, y], size = 56) => `<div class="pin" style="left:${x}px;top:${y}px;width:${size}px;height:${(size * 53) / 44}px"><svg viewBox="0 0 44 53" width="${size}" style="display:block;overflow:visible">
  <path d="M22 52.4a1.6 1.6 0 0 1-1.3-.7L14.6 42h14.8l-6.1 9.7a1.6 1.6 0 0 1-1.3.7z" fill="var(--sun)"/><circle cx="22" cy="22" r="22" fill="var(--sun)"/><circle cx="22" cy="22" r="18.6" fill="var(--card)"/></svg>${k.icon(glyph, { size: 24, style: `top:${size / 2 - 12}px` })}</div>`;
const goal = (k, glyph, [x, y]) => `<span class="goal" style="left:${x}px;top:${y}px">${k.icon(glyph, { size: 20 })}</span>`;
const way = (points, { rest = false } = {}) => {
  const p = points.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' ');
  return rest ? `<polyline points="${p}" stroke="var(--ink)" stroke-width="3" stroke-dasharray="0 8"/>` : `<polyline points="${p}" stroke="var(--card)" stroke-width="7"/><polyline points="${p}" stroke="var(--ink)" stroke-width="3"/>`;
};

/* ------------------------------------------------------------------ places */

const PLACES = (k) => {
  const { t } = k;
  return [
    ['house', t('Ev', 'Home'), ['ayse']], ['graduationCap', t('Okul', 'School'), ['zeynep', 'can']], ['briefcase', t('İş', 'Work'), ['mehmet']],
    ['mapPin', 'Kuzguncuk', ['nermin', 'kemal']], ['mapPin', 'Spor salonu', []],
  ];
};
const placeRow = (k, glyph, name, { on, trail = '', faces = '', sub } = {}) => `<div class="placerow" data-tap>${ring(k, glyph, { on })}<span class="fits"><span class="words"><span class="body">${name}</span>${sub ? `<span class="caption soft num">${sub}</span>` : ''}</span>${faces}</span>${trail}</div>`;

const list = (k) => k.page({
  title: k.t('Yerler', 'Places'), actions: k.iconButton('plus'),
  body: PLACES(k).map(([glyph, name, who]) => placeRow(k, glyph, name, { faces: who.length ? k.stack(who, { size: 36 }) : '' })).join(k.hair(76)),
});

const listEmpty = (k) => {
  const { t } = k;
  const choice = (glyph, words) => `<a class="firstring" data-tap>${k.icon(glyph, { size: 32 })}<span class="heading">${words}</span></a>`;
  return k.page({
    title: t('Nereyi ekleyelim?', 'Which place should we add?'), sub: t('Biri gelince ya da ayrılınca haber alırsın.', 'You hear when somebody arrives or leaves.'),
    body: `<div class="rings" style="padding-top:72px">${choice('house', t('Ev', 'Home'))}${choice('graduationCap', t('Okul', 'School'))}${choice('briefcase', t('İş', 'Work'))}${choice('mapPin', t('Başka', 'Other'))}</div>`,
  });
};

const pick = (k) => {
  const { t } = k, at = spot('p-pick', SCHOOL), r = metres('p-pick', 150);
  const [x, y] = spot('p-pick', HOME);
  return `${k.map('p-pick')}${over(area(at, r))}${k.marker('ayse', { x, y })}${pin(k, 'graduationCap', at)}${k.statusbar('19:24')}${k.mapBar()}
    <a class="btn outline float" data-tap style="z-index:5;top:auto;inset-inline-end:20px;bottom:284px;min-height:48px;padding-inline:14px 18px;background:var(--float);box-shadow:0 6px 24px var(--shadow)">${k.icon('crosshairSimple', { size: 20 })}<span>${t('Buradayım', 'I’m here')}</span></a>
    <section class="sheet on-map fixed" style="min-height:268px;padding-bottom:36px"><div style="padding:0 20px"><h1 class="title">${t('Okul nerede?', 'Where is the school?')}</h1>
      <p class="body soft num" style="margin-top:4px">${t('150 m çevresi okul sayılır', 'Within 150 m counts as school')}</p>
      <div class="slider" style="--at:17.6%;margin-top:12px"><i></i><b></b><u></u></div>
      <div style="margin-top:16px">${k.button(t('Burası', 'Right here'))}</div></div></section>${k.gesture()}`;
};

const place = (k) => {
  const { t } = k, at = spot('p-place', SCHOOL), r = metres('p-place', 150);
  const line = (who, come, leave, why) => `<div class="tell"><span class="who">${k.avatar(who, { size: 44, state: why ? 'waiting' : undefined })}<span class="words"><span class="body${why ? ' soft' : ''}">${k.name(who)}</span></span></span>${
    why ? `<span class="caption soft" style="grid-column:2/4;text-align:end">${why}</span>` : `<span class="cell">${k.check(come)}</span><span class="cell">${k.check(leave)}</span>`}</div>`;
  return `${k.map('p-place')}${over(area(at, r))}${k.marker('zeynep', { x: at[0] - 24, y: at[1] + 18 })}${k.marker('can', { x: at[0] + 24, y: at[1] + 18 })}${k.statusbar('11:20')}${k.mapBar(k.iconButton('pencilSimple', { floating: true }))}
    <section class="sheet on-map" style="height:${k.scale > 1.15 ? 556 : 512}px"><div class="handle"></div>
      <header style="padding:4px 20px 0;display:flex;align-items:flex-start;gap:12px"><span style="flex:1;min-width:0"><h1 class="title">${t('Okul', 'School')}</h1><p class="body soft">${t('Zeynep ve Can burada', 'Zeynep and Can are here')}</p></span>${k.button(t('Yola çık', 'Set off'), { kind: 'outline', dense: true, style: 'margin-top:8px' })}</header>
      <div class="tell" style="margin-top:20px"><h2 class="heading">${t('Haber ver', 'Tell me')}</h2><span class="caption soft end">${t('Gelince', 'Arrives')}</span><span class="caption soft end">${t('Ayrılınca', 'Leaves')}</span></div>
      <div style="padding-top:4px">${[line('mehmet', false, false), line('zeynep', true, true), line('can', true, true), line('nermin', false, false), line('kemal', false, false, t('Yaklaşık konum', 'Approximate location'))].join(k.hair(76))}</div>
      <div class="seen" style="margin-top:12px"><span class="body soft">${t('Mehmet gelişini ve ayrılışını haber alıyor', 'Mehmet is told when you come and go')}</span></div>
    </section>${k.gesture()}`;
};

/* ------------------------------------------------------------------- trips */

const tripStart = (k) => {
  const { t } = k;
  const follower = (who, on) => k.avatar(who, { size: 52, state: on ? 'seen' : 'waiting' });
  return k.page({
    time: '18:28', title: t('Nereye?', 'Where to?'),
    body: `${[placeRow(k, 'mapPin', 'Kuzguncuk', { on: true, trail: k.chip(t('18:55 gibi', 'around 18:55')) }), placeRow(k, 'mapPin', 'Spor salonu'), placeRow(k, 'briefcase', t('İş', 'Work')), placeRow(k, 'mapTrifold', t('Haritadan seç', 'Choose on the map'))].join(k.hair(76))}
      <h2 class="heading" style="padding:28px 20px 12px">${t('Seni kim görsün?', 'Who may see you?')}</h2>
      <div class="people">${follower('mehmet', true)}${follower('nermin', true)}${follower('kemal')}${follower('zeynep')}${follower('can')}</div>
      <p class="caption soft" style="padding:12px 20px 0">${t('Varana kadar, sonra kendiliğinden biter', 'Until you arrive, then it ends by itself')}</p>`,
    bottom: k.button(t('Yola çık', 'Set off')),
  });
};

const tripMine = (k) => {
  const { t } = k, from = spot('p-mine', HOME), to = spot('p-mine', GRANNY), me = [171, 385];
  const gone = [from, [184, 490], [205, 484], [217, 470], [220, 442], [214, 431], [197, 425], [175, 415], [173, 398], me];
  return `${k.map('p-mine')}${over(way([me, to], { rest: true }) + way(gone))}${goal(k, 'mapPin', to)}${k.marker('ayse', { x: me[0], y: me[1], lit: true })}${k.statusbar('18:35')}${k.mapBar()}
    <section class="sheet on-map fixed" style="min-height:264px;padding-bottom:36px"><header style="padding:0 20px"><h1 class="title">${t('Yaklaşık 20 dk', 'About 20 min')}</h1><p class="body soft num">${t('Kuzguncuk, 18:55 gibi · 6 km kaldı', 'Kuzguncuk, around 18:55 · 6 km to go')}</p></header>
      <div class="seen" style="margin-top:20px"><span class="body">${t('Nermin ve Mehmet seni görüyor', 'Nermin and Mehmet see you')}</span>${k.stack(['nermin', 'mehmet'], { behind: 'var(--card)' })}</div>
      <div style="padding:24px 20px 0">${k.button(t('Yolculuğu bitir', 'End the trip'), { kind: 'outline' })}</div></section>${k.gesture()}`;
};

/** 15 minutes too late, and it asks me. The yellow carries only the question and ends in the arch of the big panel; the answers
    stand below it on the sheet, because on yellow a red button glares and in the dark a white one disappears. */
const tripMineLate = (k) => {
  const { t } = k, up = 96, to = spot('p-mine', GRANNY).map((v, i) => v - (i ? up - 40 : 0)), me = [176, 236];
  return `${k.map('p-mine', [], { shift: [0, 40 - up] })}${over(way([me, to], { rest: true }))}${goal(k, 'mapPin', to)}${k.marker('ayse', { x: me[0], y: me[1], lit: true })}${k.statusbar('19:10')}${k.mapBar()}
    <section class="sheet on-map fixed" style="min-height:396px;padding:0 0 28px">
      <header style="position:relative;border-radius:inherit;background:var(--sun);color:var(--on-sun);padding:24px 20px 36px"><h1 class="title">${t('İyi misin?', 'Are you OK?')}</h1><p class="body num">${t('18:55 gibi bekleniyordun', 'You were expected around 18:55')}</p>
        <svg style="position:absolute;inset-inline:0;bottom:-1px;display:block" width="360" height="17" viewBox="0 0 360 17" preserveAspectRatio="none"><path d="M0 17Q180 -15 360 17Z" fill="var(--card)"/></svg></header>
      <div style="padding:12px 20px 0;display:grid;gap:12px">${k.button(t('İyiyim', 'I’m OK'))}${k.button(t('Yardım lazım', 'I need help'), { kind: 'emergency' })}</div>
      <div class="seen" style="margin-top:20px"><span class="body">${t('Nermin ve Mehmet seni görüyor', 'Nermin and Mehmet see you')}</span>${k.stack(['nermin', 'mehmet'], { behind: 'var(--card)' })}</div>
      <div style="padding:8px 20px 0">${k.button(t('Yolculuğu bitir', 'End the trip'), { kind: 'quiet' })}</div></section>${k.gesture()}`;
};

// From the gym over the bridge and through Bahariye, traced on the map.
const WALK = [[338, 398], [302, 346], [287, 326], [285, 312], [288, 296], [284, 262], [284, 238], [263, 238], [268, 189], [240, 186], [226, 188], [216, 203], [213, 250], [210, 302], [194, 313], [184, 311]].map(([x, y]) => [x, y + 38.8]);
const tripMap = (k, late) => {
  // The higher sheet of the late trip pushes everything up, as the camera does in the app.
  const up = late ? 40 : 0, to = [27, 433 - up], gone = (late ? WALK.slice(0, 13) : WALK).map(([x, y]) => [x, y - up]), now = gone.at(-1);
  return `${k.map('p-follow', [], { shift: [0, -up] })}${over(way([now, to], { rest: true }) + way(gone))}${goal(k, 'house', to)}${k.marker('zeynep', { x: now[0], y: now[1], lit: true, state: late ? 'late' : undefined })}`;
};

const tripFollow = (k) => {
  const { t } = k;
  return `${tripMap(k)}${k.statusbar('18:16')}${k.mapBar()}
    <section class="sheet on-map fixed" style="min-height:232px;padding-bottom:36px"><header style="padding:0 20px"><h1 class="title">${t('Zeynep 18:25 gibi evde', 'Zeynep home around 18:25')}</h1><p class="body soft num">${t('900 m kaldı · 1 dk önce', '900 m to go · 1 min ago')}</p></header>
      <div class="two" style="padding:24px 20px 0">${k.button(t('Mesaj', 'Message'), { kind: 'outline', glyph: 'chatCircle' })}${k.button(t('Ara', 'Call'), { kind: 'outline', glyph: 'phone' })}</div></section>${k.gesture()}`;
};

const tripLate = (k) => {
  const { t } = k;
  return `${tripMap(k, true)}${k.statusbar('18:52')}${k.mapBar()}
    <section class="sheet on-map fixed" style="min-height:352px;padding-bottom:36px"><header style="padding:0 20px"><h1 class="title">${t('Zeynep yanıt vermiyor', 'Zeynep is not answering')}</h1><p class="body soft num">${t('25 dk gecikti · Konum 2 dk önce', '25 min late · Position 2 min ago')}</p></header>
      <div class="two" style="padding:24px 20px 0">${k.button(t('Ara', 'Call'), { glyph: 'phone' })}${k.button(t('Siren', 'Siren'), { kind: 'outline', glyph: 'siren' })}</div>
      <div style="padding-top:12px">${k.row({ glyph: 'navigationArrow', title: t('Yanına git', 'Go there'), value: '700 m' })}${k.hair(60)}${k.row({ glyph: 'check', title: t('Konuştum, iyi', 'We talked, all is well') })}</div>
      <p class="caption soft num" style="padding:12px 20px 0">${t('Yanıt gelmezse 19:00 olunca bütün aile haber alır', 'Without an answer, the whole family is told at 19:00')}</p></section>${k.gesture()}`;
};

const tripBanner = (k) => {
  const { t } = k, home = spot('p-home', HOME), her = spot('p-home', [29.0304, 40.9803]);
  return `${k.map('p-home')}${k.marker('zeynep', { x: her[0], y: her[1] })}${k.marker('can', { x: home[0], y: home[1], lit: true })}
    ${k.canopy(['mehmet', 'zeynep', 'can', 'nermin', 'kemal', 'ayse'].map((who) => ({ who })), { lit: 'can' })}${k.statusbar('18:18', { light: true })}
    <a class="float" data-tap style="top:148px;inset-inline:12px;min-height:56px;padding-block:10px;border-radius:20px;background:var(--card);box-shadow:0 6px 24px var(--shadow);display:flex;align-items:center;gap:12px;padding-inline:12px 16px">${k.avatar('zeynep', { size: 36 })}<span class="label num" style="flex:1">${t('Zeynep 18:25 gibi evde', 'Zeynep home around 18:25')}</span>${k.icon('caretRight', { size: 16, cls: 'soft' })}</a>
    <div style="flex:1"></div><section class="sheet on-map" style="position:relative;height:358px"><div class="handle"></div><header style="padding:4px 20px 0"><h1 class="title">${t('Can evde', 'Can is at home')}</h1><p class="body soft num">${t('2 saattir · Pil %52', 'For 2 hr · Battery 52%')}</p></header>
      <div style="padding:24px 20px 0">${k.rounds(['handWaving', t('Nasılsın?', 'How are you?')], ['chatCircle', t('Mesaj', 'Message')], ['phone', t('Ara', 'Call')], ['navigationArrow', t('Yol tarifi', 'Directions')], ['siren', t('Siren', 'Siren')])}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:24px;padding:0 20px"><h2 class="heading">${t('Bugün', 'Today')}</h2>${k.icon('caretRight', { size: 16, cls: 'soft', style: 'margin-inline-end:-4px' })}</div>
      <div style="padding-top:4px">${[['16:20', t('Ev', 'Home')], ['16:08', t('Yürüyerek 900 m', 'On foot, 900 m'), t('12 dk', '12 min')], ['15:26', t('Evden 900 m', '900 m from home'), t('42 dk', '42 min')]].map(([when, what, long], i) => `<div class="entry${i === 1 ? ' soft' : ''}"><span class="body num soft when">${when}</span><span class="body what">${what}</span>${long ? `<span class="caption num soft">${long}</span>` : ''}</div>`).join('')}</div></section>${k.tabs('family')}${k.gesture()}`;
};

export default {
  list: { render: list },
  'list-empty': { render: listEmpty },
  pick: { looks: ['tr', 'dark'], render: pick },
  place: { looks: ['tr', 'big'], render: place },
  'trip-start': { render: tripStart },
  'trip-mine': { render: tripMine },
  'trip-mine-late': { looks: ['tr', 'en', 'big'], render: tripMineLate },
  'trip-follow': { looks: ['tr', 'dark'], render: tripFollow },
  'trip-late': { render: tripLate },
  'trip-banner': { render: tripBanner },
};
