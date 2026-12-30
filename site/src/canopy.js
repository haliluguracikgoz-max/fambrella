// The umbrella over the page: an ink cloth seen from the front. Its ribs meet in a point just below the header, and one panel
// is lit.
//
// Seen from the front, the tips of a round umbrella stand at the sines of equal angles, so the panels get narrower towards the
// sides. All ribs share one profile, only their width differs. The drawing is stretched to the width of the window; hairlines
// stay hairlines. A phone shows five panels, one for each of the five seats. Wider windows have room for seven or nine, so that
// a panel stays slim; the seats keep to the middle five. Seats (face and name) are placed by the same numbers, in the generated
// style rules.

import { html } from './html.js';

const WIDTH = 1000;
const HEIGHT = 400;
const CENTRE = WIDTH / 2;

const RIM = 330; // height of the tips in the middle, measured from the point where the ribs meet
const FALL = 50; // how much lower the tips at the window's edge are
const EDGE = 62; // angle of the rib that ends at the window's edge
const LIFT = 38; // how far the cloth is cut up between two tips
const SEAT = 0.45; // where the middle of a face sits in the middle panel, as a share of the height
const NAME = 0.12; // how far below that a seat is centred, between the face and its name: the panels lean outwards on their way down
const SEATS = 5;

/** Panels in view, by the least width of the window. */
const VIEWS = [
  { count: 5, name: 'narrow', from: null },
  { count: 7, name: 'middle', from: '40em' },
  { count: 9, name: 'wide', from: '60em' },
];

/** Control points of a rib, as shares of its width and height: steep at the top, slightly flared at the rim. */
const PROFILE = [
  [0, 0],
  [0.5, 0.18],
  [0.9, 0.42],
  [1, 1],
];

const rad = (degrees) => (degrees * Math.PI) / 180;
const round = (n) => Math.round(n * 10) / 10;
const radius = CENTRE / Math.sin(rad(EDGE));

function tip(angle) {
  return {
    x: CENTRE + radius * Math.sin(rad(angle)),
    y: RIM + (FALL * (1 - Math.cos(rad(angle)))) / (1 - Math.cos(rad(EDGE))),
  };
}

/** Where the rib at `angle` is when it passes the height `y`. */
function across(angle, y) {
  const end = tip(angle);
  const at = (t, axis) => 3 * (1 - t) ** 2 * t * PROFILE[1][axis] + 3 * (1 - t) * t ** 2 * PROFILE[2][axis] + t ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (at(middle, 1) * end.y < y) low = middle;
    else high = middle;
  }
  return CENTRE + (end.x - CENTRE) * at(low, 0);
}

/** A rib from the top down to its tip, or back up. */
function rib(angle, down = true) {
  const end = tip(angle);
  const points = PROFILE.map(([x, y]) => `${round(CENTRE + (end.x - CENTRE) * x)} ${round(end.y * y)}`);
  if (!down) points.reverse();
  return `C${points.slice(1).join(' ')}`;
}

/** The lower edge between two tips. */
function hem(from, to) {
  const [a, b] = [tip(from), tip(to)];
  return `Q${round((a.x + b.x) / 2)} ${round((a.y + b.y) / 2 - 2 * LIFT)} ${round(b.x)} ${round(b.y)}`;
}

/** Angles of all ribs for `count` panels in view, plus one more panel that runs out of the window on each side. */
function ribs(count) {
  const step = (2 * EDGE) / count;
  return Array.from({ length: count + 3 }, (_, i) => -EDGE - step + i * step);
}

/** The two ribs beside a seat. */
function beside(seat, count) {
  const first = 1 + (count - SEATS) / 2 + seat;
  return ribs(count).slice(first, first + 2);
}

function drawing({ count, name }, lit) {
  const all = ribs(count);
  let cloth = `M${round(tip(all[0]).x)} -2V${round(tip(all[0]).y)}`;
  for (let i = 0; i < all.length - 1; i++) cloth += hem(all[i], all[i + 1]);
  const panel = (seat) => {
    const [left, right] = beside(seat, count);
    return `M${CENTRE} 0${rib(left)}${hem(left, right)}${rib(right, false)}Z`;
  };
  return html`<svg class="cloth ${name}" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<path class="ink" d="${cloth}V-2Z"/>
<path class="seams" vector-effect="non-scaling-stroke" d="${all.map((angle) => `M${CENTRE} 0${rib(angle)}`).join('')}"/>
${lit.map((seat) => html`<path class="lit lit-${seat}" d="${panel(seat)}"/>`)}
</svg>`;
}

/** `lit` lists the seats that can light up: all five on the home page, only the middle one on an invitation. */
export function canopy(lit) {
  return html`${VIEWS.map((view) => html`${drawing(view, lit)}\n`)}`;
}

/** Style rules that put each seat in the middle of its panel, following the curve of the rim. */
export function seats() {
  const rules = (count) => {
    let css = '';
    for (let i = 0; i < SEATS; i++) {
      const [left, right] = beside(i, count);
      const y = HEIGHT * SEAT + (tip((left + right) / 2).y - tip(0).y);
      const low = y + HEIGHT * NAME;
      const x = (across(left, low) + across(right, low)) / 2;
      css += `.seat-${i}{inset-inline-start:${round((x / WIDTH) * 100)}%;inset-block-start:${round((y / HEIGHT) * 100)}%}`;
    }
    return css;
  };
  return VIEWS.map(({ count, from }) => (from ? `@media (min-width:${from}){${rules(count)}}` : rules(count))).join('');
}

export function initial(name, code) {
  const [first] = new Intl.Segmenter(code, { granularity: 'grapheme' }).segment(name.trim());
  return first ? first.segment.toLocaleUpperCase(code) : '';
}
