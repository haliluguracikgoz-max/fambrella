// The overview picture sheet.png. It shows the finished files of the other steps, so it runs last.
import fs from 'node:fs';
import path from 'node:path';
import { BRAND } from './deps.mjs';
import { parse, inner, tokens } from './svg.mjs';
import { banner } from './banner.mjs';
import { line } from './text.mjs';
import { g, box, rule, text, page, light, dark, MASKS } from './page.mjs';

const W = 2400, X = 96, INNER = W - 2 * X;
const LEFT = 1320, RIGHT = 1560; // width of the left column, start of the right one
const PICTURES = ['welcome', 'sharing', 'sos', 'invite', 'chat', 'places', 'meds', 'calendar', 'lists', 'mood',
  'history', 'notifications', 'trips', 'timer', 'success', 'offline', 'no-signal', 'permission-location', 'permission-notification', 'permission-battery'];

function put(file, x, y, width) {
  const tree = parse(fs.readFileSync(path.join(BRAND, file), 'utf8'));
  const [, , w] = tree.attrs.viewBox.split(' ').map(Number);
  return g(inner(tree), x, y, width / w);
}
const label = (s, x, y, more) => text(s, x, y, { size: 24, weight: 'Medium', fill: light.inkSoft, ...more });
const heading = (s, x, y) => text(s, x, y, { size: 36, weight: 'SemiBold', tracking: -0.5 });

function hero(h) {
  const w = 1080;
  return box(0, 0, W, h, light.canopy) + put('logo/lockup-horizontal-dark.svg', (W - w) / 2, h / 2 - 160, w)
    + text('The whole family under one umbrella.', W / 2, h / 2 + 196, { size: 38, weight: 'Medium', fill: dark.inkSoft, align: 'middle' });
}

function logos(y) {
  const plate = 232, gap = 40; // five plates fill the left column
  let out = heading('Mark', X, y);
  y += 56;
  const cells = [
    ['On light', light.card, 'logo/mark.svg'], ['On dark', dark.ground, 'logo/mark-dark.svg'],
    ['One colour', light.card, 'logo/mark-mono.svg'], ['One colour, dark', dark.ground, 'logo/mark-mono-dark.svg'],
  ];
  cells.forEach(([name, ground, file], i) => {
    const x = X + i * (plate + gap);
    out += box(x, y, plate, plate, ground, 28) + put(file, x + 36, y + 36, plate - 72) + label(name, x, y + plate + 44);
  });
  // the small cut at its real sizes
  let x = X + 4 * (plate + gap);
  out += box(x, y, plate, plate, light.card, 28);
  let at = x + 62;
  for (const px of [48, 24, 16]) { out += put(px > 24 ? 'logo/mark.svg' : 'logo/mark-small.svg', at, y + 132 - px, px); at += px + 12; }
  out += label('48, 24 and 16 px', x, y + plate + 44);
  return out;
}

function icons(y) {
  const size = 232, gap = 24;
  let out = heading('App icon', RIGHT, y);
  y += 56;
  Object.values(MASKS).forEach((mask, i) => {
    const x = RIGHT + i * (size + gap);
    out += g(`<path fill="${light.ink}" d="${mask}"/>`, x, y, size / 100) + put('logo/mark-dark.svg', x + size * 0.155, y + size * 0.165, size * 0.69);
  });
  return out + label('Under a circle, a squircle and a rounded square', RIGHT, y + size + 44);
}

