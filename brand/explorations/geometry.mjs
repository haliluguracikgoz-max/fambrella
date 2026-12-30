// Exact geometry for the exploration drawings: closed shapes made only of circular arcs and
// straight lines, with parallel seams (offset arcs stay arcs) and true corner fillets.
// Screen coordinates, y points down. Shapes run clockwise, so the inside is on the right hand.

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]);
const unit = (a) => mul(a, 1 / len(a));

/** Arc of the circle (cx, cy, r). sweep 1 runs clockwise on screen, 0 counter-clockwise. */
export const arc = (cx, cy, r, sweep) => ({ kind: 'arc', c: [cx, cy], r, sweep });
export const line = (p, q) => ({ kind: 'line', p, d: unit(sub(q, p)) });

/** Arc from p to q that leaves the straight chord by `rise` towards the left hand of travel. */
export function bow(p, q, rise) {
  const half = len(sub(q, p)) / 2;
  const g = Math.abs(rise);
  const r = (half * half + g * g) / (2 * g);
  const d = unit(sub(q, p));
  const leftHand = [d[1], -d[0]];
  const side = Math.sign(rise);
  const mid = mul(add(p, q), 0.5);
  const c = add(mid, mul(leftHand, side * (g - r)));
  return arc(c[0], c[1], r, side > 0 ? 1 : 0);
}

/** Moves an edge into the shape by d (negative: outwards). */
export function inset(e, d) {
  if (d === 0) return e;
  if (e.kind === 'arc') return { ...e, r: e.r - (e.sweep ? d : -d) };
  return { ...e, p: add(e.p, mul([-e.d[1], e.d[0]], d)) };
}

function meet(a, b, near) {
  const pts = [];
  if (a.kind === 'line' && b.kind === 'line') {
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    const w = sub(b.p, a.p);
    pts.push(add(a.p, mul(a.d, (w[0] * b.d[1] - w[1] * b.d[0]) / den)));
  } else if (a.kind === 'arc' && b.kind === 'arc') {
    const v = sub(b.c, a.c);
    const D = len(v);
    const x = (D * D + a.r * a.r - b.r * b.r) / (2 * D);
    const h2 = a.r * a.r - x * x;
    const h = Math.sqrt(Math.max(0, h2));
    const u = unit(v);
    const base = add(a.c, mul(u, x));
    pts.push(add(base, mul([-u[1], u[0]], h)), add(base, mul([u[1], -u[0]], h)));
  } else {
    const [l, c] = a.kind === 'line' ? [a, b] : [b, a];
    const w = sub(c.c, l.p);
    const t = w[0] * l.d[0] + w[1] * l.d[1];
    const foot = add(l.p, mul(l.d, t));
    const dist = len(sub(c.c, foot));
    const h = Math.sqrt(Math.max(0, c.r * c.r - dist * dist));
    pts.push(add(foot, mul(l.d, h)), add(foot, mul(l.d, -h)));
  }
  return pts.sort((p, q) => len(sub(p, near)) - len(sub(q, near)))[0];
}

const tangent = (e, p) => {
  if (e.kind === 'line') return e.d;
  const r = unit(sub(p, e.c));
  return e.sweep ? [-r[1], r[0]] : [r[1], -r[0]];
};
const touch = (e, f) =>
  e.kind === 'arc'
    ? add(e.c, mul(unit(sub(f, e.c)), e.r))
    : add(e.p, mul(e.d, (f[0] - e.p[0]) * e.d[0] + (f[1] - e.p[1]) * e.d[1]));

export const num = (v, digits = 2) => {
  const s = v.toFixed(digits).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};
const pt = (p) => `${num(p[0])} ${num(p[1])}`;

function segment(e, from, to) {
  if (e.kind === 'line') return `L${pt(to)}`;
  const a0 = Math.atan2(from[1] - e.c[1], from[0] - e.c[0]);
  const a1 = Math.atan2(to[1] - e.c[1], to[0] - e.c[0]);
  let turn = e.sweep ? a1 - a0 : a0 - a1;
  while (turn < 0) turn += 2 * Math.PI;
  return `A${num(e.r)} ${num(e.r)} 0 ${turn > Math.PI ? 1 : 0} ${e.sweep} ${pt(to)}`;
}

/**
 * corners[i] is the rough position where edges[i-1] meets edges[i]; radii[i] its fillet.
 * Returns SVG path data built from M, L, A and Z only.
 */
