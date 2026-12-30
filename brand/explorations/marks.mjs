// The constructions that were compared before the mark was chosen, and the construction of the mark
// itself. Every drawing lives on a grid of 96 units and is a function (ink, sun, ground) => SVG.
import { canopy, handle, shape, arc, line, bow, inset, num, add, sub, mul, len, unit } from './geometry.mjs';

const rad = (deg) => (deg * Math.PI) / 180;
const filled = (d, colour) => `<path fill="${colour}" d="${d}"/>`;

/** Front view: ribs run like meridians, the handle is a plain hook. */
function front({ lit, stem, ...shapeOf }) {
  const panels = canopy({ cx: 48, seam: 3, tip: 1.4, rise: 0.2, ...shapeOf });
  const hook = handle({ cx: 48, width: 8, radius: 10, ...stem });
  return (ink, sun) => panels.map((d, i) => filled(d, i === lit ? sun : ink)).join('') + filled(hook, ink);
}

/** Three-quarter view: a globe with ribs, leaned over and turned towards the viewer. */
function threeQuarter({ R = 40, cx = 44, cy = 46, roll, pitch, rim = 82, ribs = 8, phase, rise = 7, lit, seam = 2.6 }) {
  const [cr, sr, cp, sp] = [Math.cos(rad(roll)), Math.sin(rad(roll)), Math.cos(rad(pitch)), Math.sin(rad(pitch))];
  const project = (colatitude, longitude) => {
    const x = Math.sin(rad(colatitude)) * Math.sin(rad(longitude));
    const y0 = -Math.cos(rad(colatitude)), z0 = Math.sin(rad(colatitude)) * Math.cos(rad(longitude));
    let X = x, Y = y0 * cp + z0 * sp;
    const z = -y0 * sp + z0 * cp;
    if (z < 0) { const l = Math.hypot(X, Y); X /= l; Y /= l; } // behind the horizon: stays on the outline
    return [cx + R * (X * cr - Y * sr), cy + R * (X * sr + Y * cr), z];
  };
  const steps = Array.from({ length: 26 }, (_, i) => i / 25);
  const panels = Array.from({ length: ribs }, (_, i) => {
    const from = phase + (i * 360) / ribs, to = from + 360 / ribs;
    const points = [
      ...steps.map((t) => project(rim * t, to)),
      ...steps.map((t) => project(rim - rise * (1 - (2 * t - 1) ** 2), to - (to - from) * t)),
      ...steps.map((t) => project(rim * (1 - t), from)),
    ];
    return { lit: i === lit, seen: points.filter((p) => p[2] > 0).length / points.length, d: `M${points.map((p) => `${num(p[0])} ${num(p[1])}`).join('L')}Z` };
  }).filter((p) => p.seen > 0.02).sort((a, b) => a.seen - b.seen);
  const axis = unit([-cp * sr, cp * cr]);
  const turn = (Math.atan2(axis[1], axis[0]) * 180) / Math.PI - 90;
  const hook = handle({ cx: 0, from: 0, bottom: 42, width: 7.5, radius: 8 });
  return (ink, sun, ground) => `<g transform="translate(${cx} ${cy}) rotate(${num(turn)})">${filled(hook, ink)}</g>${panels
    .map((p) => `<path fill="${p.lit ? sun : ink}" stroke="${ground}" stroke-width="${seam}" stroke-linejoin="round" d="${p.d}"/>`).join('')}`;
}

/** Top view: the open umbrella as a disc cut into equal panels. */
function fromAbove({ ribs, R = 44, inner, seam = 3.4, tip = 1.8, hub, lit }) {
  const c = [48, 48];
  const at = (deg) => [c[0] + R * Math.cos(rad(deg)), c[1] + R * Math.sin(rad(deg))];
  const panels = Array.from({ length: ribs }, (_, i) => {
    const a = -90 + (i * 360) / ribs, b = a + 360 / ribs, p = at(a), q = at(b);
    const rise = len(sub(mul(add(p, q), 0.5), c)) - inner * R, mid = rad((a + b) / 2);
    return shape([inset(line(c, p), seam / 2), bow(p, q, -rise), inset(line(q, c), seam / 2)], [[c[0] + seam * Math.cos(mid), c[1] + seam * Math.sin(mid)], p, q], [1, tip, tip]);
  });
  return (ink, sun, ground) => panels.map((d, i) => filled(d, i === lit ? sun : ink)).join('')
    + `<circle cx="48" cy="48" r="${hub + seam}" fill="${ground}"/><circle cx="48" cy="48" r="${hub}" fill="${ink}"/>`;
}

/** The canopy is the head of a map pin. */
function pin() {
  const panels = canopy({ cx: 48, rim: 44, half: 36, height: 36, tips: [-36, -18, 0, 18, 36], rise: 0.2, seam: 3, tip: 1.4 });
  const body = 'M81 48.5C78 63 62 74 50.2 90.6A2.7 2.7 0 0 1 45.8 90.6C34 74 18 63 15 48.5C24 43 30 45 33 49C37 43 45 43 48 49C51 43 59 43 63 49C66 45 72 43 81 48.5Z';
  return (ink, sun) => panels.map((d, i) => filled(d, i === 2 ? sun : ink)).join('') + filled(body, ink);
}

/** The canopy is the shoulders of a person. */
function person() {
  const panels = canopy({ cx: 48, rim: 60, half: 38, height: 33, tips: [-38, -12.7, 12.7, 38], rise: 0.24, seam: 0.01, tip: 1.6, taper: true });
  const hook = handle({ cx: 48, from: 54, bottom: 92, width: 8, radius: 8.5 });
  return (ink, sun) => `<g stroke="${ink}" stroke-width="0.7">${panels.map((d) => filled(d, ink)).join('')}</g><circle cx="48" cy="13.5" r="10.5" fill="${sun}"/>${filled(hook, ink)}`;
}

