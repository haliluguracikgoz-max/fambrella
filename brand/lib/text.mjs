// Text as measured outlines, shaped by HarfBuzz: kerning, joined Arabic letters, right-to-left order.
import fs from 'node:fs';
import path from 'node:path';
import { BRAND, hb } from './deps.mjs';
import { num } from './svg.mjs';

const fonts = new Map();
function font(file) {
  if (!fonts.has(file)) {
    const bytes = fs.readFileSync(path.join(BRAND, 'fonts', `${file}.ttf`));
    const face = new hb.Face(new hb.Blob(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
    fonts.set(file, new hb.Font(face));
  }
  return fonts.get(file);
}

const isArabic = (s) => /[\u0600-\u06FF]/.test(s);
export const familyFor = (s) => (isArabic(s) ? 'IBMPlexSansArabic' : 'Figtree');

/** Glyph path in font units (y up) to a path at (x, y) with y pointing down. */
function moved(d, x, y, k) {
  return d.replace(/([MLQCZ])([^MLQCZ]*)/g, (_, c, list) => {
    const v = list.trim() ? list.trim().split(/[\s,]+/).map(Number) : [];
    return c + v.map((n, i) => num(i % 2 ? y - n * k : x + n * k, 2)).join(' ');
  });
}

/**
 * One line of text. Returns its outline with the start of the line at x = 0 and the baseline at y = 0,
 * its advance width, and the box of the ink. Arabic comes out joined and in visual order, and never
 * gets extra or negative tracking.
 */
export function line(text, { size, weight = 'SemiBold', tracking = 0, features = [] }) {
  const f = font(`${familyFor(text)}-${weight}`);
  const k = size / 1000; // both families have 1000 units per em
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  hb.shape(f, buffer, features.map((t) => new hb.Feature(t)));
  const infos = buffer.getGlyphInfos();
  const places = buffer.getGlyphPositions();
  const space = isArabic(text) ? 0 : tracking;
  let x = 0;
  let d = '';
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  infos.forEach((g, i) => {
    const p = places[i];
    if (g.codepoint === 0) throw new Error(`A letter of "${text}" is missing in the font`);
    const gx = x + p.xOffset * k, gy = -p.yOffset * k;
    d += moved(f.glyphToPath(g.codepoint), gx, gy, k);
    const e = f.glyphExtents(g.codepoint);
    if (e && e.width) {
      box.x0 = Math.min(box.x0, gx + e.xBearing * k);
      box.x1 = Math.max(box.x1, gx + (e.xBearing + e.width) * k);
      box.y0 = Math.min(box.y0, gy - e.yBearing * k);
      box.y1 = Math.max(box.y1, gy - (e.yBearing + e.height) * k);
    }
    x += p.xAdvance * k + space;
  });
  return { d, width: x - space, box };
}

/** Breaks text into lines no wider than `width`, as evenly as possible. */
export function wrap(text, width, style) {
  const words = text.split(' ');
  const w = (a, b) => line(words.slice(a, b).join(' '), style).box;
  const wide = (a, b) => { const q = w(a, b); return q.x1 - q.x0; };
  for (let n = 1; n <= words.length; n++) {
    let best = null;
    const go = (from, left, cuts) => {
      if (left === 1) {
        const all = [...cuts, words.length];
        const sizes = all.map((c, i) => wide(i ? all[i - 1] : 0, c));
        const max = Math.max(...sizes);
        if (max <= width && (!best || max < best.max)) best = { max, all };
        return;
      }
      for (let c = from + 1; c <= words.length - left + 1; c++) go(c, left - 1, [...cuts, c]);
    };
    go(0, n, []);
    if (best) return best.all.map((c, i) => words.slice(i ? best.all[i - 1] : 0, c).join(' '));
  }
  throw new Error(`"${text}" does not fit in ${width}`);
}
