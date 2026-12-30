// The exploration sheet: every construction at 512, 108, 48, 24 and 16 px, in one colour, on light and
// dark and under the launcher masks. One unit of the page is one pixel.
import { marks, finalMark, SMALL } from './marks.mjs';
import { render } from '../lib/raster.mjs';
import { num } from '../lib/svg.mjs';
import { g, box, rule, text, paragraph, page, light, dark, MASKS } from '../lib/page.mjs';

const W = 2000, X = 72, BLOCK = X + 512 + 88, ROW = 640;
const SIZES = [108, 48, 24, 16];
const at = (draw, x, y, px, ...colours) => g(draw(...colours), x, y, px / 96);

/** 108, 48, 24 and 16 px side by side, standing on one line. */
function sizes(mark, x, y, ...colours) {
  let out = '';
  for (const px of SIZES) {
    const draw = px <= 24 && mark.small ? mark.small : mark.draw;
    out += at(draw, x, y + 108 - px, px, ...colours);
    x += px + 28;
  }
  return out;
}

function row(mark, y) {
  let out = rule(X, y, W - 2 * X) + at(mark.draw, X, y + 64, 512, light.ink, light.sun, light.ground);
  out += text(mark.name, BLOCK, y + 96, { size: 34, weight: 'SemiBold', tracking: -0.5 });
  out += paragraph(mark.verdict, BLOCK, y + 144, W - X - BLOCK, { size: 24, fill: light.inkSoft }).svg;

  const line = y + 246, step = 392;
  out += sizes(mark, BLOCK, line, light.ink, light.sun, light.ground);
  out += sizes(mark, BLOCK + step, line, light.ink, light.ink, light.ground);
  out += box(BLOCK + 2 * step - 24, line - 24, 356, 156, dark.ground, 20) + sizes(mark, BLOCK + 2 * step + 6, line, dark.ink, dark.sun, dark.ground);

  const plate = 148, icon = plate * mark.size * 0.92;
  Object.values(MASKS).forEach((d, i) => {
    const x = BLOCK + i * (plate + 28), top = y + 428;
    out += g(`<path fill="${light.ink}" d="${d}"/>`, x, top, plate / 100) + at(mark.draw, x + (plate - icon) / 2, top + (plate - icon) / 2, icon, '#FFFFFF', light.sun, light.ink);
  });
  return out;
}

/** The construction drawing and the reason for the small cut. */
function details(y) {
  const { draw, circles } = finalMark(), small = finalMark(SMALL).draw;
  const guide = circles.map(([cx, cy, r]) => `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}"/>`).join('');
  let out = rule(X, y, W - 2 * X);
  out += g(`<g opacity="0.22">${draw(light.ink, light.sun)}</g><g fill="none" stroke="${light.rain}" stroke-width="0.3">${guide}<path d="M48 2V98M2 50H94"/></g>`, X + 140, y + 130, 512 / 96);
  out += text('Construction', X, y + 84, { size: 34, weight: 'SemiBold', tracking: -0.5 });

  const x0 = 1010, w = W - X - x0;
  out += text('Two cuts', x0, y + 84, { size: 34, weight: 'SemiBold', tracking: -0.5 });
  const note = paragraph('At 24 px and below a second drawing takes over. At 16 px its gaps are one full pixel wide and the handle covers exactly two.', x0, y + 132, w, { size: 24, fill: light.inkSoft });
  out += note.svg;
  [['Regular cut at 16 px', draw], ['Small cut at 16 px', small]].forEach(([label, cut], i) => {
    const x = x0 + i * 460, top = note.last + 52, cell = 24;
    const image = render(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">${cut(light.ink, light.sun)}</svg>`, 16);
    for (let j = 0; j < 256; j++) {
      const [r, gr, b, a] = image.rgba.subarray(j * 4, j * 4 + 4);
      if (a) out += `<rect x="${x + (j % 16) * cell}" y="${num(top + Math.floor(j / 16) * cell)}" width="${cell - 1}" height="${cell - 1}" fill="rgb(${[r, gr, b].map((v) => Math.min(255, Math.round((v * 255) / a)))})" fill-opacity="${num(a / 255, 3)}"/>`;
    }
    out += text(label, x, top + 16 * cell + 40, { size: 22, fill: light.inkSoft });
  });
  return out;
}

export function explorationSheet() {
  let y = 236;
  let out = text('Looking for the mark', X, 118, { size: 52, weight: 'SemiBold', tracking: -1 });
  out += text('One idea, six constructions: an umbrella whose panels are the family, one of them lit.', X, 170, { size: 26, fill: light.inkSoft });
  for (const mark of marks) { out += row(mark, y); y += ROW; }
  out += details(y);
  return page(W, y + 740, out);
}