function colours(y) {
  const names = ['ink', 'inkSoft', 'ground', 'card', 'line', 'sun', 'rain', 'sos', 'safe', 'warn'];
  const pad = 28, gap = 12, w = (LEFT - 2 * pad - (names.length - 1) * gap) / names.length;
  let out = heading('Colour', X, y);
  y += 56;
  [[light, light.card], [dark, dark.ground]].forEach(([theme, ground], row) => {
    const top = y + row * 184;
    out += box(X, top, LEFT, 164, ground, 28);
    names.forEach((name, i) => {
      const x = X + pad + i * (w + gap);
      const faint = name === 'ground' || name === 'card'; // hardly differ from the plate, so they get a hairline
      out += box(x, top + pad, w, 72, faint ? theme.line : theme[name], 14) + (faint ? box(x + 2, top + pad + 2, w - 4, 68, theme[name], 12) : '');
      out += text(name, x, top + pad + 104, { size: 20, weight: 'Medium', fill: theme.inkSoft });
    });
  });
  tokens.member.tints.forEach(({ hex }, i) => { out += `<circle cx="${X + pad + 32 + i * 80}" cy="${y + 412}" r="32" fill="${hex}"/>`; });
  return out + label('Members without a photo', X + pad + 8 * 80 + 12, y + 420);
}

function type(y) {
  const end = W - X;
  let out = heading('Type', RIGHT, y);
  y += 56;
  out += text('Figtree', RIGHT, y + 92, { size: 112, weight: 'SemiBold', tracking: -3 });
  let x = RIGHT;
  for (const weight of ['Regular', 'Medium', 'SemiBold', 'Bold']) {
    out += text(weight, x, y + 150, { size: 26, weight, fill: light.inkSoft });
    x += line(weight, { size: 26, weight }).width + 28;
  }
  out += text('بلكس سانس عربي', end, y + 336, { size: 92, weight: 'SemiBold', align: 'end' });
  return out + label('IBM Plex Sans Arabic', end, y + 420, { align: 'end' });
}

function pictures(y) {
  const cols = 10, gap = 28, s = (INNER - (cols - 1) * gap) / cols;
  let out = heading('Pictures', X, y);
  y += 56;
  PICTURES.forEach((name, i) => { out += put(`illustrations/${name}.svg`, X + (i % cols) * (s + gap), y + Math.floor(i / cols) * (s + gap), s); });
  return out;
}

// The last row: both halves are as high as the two wide pictures that fill the right one.
const LAST = 940, GAP = 24, WIDE = 1200 / 630, WIDER = 1024 / 500;
const LOW = (W - X - LAST - GAP) / (WIDE + WIDER);

function moods(y) {
  const s = 116, gap = 24, pad = 40, w = 5 * s + 4 * gap + 2 * pad, half = LOW / 2;
  let out = heading('Mood', X, y);
  y += 56;
  out += box(X, y, w, LOW, light.card, 28) + box(X, y + half, w, half, dark.ground, 28);
  for (let i = 1; i <= 5; i++) {
    const x = X + pad + (i - 1) * (s + gap);
    out += put(`mood/mood-${i}${i === 4 ? '-lit' : ''}.svg`, x, y + (half - s) / 2, s);
    out += put(`mood/mood-${i}${i === 2 ? '-lit' : '-dark'}.svg`, x, y + half + (half - s) / 2, s);
  }
  return out;
}

function banners(y) {
  const nested = (lang, width, height, options, x) => `<svg x="${x}" y="${y + 56}" width="${(LOW * width) / height}" height="${LOW}" viewBox="0 0 ${width} ${height}">${banner(lang, { width, height, ...options })}</svg>`;
  return heading('Link preview and store', LAST, y)
    + box(LAST - 2, y + 54, LOW * WIDE + 4, LOW + 4, light.line)
    + nested('tr', 1200, 630, { scale: 15.2 }, LAST) + nested('ar', 1024, 500, { scale: 16.2, onInk: true }, LAST + LOW * WIDE + GAP);
}

export function overview() {
  let out = hero(860), y = 860 + 116;
  out += logos(y) + icons(y);
  y += 440;
  out += rule(X, y, INNER);
  y += 92;
  out += colours(y) + type(y);
  y += 600;
  out += rule(X, y, INNER);
  y += 92;
  out += pictures(y);
  y += 56 + 420 + 104;
  out += rule(X, y, INNER);
  y += 92;
  out += moods(y) + banners(y);
  return page(W, y + 520, out);
}
