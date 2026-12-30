// The wide picture with the tagline, for link previews and for the store: the canopy hangs over the
// words like the one on the home screen. Arabic mirrors all of it except the name.
import fs from 'node:fs';
import path from 'node:path';
import { BRAND } from './deps.mjs';
import { load, themed, inner, tokens, num } from './svg.mjs';
import { line } from './text.mjs';

export const texts = JSON.parse(fs.readFileSync(path.join(BRAND, 'src/texts.json'), 'utf8'));
export const languages = Object.keys(texts.tagline);

const mark = load('mark.svg');
const word = load('wordmark.svg');
const canopy = { ...mark, children: mark.children.filter((c) => c.attrs?.id === 'canopy') };
if (canopy.children.length !== 1) throw new Error('src/mark.svg has no group with the id "canopy"');

// All lengths are for a picture 630 high. `canopy` is the scale of the mark: just large enough that its
// outer edge leaves the picture through the end side, not through the top.
const HEIGHT = 630, MARGIN = 68, RIM = 336, BASELINE = HEIGHT - 72, NAME = 0.054;
const LATIN = { size: 68, lead: 1.13 };
const ARABIC = { size: 70, lead: 1.52 }; // room for the shadda under the tail of the letter he

export function banner(lang, { width, height, scale, onInk }) {
  const k = height / HEIGHT, w = width / k;
  const rtl = lang === 'ar';
  const ground = onInk ? tokens.color.light.ink : tokens.color.light.ground;
  const front = onInk ? '#FFFFFF' : tokens.color.light.ink;
  const { size, lead } = rtl ? ARABIC : LATIN;

  const umbrella = `<g transform="translate(${num(MARGIN - 6.41 * scale, 3)} ${num(RIM - 48.4 * scale, 3)}) scale(${scale})">${inner(themed(canopy, 'light', { ink: front }))}</g>`;
  const rows = texts.tagline[lang].map((text, i, all) => {
    const { d, box } = line(text, { size, tracking: -0.022 * size });
    const x = rtl ? w - MARGIN - box.x1 : MARGIN - box.x0; // flush by the ink, not by the side bearing
    return `<path fill="${front}" transform="translate(${num(x)} ${num(BASELINE - (all.length - 1 - i) * size * lead)})" d="${d}"/>`;
  });
  const nameX = rtl ? MARGIN - 14 * NAME : w - MARGIN - 3883 * NAME;
  const name = `<g transform="translate(${num(nameX, 3)} ${num(BASELINE - 717 * NAME, 3)}) scale(${NAME})">${inner(themed(word, 'light', { ink: front }))}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${ground}"/>`
    + `<g transform="scale(${num(k, 6)})">${rtl ? `<g transform="translate(${num(w, 3)} 0) scale(-1 1)">${umbrella}</g>` : umbrella}${rows.join('')}${name}</g></svg>`;
}