/**
 * The chosen construction. One circle (cx, cy, R) holds the canopy and touches the hook. The two seams
 * are arcs of equal circles that meet in the joint below the crown and run up from there as one.
 */
export function finalMark(changes = {}) {
  const c = { cx: 48, cy: 50, R: 42, rimY: 47, inner: 17, innerY: 51.6, joint: 6.2, rise: 0.2, seam: 3.6, tip: 1.6, crown: 0.9, bend: 4, peak: 1.1, w: 9, hook: 12, stemR: 1, ...changes };
  const { cx, cy, R } = c, s = c.seam / 2, top = cy - R;
  const half = Math.sqrt(R * R - (c.rimY - cy) ** 2);
  const [TL, TR] = [[cx - half, c.rimY], [cx + half, c.rimY]];
  const [IL, IR] = [[cx - c.inner, c.innerY], [cx + c.inner, c.innerY]];
  const J = [cx, top + c.joint];
  // the seam circles pass through the joint and through an inner tip, with their centres on the line y = cy
  const yt = IR[1] - cy, yj = J[1] - cy;
  const off = (c.inner ** 2 + yt * yt - yj * yj) / (2 * c.inner), r = Math.hypot(off, yj);
  const seamR = (sweep) => arc(cx + off, cy, r, sweep), seamL = (sweep) => arc(cx - off, cy, r, sweep), outline = arc(cx, cy, R, 1);
  const scallop = (p, q) => bow(p, q, -c.rise * len(sub(p, q)));
  const crown = (d, down) => (down ? line([cx + d, 0], [cx + d, 9]) : line([cx + d, 9], [cx + d, 0]));
  const left = shape([crown(-s, true), inset(seamL(0), s), scallop(IL, TL), outline], [[cx - s, top], [cx - s, J[1]], IL, TL], [c.crown, c.bend, c.tip, c.tip]);
  const right = shape([outline, scallop(TR, IR), inset(seamR(0), s), crown(s, false)], [[cx + s, top], TR, IR, [cx + s, J[1]]], [c.crown, c.tip, c.tip, c.bend]);
  const middle = scallop(IR, IL);
  const centre = shape([inset(seamR(1), s), middle, inset(seamL(1), s)], [[cx, J[1] + c.seam], IR, IL], [c.peak, c.tip, c.tip]);
  // the handle: its top runs parallel to the middle scallop, its hook touches the large circle
  const h = c.w / 2, ro = c.hook + h, ri = c.hook - h, hx = cx - c.hook;
  const hy = cy + Math.sqrt((R - ro) ** 2 - c.hook ** 2), y = middle.c[1] - middle.r + c.seam;
  const stem = shape([
    { ...inset(middle, -c.seam), sweep: 1 }, line([cx + h, 0], [cx + h, 9]), arc(hx, hy, ro, 1), arc(hx - c.hook, hy, h, 1), arc(hx, hy, ri, 0), line([cx - h, 9], [cx - h, 0]),
  ], [[cx - h, y], [cx + h, y], [cx + h, hy], [hx - ro, hy], [hx - ri, hy], [cx - h, hy]], [c.stemR, c.stemR, 0, 0, 0, 0]);
  const draw = (ink, sun) => filled(left, ink) + filled(centre, ink) + filled(right, sun) + filled(stem, ink);
  const circles = [[cx, cy, R], [cx + off, cy, r], [cx - off, cy, r], [hx, hy, ro], [hx, hy, ri], ...[middle, scallop(IL, TL), scallop(TR, IR)].map((a) => [...a.c, a.r])];
  return { draw, circles, paths: { left, centre, right, handle: stem } };
}

/** The numbers of the small cut: gaps of 6, a handle of 12, everything else follows. */
export const SMALL = { w: 12, seam: 6, joint: 8.4, R: 45, cy: 49, rimY: 46.5, inner: 18, innerY: 50.6, tip: 1.4, peak: 1, crown: 0.8, bend: 3, stemR: 0.8 };

export const marks = [
  {
    name: 'Front view, five panels', verdict: 'The classic. Too many seams: at 16 px the panels turn into texture and the lit one gets lost.', size: 0.86,
    draw: front({ rim: 44, half: 42, height: 35, tips: [-42, -29, -10.5, 10.5, 29, 42], seam: 2.8, drop: (x) => 7 * (1 - (x / 42) ** 2), lit: 3, stem: { from: 42, bottom: 89 } }),
  },
  {
    name: 'Three-quarter view', verdict: 'Lively when large. Small, the far panels become slivers and the leaning handle goes soft on the pixel grid.', size: 0.86,
    draw: threeQuarter({ roll: -24, pitch: 28, phase: -22.5, lit: 1 }),
  },
  {
    name: 'Top view, segmented disc', verdict: 'Compact, but it reads as a wheel or a pie chart first, and comes close to a logo known from films.', size: 0.8,
    draw: fromAbove({ ribs: 8, inner: 0.86, hub: 4, lit: 1 }),
  },
  {
    name: 'Canopy as a map pin', verdict: 'Two ideas in one shape. The result is an acorn, and says neither umbrella nor place.', size: 0.84,
    draw: pin(),
  },
  {
    name: 'Canopy as a person', verdict: 'The lit part is no longer a panel of the umbrella, so the family is gone. At 24 px it is a bell.', size: 0.84,
    draw: person(),
  },
  {
    name: 'Front view, three panels', verdict: 'Chosen. Three large shapes stay apart at every size and the lit panel is unmistakable.', size: 0.86,
    draw: finalMark().draw, small: finalMark(SMALL).draw,
  },
];
