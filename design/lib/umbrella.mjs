// The umbrella of the first minutes: the same geometry as the canopy, hanging lower. When somebody
// moves on it goes up, until it is the canopy of home.
const n = (v) => Math.round(v * 100) / 100;

/** `count` panels across the phone, one lit, with or without a face in them. `{ who, place: true }` keeps a place free for somebody, `kept` for somebody who is invited: then with the letter. */
export function umbrella(k, { count = 3, lit, edge = 380, lean = 0.55, faces = [], size = 72, depth = Math.min(24, (360 / count) * 0.18) } = {}) {
  const w = 360 / count, at = (x, y) => 180 + (x - 180) * (1 - lean * Math.max(0, 1 - y / edge) ** 2);
  const seam = (i) => (k.rtl ? 360 - i * w : i * w);
  const side = (i, down) => Array.from({ length: 25 }, (_, s) => { const y = (down ? s : 24 - s) * edge / 24; return `L${n(at(seam(i), y))} ${n(y)}`; }).join('');
  const shape = (i, low) => {
    const [a, b] = k.rtl ? [i + 1, i] : [i, i + 1], l = at(seam(a), edge), r = at(seam(b), edge), half = (r - l) / 2, rad = (half * half + depth * depth) / (2 * depth);
    return `M${n(at(seam(a), 0))} -2${side(a, true)}L${n(l)} ${edge + low}A${n(rad)} ${n(rad)} 0 0 1 ${n(r)} ${edge + low}L${n(r)} ${edge}${side(b, false)}Z`;
  };
  const all = Array.from({ length: count + 6 }, (_, i) => i - 3);
  const drop = 8, h = edge + drop + 4;
  const face = (who) => who.place ? `<span style="width:${size}px;height:${size}px;border-radius:50%;box-shadow:inset 0 0 0 1.5px color-mix(in srgb, var(--on-canopy) 56%, transparent);display:grid;place-items:center;font:500 ${size * .36}px/1 Figtree;color:color-mix(in srgb, var(--on-canopy) 70%, transparent)">${who.kept ? k.name(who.who)[0] : ''}</span>` : k.avatar(who.who ?? who, { size });
  const people = faces.map((who, i) => who ? `<div style="position:absolute;top:${edge - depth - size - 44 + (i === lit ? drop : 0)}px;left:${n((seam(i) + seam(i + 1)) / 2 - 80)}px;width:160px;display:grid;justify-items:center;color:${i === lit ? 'var(--on-sun)' : 'var(--on-canopy)'}">${face(who)}${who.bare ? '' : `<span class="label" style="margin-top:8px">${k.name(who.who ?? who)}</span>`}</div>` : '').join('');
  return `<div style="position:absolute;z-index:5;inset:0 0 auto;height:${h}px"><svg width="360" height="${h}" viewBox="0 0 360 ${h}" style="position:absolute" stroke-width="2.5" stroke-linejoin="round">
    <path d="${all.map((i) => shape(i, 0)).join('')}" fill="var(--canopy)" stroke="var(--canopy)"/>
    <g fill="none" stroke="var(--on-canopy)" stroke-opacity=".16" stroke-width="1">${all.map((i) => `<path d="M${n(at(seam(i), 0))} 0${side(i, true)}"/>`).join('')}</g>
    ${lit === undefined ? '' : `<path d="${shape(lit, drop)}" fill="var(--sun)" stroke="var(--sun)"/>`}</svg>${people}</div>`;
}

/** The umbrella rolled up: only its edge is left below the clock. */
export function rolledUp() {
  const edge = 40, depth = 12, w = 72, count = 5, r = ((w / 2) ** 2 + depth ** 2) / (2 * depth);
  return `<svg width="360" height="${edge + depth}" style="position:absolute;z-index:30;inset:0 0 auto;overflow:visible;filter:drop-shadow(0 6px 12px var(--shadow))" stroke-width="2.5" stroke-linejoin="round"><path d="M0 -4V${edge + depth}${Array.from({ length: count }, (_, i) => `A${r} ${r} 0 0 1 ${(i + 1) * w} ${edge + depth}`).join('')}V-4Z" fill="var(--canopy)" stroke="var(--canopy)"/></svg>`;
}

/** A plain keyboard, so that one can see what stays visible above it. */
export function keyboard(k, { numbers = false } = {}) {
  const rows = numbers ? ['123', '456', '789', ' 0⌫'] : k.lang === 'tr' ? ['qwertyuıopğü', 'asdfghjklşi', '⇧zxcvbnmöç⌫'] : ['qwertyuiop', 'asdfghjkl', '⇧zxcvbnm⌫'];
  const key = (c) => `<i style="flex:1;height:${numbers ? 46 : 42}px;border-radius:8px;background:${c === ' ' ? 'none' : 'var(--card)'};display:grid;place-items:center;font:500 ${numbers ? 22 : 18}px/1 Figtree">${c}</i>`;
  return `<div class="loose" style="background:var(--line);padding:8px 6px 32px;display:flex;flex-direction:column;gap:${numbers ? 8 : 10}px">${rows.map((r) => `<div style="display:flex;gap:${numbers ? 8 : 5}px">${[...r].map(key).join('')}</div>`).join('')}${numbers ? '' : `<div style="display:flex;gap:5px"><i style="flex:1.6;height:42px"></i><i style="flex:5;height:42px;border-radius:8px;background:var(--card)"></i><i style="flex:1.6;height:42px"></i></div>`}</div>`;
}