export function shape(edges, corners, radii = 0) {
  const n = edges.length;
  const nodes = corners.map((hint, i) => {
    const a = edges[(i + n - 1) % n];
    const b = edges[i];
    const v = meet(a, b, hint);
    const rho = Array.isArray(radii) ? radii[i] : radii;
    if (!rho) return { in: v, out: v };
    const ta = tangent(a, v);
    const tb = tangent(b, v);
    const convex = ta[0] * tb[1] - ta[1] * tb[0] > 0;
    const k = convex ? rho : -rho;
    const f = meet(inset(a, k), inset(b, k), v);
    return { in: touch(a, f), out: touch(b, f), rho, sweep: convex ? 1 : 0 };
  });
  let d = `M${pt(nodes[0].out)}`;
  for (let i = 0; i < n; i++) {
    const next = nodes[(i + 1) % n];
    d += segment(edges[i], nodes[i].out, next.in);
    if (next.rho) d += `A${num(next.rho)} ${num(next.rho)} 0 0 ${next.sweep} ${pt(next.out)}`;
  }
  return d + 'Z';
}

/**
 * Umbrella canopy seen from the front. All seams and the outline are circles through the same two
 * points, the apex and its mirror image below, the way meridians run on a globe.
 *   half: half width at the rim, height: apex above the rim, tips: rim position of every rib,
 *   rise: height of a scallop as a share of its width, drop(x): how far a tip hangs below the rim.
 */
export function canopy({ cx, rim, half, height, tips, rise = 0.2, seam = 3, tip = 1.4, top = 0.8, drop = () => 0, taper = false }) {
  const k = (half * half - height * height) / (2 * height);
  const R = height + k;
  const apex = [cx, rim - height];
  const at = (x) => [cx + x, rim + drop(x)];
  const rib = (x, down, rightEdge) => {
    if (Math.abs(x) < 1e-6) {
      const a = apex, b = [cx, rim];
      return down ? line(a, b) : line(b, a);
    }
    const y = drop(x) - k;
    const c = (x * x + y * y - R * R) / (2 * x);
    const outward = x > 0;
    return arc(cx + c, rim + k, Math.hypot(c, R), down === outward ? 1 : 0);
  };
  const panels = [];
  for (let i = 0; i + 1 < tips.length; i++) {
    const [a, b] = [tips[i], tips[i + 1]];
    const outerA = i === 0, outerB = i + 2 === tips.length;
    let right, left;
    if (taper) {
      right = rib(outerB ? b : b - seam / 2, true);
      left = rib(outerA ? a : a + seam / 2, false);
    } else {
      right = inset(rib(b, true), outerB ? 0 : seam / 2);
      left = inset(rib(a, false), outerA ? 0 : seam / 2);
    }
    const pa = at(a), pb = at(b);
    const edge = bow(pb, pa, -rise * len(sub(pb, pa)));
    const topHint = taper ? apex : [apex[0] + (outerA ? -seam : outerB ? seam : Math.sign(a + b) * seam * 0.6), apex[1] + seam];
    panels.push(shape([right, edge, left], [topHint, pb, pa], [taper ? 0 : top, tip, tip]));
  }
  return panels;
}

/** Umbrella handle as one outline: straight stem and a hook. side -1 hooks to the left. */
export function handle({ cx, from, bottom, width, radius, side = -1, lift = 0, cap = 'round', corner = 0.8, start = 0 }) {
  const w = width / 2;
  const hy = bottom - radius - w;
  const hx = cx + side * radius;
  const X = (x) => cx + (x - cx) * -side; // drawn hooking left, mirrored when needed
  const s = (v) => (side < 0 ? v : 1 - v);
  const x = (v) => num(side < 0 ? v : 2 * cx - v);
  const L = cx - radius;
  const o = radius + w, i = radius - w;
  let d = '';
  if (start) d += `M${x(cx - w)} ${num(from + start)}A${num(start)} ${num(start)} 0 0 ${s(1)} ${x(cx - w + start)} ${num(from)}L${x(cx + w - start)} ${num(from)}A${num(start)} ${num(start)} 0 0 ${s(1)} ${x(cx + w)} ${num(from + start)}`;
  else d += `M${x(cx - w)} ${num(from)}L${x(cx + w)} ${num(from)}`;
  d += `L${x(cx + w)} ${num(hy)}A${num(o)} ${num(o)} 0 0 ${s(1)} ${x(L - o)} ${num(hy)}`;
  if (lift) d += `L${x(L - o)} ${num(hy - lift)}`;
  if (cap === 'round') d += `A${num(w)} ${num(w)} 0 0 ${s(1)} ${x(L - i)} ${num(hy - lift)}`;
  else if (corner) d += `L${x(L - o)} ${num(hy - lift)}A${num(corner)} ${num(corner)} 0 0 ${s(1)} ${x(L - o + corner)} ${num(hy - lift - corner)}L${x(L - i - corner)} ${num(hy - lift - corner)}A${num(corner)} ${num(corner)} 0 0 ${s(1)} ${x(L - i)} ${num(hy - lift)}`;
  else d += `L${x(L - i)} ${num(hy - lift)}`;
  if (lift) d += `L${x(L - i)} ${num(hy)}`;
  d += `A${num(i)} ${num(i)} 0 0 ${s(0)} ${x(cx - w)} ${num(hy)}Z`;
  return d;
}

export { add, sub, mul, len, unit };
