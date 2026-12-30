// SVG to PNG and ICO.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { BRAND, Resvg } from './deps.mjs';

/** Draws an SVG string at the given width. Text is never drawn here: it arrives as outlines. */
export function render(svg, width) {
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } }).render();
  return { width: image.width, height: image.height, rgba: image.pixels };
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
  return out;
};

/** PNG with alpha, or plain RGB when `opaque` (the App Store refuses an alpha channel). */
export function png({ width, height, rgba }, { opaque = false } = {}) {
  const bpp = opaque ? 3 : 4;
  const stride = width * bpp;
  const raw = Buffer.alloc((stride + 1) * height);
  const prev = Buffer.alloc(stride);
  const line = Buffer.alloc(stride);
  const tries = [0, 1, 2, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3];
      if (opaque && a !== 255) throw new Error(`Pixel ${x},${y} is not opaque`);
      for (let k = 0; k < 3; k++) line[x * bpp + k] = a === 0 ? 0 : a === 255 ? rgba[i + k] : Math.min(255, Math.round((rgba[i + k] * 255) / a));
      if (!opaque) line[x * bpp + 3] = a;
    }
    let best = 0, bestSum = Infinity;
    [0, 1, 2, 4].forEach((filter, t) => {
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const left = i >= bpp ? line[i - bpp] : 0, up = prev[i], corner = i >= bpp ? prev[i - bpp] : 0;
        let guess = 0;
        if (filter === 1) guess = left;
        else if (filter === 2) guess = up;
        else if (filter === 4) {
          const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
          guess = a <= b && a <= c ? left : b <= c ? up : corner;
        }
        const v = (line[i] - guess) & 255;
        tries[t][i] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; best = t; }
    });
    raw[y * (stride + 1)] = [0, 1, 2, 4][best];
    tries[best].copy(raw, y * (stride + 1) + 1);
    line.copy(prev);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** ICO with one uncompressed 32-bit picture per size, which every reader understands. */
export function ico(images) {
  const entries = images.map(({ width, height, rgba }) => {
    const mask = Math.ceil(width / 32) * 4;
    const data = Buffer.alloc(40 + width * height * 4 + mask * height);
    data.writeUInt32LE(40, 0);
    data.writeInt32LE(width, 4);
    data.writeInt32LE(height * 2, 8);
    data.writeUInt16LE(1, 12);
    data.writeUInt16LE(32, 14);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4, to = 40 + ((height - 1 - y) * width + x) * 4, a = rgba[from + 3];
      const un = (v) => (a ? Math.min(255, Math.round((v * 255) / a)) : 0);
      data.set([un(rgba[from + 2]), un(rgba[from + 1]), un(rgba[from]), a], to);
      if (a < 128) data[40 + width * height * 4 + (height - 1 - y) * mask + (x >> 3)] |= 128 >> (x & 7);
    }
    return { width, height, data };
  });
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ width, height, data }, i) => {
    head.set([width & 255, height & 255, 0, 0, 1, 0, 32, 0], 6 + 16 * i);
    head.writeUInt32LE(data.length, 14 + 16 * i);
    head.writeUInt32LE(offset, 18 + 16 * i);
    offset += data.length;
  });
  return Buffer.concat([head, ...entries.map((e) => e.data)]);
}

const written = [];
export const outputs = () => written;
/** Writes a file below brand/, only when its content changed. */
export function save(file, data) {
  const full = path.join(BRAND, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const next = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  const same = fs.existsSync(full) && fs.readFileSync(full).equals(next);
  if (!same) fs.writeFileSync(full, next);
  written.push({ file, bytes: next.length, changed: !same });
}
