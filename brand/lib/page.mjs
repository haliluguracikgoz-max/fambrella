// Small helpers for the two overview pictures: text, hairlines and boxes on a plain page.
import { line } from './text.mjs';
import { tokens, num } from './svg.mjs';

export const { light, dark } = tokens.color;
export const g = (content, x, y, scale = 1) => `<g transform="translate(${num(x, 3)} ${num(y, 3)})${scale === 1 ? '' : ` scale(${num(scale, 5)})`}">${content}</g>`;
export const box = (x, y, w, h, fill, r = 0) => `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"${r ? ` rx="${r}"` : ''} fill="${fill}"/>`;
export const rule = (x, y, w, colour = light.line) => box(x, y, w, 2, colour);

/** Text with its baseline at y, starting (or ending, or centred) at x. */
export function text(s, x, y, { size = 24, weight = 'Regular', fill = light.ink, align = 'start', tracking = 0, features } = {}) {
  const { d, width } = line(s, { size, weight, tracking, features });
  const dx = align === 'end' ? x - width : align === 'middle' ? x - width / 2 : x;
  return `<path fill="${fill}" transform="translate(${num(dx)} ${num(y)})" d="${d}"/>`;
}

/** Running text: fills each line up to `width`. Returns the drawing and the baseline of its last line. */
export function paragraph(s, x, y, width, style = {}) {
  const { size = 24, lead = 1.45 } = style;
  const rows = [];
  for (const word of s.split(' ')) {
    const next = rows.length ? `${rows.at(-1)} ${word}` : word;
    if (rows.length && line(next, { size, weight: style.weight ?? 'Regular' }).width <= width) rows[rows.length - 1] = next;
    else rows.push(word);
  }
  return { svg: rows.map((row, i) => text(row, x, y + i * size * lead, style)).join(''), last: y + (rows.length - 1) * size * lead };
}

export const page = (w, h, body, ground = light.ground) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${num(h)}">${box(0, 0, w, h, ground)}${body}</svg>`;

/** The three launcher masks, as path data in a square of 100 units. */
export const MASKS = {
  circle: 'M50 0A50 50 0 0 1 50 100A50 50 0 0 1 50 0Z',
  squircle: 'M50 0C90 0 100 10 100 50C100 90 90 100 50 100C10 100 0 90 0 50C0 10 10 0 50 0Z',
  rounded: 'M24 0H76A24 24 0 0 1 100 24V76A24 24 0 0 1 76 100H24A24 24 0 0 1 0 76V24A24 24 0 0 1 24 0Z',
};
